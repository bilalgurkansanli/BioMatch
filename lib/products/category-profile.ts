import type { CategoryPlan } from "@/lib/chat/plan";
import type { AkakceFilterGroup } from "./scrapers/akakce";

/**
 * ---------------------------------------------------------------------------
 * Kategori profili — kalıcı, kategori başına türetilmiş bilgi
 * ---------------------------------------------------------------------------
 * İki şeyi saklar ve ikisi de "kategori başına bir kez üretilir, uzun süre
 * yaşar" cinsinden:
 *
 *   plan          — LLM'in ürettiği soru seti
 *   akakce*       — kategorinin Akakçe'deki yolu ve filtre sözlüğü
 *
 * Neden veritabanı, neden bellek değil: ikisi de daha önce süreç belleğindeydi
 * ve Vercel her soğuk başlangıçta belleği siliyor. Planın yeniden üretilmesi
 * yalnızca fazladan bir Haiku çağrısı değil — ÜRETİLEN SORULAR DEĞİŞİYOR.
 * "Klavye" arayan iki kullanıcı farklı sorular görüyordu; asıl sorun buydu.
 *
 * Bellek katmanı yine de var: aynı örneğin sonraki isteklerinde veritabanı
 * turunu da atlar.
 * ---------------------------------------------------------------------------
 */

/**
 * Filtre sözlüğünün ömrü.
 *
 * Uzun, çünkü Akakçe'nin kategori filtreleri neredeyse hiç değişmiyor; kısa
 * tutmak her hafta bir kategori sayfası daha çekmek (kredi) demek olurdu.
 */
const FILTERS_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün

export interface CategoryProfile {
  plan: CategoryPlan | null;
  akakceSlug: string | null;
  akakceFilters: AkakceFilterGroup[] | null;
  /** Filtre sözlüğü tazeliğini yitirdiyse true — yeniden okunmalı. */
  filtersStale: boolean;
}

const EMPTY: CategoryProfile = {
  plan: null,
  akakceSlug: null,
  akakceFilters: null,
  filtersStale: true,
};

const globalForProfile = globalThis as unknown as {
  biomatchProfiles?: Map<string, CategoryProfile>;
};

const memory = globalForProfile.biomatchProfiles ?? new Map<string, CategoryProfile>();
if (process.env.NODE_ENV !== "production") globalForProfile.biomatchProfiles = memory;

export async function readProfile(key: string): Promise<CategoryProfile> {
  const cached = memory.get(key);
  if (cached) return cached;

  if (!process.env.DATABASE_URL) return EMPTY;

  try {
    const { prisma } = await import("@/lib/prisma");

    const row = await prisma.categoryProfile.findUnique({
      where: { key },
      select: {
        plan: true,
        akakceSlug: true,
        akakceFilters: true,
        filtersExpiresAt: true,
      },
    });

    if (!row) return EMPTY;

    const profile: CategoryProfile = {
      plan: (row.plan as unknown as CategoryPlan | null) ?? null,
      akakceSlug: row.akakceSlug,
      akakceFilters:
        (row.akakceFilters as unknown as AkakceFilterGroup[] | null) ?? null,
      filtersStale:
        row.filtersExpiresAt === null ||
        row.filtersExpiresAt.getTime() < Date.now(),
    };

    memory.set(key, profile);
    return profile;
  } catch (cause) {
    // Profil okunamıyorsa akış sıfırdan üretmeye düşer; sohbet kesilmez.
    console.warn("[profile] Kategori profili okunamadı.", cause);
    return EMPTY;
  }
}

/**
 * Profili günceller. Verilmeyen alanlara DOKUNULMAZ.
 *
 * Kısmi güncelleme şart: plan ile Akakçe filtreleri akışın FARKLI
 * noktalarında öğreniliyor (plan sorular üretilirken, slug ilk arama sonucunda,
 * filtreler kategori sayfası okunduğunda). Tam nesne yazan bir API, sonradan
 * öğrenilen her alanın öncekini silmesine yol açardı.
 *
 * `undefined` ile `null` FARKLI şeyler demek:
 *   undefined -> alana dokunma
 *   null      -> alanı TEMİZLE
 *
 * Ayrım sonradan eklendi çünkü temizleme diye bir şey yoktu ve bu, bozuk bir
 * kaydı kalıcı hâle getiriyordu: bir kez yanlış yazılan Akakçe yolu (bkz.
 * scrapers/akakce.ts, `isUsableCategorySlug`) hiçbir yoldan silinemiyor,
 * kategori sonsuza kadar 404 alıyordu.
 */
export async function writeProfile(
  key: string,
  patch: Partial<Omit<CategoryProfile, "filtersStale">> & {
    /** Filtre sözlüğü bu çağrıda tazelendiyse true. */
    filtersFresh?: boolean;
  },
): Promise<void> {
  const current = memory.get(key) ?? EMPTY;

  const clearsFilters = patch.akakceFilters === null;

  const next: CategoryProfile = {
    plan: patch.plan ?? current.plan,
    akakceSlug:
      patch.akakceSlug !== undefined ? patch.akakceSlug : current.akakceSlug,
    akakceFilters:
      patch.akakceFilters !== undefined
        ? patch.akakceFilters
        : current.akakceFilters,
    filtersStale: clearsFilters
      ? true
      : patch.filtersFresh
        ? false
        : current.filtersStale,
  };

  memory.set(key, next);

  if (!process.env.DATABASE_URL) return;

  try {
    const { prisma } = await import("@/lib/prisma");
    const { Prisma } = await import("@/generated/prisma/client");

    const filtersExpiresAt = patch.filtersFresh
      ? new Date(Date.now() + FILTERS_TTL_MS)
      : undefined;

    /** `undefined` alanlar Prisma tarafından yok sayılır — kısmi güncelleme. */
    const data = {
      ...(patch.plan ? { plan: JSON.parse(JSON.stringify(patch.plan)) as object } : {}),
      ...(patch.akakceSlug !== undefined ? { akakceSlug: patch.akakceSlug } : {}),
      ...(patch.akakceFilters !== undefined
        ? {
            /**
             * JSONB kolonu `null` ile temizlenmez; Prisma'nın `DbNull`
             * göstergesi gerekir. Düz `null` verilirse Prisma bunu "JSON
             * içeriği olarak null yaz" diye okur.
             */
            akakceFilters: clearsFilters
              ? Prisma.DbNull
              : (JSON.parse(JSON.stringify(patch.akakceFilters)) as object),
          }
        : {}),
      // Sözlük temizlendiyse tazelik damgası da düşer; yoksa "taze ama boş"
      // görünür ve yenileme hiç tetiklenmez.
      ...(clearsFilters ? { filtersExpiresAt: null } : {}),
      ...(filtersExpiresAt ? { filtersExpiresAt } : {}),
    };

    await prisma.categoryProfile.upsert({
      where: { key },
      create: { key, ...data },
      update: data,
    });
  } catch (cause) {
    console.warn("[profile] Kategori profili yazılamadı.", cause);
  }
}

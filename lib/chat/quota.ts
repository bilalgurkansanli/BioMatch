import { createHash } from "node:crypto";

/**
 * ---------------------------------------------------------------------------
 * Ücretsiz kullanım kotası
 * ---------------------------------------------------------------------------
 * Kota MESAJ başına değil, ÜRÜN ARAMASI başına harcanır.
 *
 * Sebebi akışın kendisi: kullanıcı "mouse arıyorum" dedikten sonra asistan
 * 3-4 soru soruyor. Mesaj başına saysaydık tek bir ürün araması günlük hakkın
 * tamamını yerdi ve kullanıcı tavsiyeyi hiç göremezdi. "Başkalarını göster"
 * gibi iyileştirmeler de ücretsizdir — aynı aramanın devamıdır.
 *
 * Kendi API anahtarını getiren kullanıcı bu sayaçtan hiç geçmez.
 * ---------------------------------------------------------------------------
 */

/** Ücretsiz katmanda günlük ürün araması hakkı. */
const DEFAULT_DAILY_LIMIT = 3;

export function dailyLimit(): number {
  const raw = Number(process.env.FREE_DAILY_SEARCHES);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_DAILY_LIMIT;
}

/**
 * Kota zorlaması açık mı?
 *
 * `.env.local` içinde `ENFORCE_FREE_QUOTA="false"` ile kapatılır. Amacı
 * geliştirme sırasında akışı baştan sona tekrar tekrar deneyebilmek: günde üç
 * arama, tek bir hatayı kovalarken bir saat içinde tükeniyor.
 *
 * ÜRETİMDE ÇALIŞMAZ — bayrak yalnızca production DIŞINDA dikkate alınır.
 * Sebep: bu sayaç, kendi anahtarını getirmeyen kullanıcıların bize çıkardığı
 * LLM ve Firecrawl maliyetini sınırlayan TEK koruma. Yanlışlıkla üretime
 * taşınan bir ortam değişkeni o korumayı sessizce kaldırırdı ve bunu ancak
 * faturada fark ederdik. Sınırı koda gömmek, o hatayı imkânsız kılıyor.
 *
 * `FREE_DAILY_SEARCHES="0"` neden aynı işi görmüyor: `dailyLimit` sıfırı
 * geçersiz sayıp varsayılana (3) düşüyor — "kapalı" ile "ayarlanmamış" aynı
 * değere çözülemez.
 */
export function isQuotaEnforced(): boolean {
  if (process.env.NODE_ENV === "production") return true;
  return process.env.ENFORCE_FREE_QUOTA !== "false";
}

/**
 * Kapalı kotanın sessiz kalmaması için tek seferlik uyarı.
 *
 * Bir hafta sonra "kota neden çalışmıyor" diye bakan kişi (muhtemelen biz)
 * cevabı logda bulsun.
 */
let warnedAboutDisabledQuota = false;

function warnQuotaDisabled(): void {
  if (warnedAboutDisabledQuota) return;
  warnedAboutDisabledQuota = true;
  console.warn(
    "[quota] ENFORCE_FREE_QUOTA=\"false\" — günlük arama sınırı KAPALI. " +
      "Yalnızca geliştirme ortamında geçerli; üretimde yok sayılır.",
  );
}

/**
 * Kimlik özetinin tuzu.
 *
 * Tanımlı değilse sabit bir yedek kullanılır. Bu, özetin kaba kuvvetle geri
 * çevrilebileceği anlamına gelir (IPv4 uzayı küçüktür) — üretimde `QUOTA_SALT`
 * mutlaka tanımlanmalı. Uyarı bir kez basılır.
 */
let warnedAboutSalt = false;

function salt(): string {
  const configured = process.env.QUOTA_SALT;
  if (configured) return configured;

  if (!warnedAboutSalt && process.env.NODE_ENV === "production") {
    warnedAboutSalt = true;
    console.warn(
      "[quota] QUOTA_SALT tanımlı değil. Kimlik özetleri kaba kuvvetle " +
        "çözülebilir; üretimde rastgele bir değer tanımlayın.",
    );
  }

  return "biomatch-varsayilan-tuz";
}

/**
 * İstemciyi tanımlayan özeti üretir.
 *
 * Ham IP DÖNDÜRÜLMEZ ve hiçbir yere yazılmaz — çağıran taraf yalnızca bu
 * özeti görür (bkz. prisma/schema.prisma, DailyUsage).
 */
export function identityHash(clientKey: string): string {
  return createHash("sha256").update(`${salt()}:${clientKey}`).digest("hex");
}

/** Bugünün tarihi (UTC), saat bileşeni sıfırlanmış. */
function today(): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

export interface QuotaStatus {
  /** Bugün kullanılan arama sayısı. */
  used: number;
  /** Günlük hak. */
  limit: number;
  /** Yeni bir arama başlatılabilir mi? */
  allowed: boolean;
  /**
   * Kota gerçekten ölçülebiliyor mu?
   *
   * `DATABASE_URL` yokken sayaç tutulamaz. Bu durumda AÇIK BAŞARISIZ olunur
   * (istek geçer), çünkü veritabanısız yerel geliştirmeyi tamamen bloke etmek
   * kotanın koruduğu şeyden daha pahalıya gelirdi.
   */
  enforced: boolean;
}

const UNLIMITED: QuotaStatus = {
  used: 0,
  limit: Number.POSITIVE_INFINITY,
  allowed: true,
  enforced: false,
};

/** Kendi anahtarını getiren kullanıcı için kota yoktur. */
export function unlimitedQuota(): QuotaStatus {
  return UNLIMITED;
}

/**
 * Bugünkü durumu okur. Sayacı ARTIRMAZ — kontrol ile harcama ayrıdır, çünkü
 * her mesaj bir arama başlatmıyor.
 */
export async function readQuota(hash: string): Promise<QuotaStatus> {
  const limit = dailyLimit();

  if (!isQuotaEnforced()) {
    warnQuotaDisabled();
    return { used: 0, limit, allowed: true, enforced: false };
  }

  if (!process.env.DATABASE_URL) {
    return { used: 0, limit, allowed: true, enforced: false };
  }

  try {
    const { prisma } = await import("@/lib/prisma");

    const row = await prisma.dailyUsage.findUnique({
      where: { identityHash_day: { identityHash: hash, day: today() } },
      select: { count: true },
    });

    const used = row?.count ?? 0;
    return { used, limit, allowed: used < limit, enforced: true };
  } catch (cause) {
    // Sayaç okunamıyorsa kullanıcıyı cezalandırma; sohbet aksamasın.
    console.error("[quota] Sayaç okunamadı, kota uygulanmıyor.", cause);
    return { used: 0, limit, allowed: true, enforced: false };
  }
}

/**
 * Bir arama hakkını harcar ve yeni durumu döndürür.
 *
 * Artırma `ON CONFLICT DO UPDATE` ile tek turda yapılır: iki eşzamanlı istek
 * aynı satırı okuyup aynı değeri yazarsa kullanıcı bedava hak kazanırdı.
 */
export async function consumeQuota(hash: string): Promise<QuotaStatus> {
  const limit = dailyLimit();

  /**
   * Kapalıyken sayaç ARTIRILMAZ. Yalnızca kapıyı açık bırakıp saymaya devam
   * etseydik, bayrağı geri kapattığımız an kullanıcı gün içinde biriken tüm
   * test aramalarını ödemiş olurdu.
   */
  if (!isQuotaEnforced()) {
    warnQuotaDisabled();
    return { used: 0, limit, allowed: true, enforced: false };
  }

  if (!process.env.DATABASE_URL) {
    return { used: 0, limit, allowed: true, enforced: false };
  }

  try {
    const { prisma } = await import("@/lib/prisma");
    const day = today();

    const row = await prisma.dailyUsage.upsert({
      where: { identityHash_day: { identityHash: hash, day } },
      create: { identityHash: hash, day, count: 1 },
      update: { count: { increment: 1 } },
      select: { count: true },
    });

    return {
      used: row.count,
      limit,
      allowed: row.count <= limit,
      enforced: true,
    };
  } catch (cause) {
    console.error("[quota] Sayaç artırılamadı.", cause);
    return { used: 0, limit, allowed: true, enforced: false };
  }
}

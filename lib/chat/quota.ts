import { createHash } from "node:crypto";

import type { TierLimits } from "./tier";

/**
 * ---------------------------------------------------------------------------
 * Ücretsiz kullanım kotası
 * ---------------------------------------------------------------------------
 * Kota MESAJ başına değil, ÜRÜN ARAMASI başına harcanır.
 *
 * Sebebi akışın kendisi: kullanıcı "mouse arıyorum" dedikten sonra asistan
 * 3-4 soru soruyor. Mesaj başına saysaydık tek bir ürün araması hakkın
 * tamamını yerdi ve kullanıcı tavsiyeyi hiç göremezdi. "Başkalarını göster"
 * gibi iyileştirmeler de ücretsizdir — aynı aramanın devamıdır.
 *
 * Hak KATMANA bağlıdır ve iki farklı PENCEREDE tutulur (bkz. lib/chat/tier.ts):
 *
 *   misafir → ömürlük 1 arama → `guest_usage` tablosu, hiç sıfırlanmaz
 *   üye     → günlük  3 arama → `daily_usage` tablosu, UTC gününde sıfırlanır
 *
 * Bu dosya sınırı belirlemez, verilen sınırı uygular.
 * ---------------------------------------------------------------------------
 */

/**
 * Kota zorlaması açık mı?
 *
 * `.env.local` içinde `ENFORCE_FREE_QUOTA="false"` ile kapatılır. Amacı
 * geliştirme sırasında akışı baştan sona tekrar tekrar deneyebilmek: misafir
 * katmanının TEK araması, bir hatayı kovalarken ilk denemede tükeniyor.
 *
 * ÜRETİMDE ÇALIŞMAZ — bayrak yalnızca production DIŞINDA dikkate alınır.
 * Sebep: bu sayaç, kendi anahtarını getirmeyen kullanıcıların bize çıkardığı
 * LLM ve Firecrawl maliyetini sınırlayan TEK koruma. Yanlışlıkla üretime
 * taşınan bir ortam değişkeni o korumayı sessizce kaldırırdı ve bunu ancak
 * faturada fark ederdik. Sınırların koda gömülü olması (bkz. lib/chat/tier.ts)
 * o hatayı imkânsız kılıyor — sayıların ortam değişkeniyle ezilebildiği eski
 * hâl, üretimde sınırı sessizce yükseltmenin açık kapısıydı.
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
 * Sayacın kime ait olduğunu belirleyen özeti üretir.
 *
 * Giriş yapmış kullanıcı HESABIYLA sayılır, IP'siyle değil. Bunun iki sonucu
 * var ve ikisi de istenen davranış:
 *
 *   * Kullanıcı ağ değiştirince hakkı sıfırlanmaz — hak hesabın.
 *   * Aynı ofisten/okuldan giren iki üye birbirinin hakkını yemez; NAT
 *     arkasındaki yüzlerce kişi tek bir IP paylaşıyor olabilir.
 *
 * Misafirin hesabı yok, geriye IP kalıyor. Hak ömürlük olduğu için bunun
 * sonucu ağır: paylaşılan bir IP'nin arkasındaki HERKES tek bir misafir hakkını
 * paylaşır ve o hak bir daha yenilenmez (bkz. lib/chat/tier.ts — bedel orada
 * gerekçesiyle yazılı).
 *
 * Önek ŞART: öneksiz bir kullanıcı kimliği ile bir IP teorik olarak aynı
 * dizeye çözülebilir ve iki farklı kişi tek sayacı paylaşırdı.
 *
 * Ham IP hiçbir yere YAZILMAZ; veritabanına yalnızca bu özet gider
 * (bkz. prisma/schema.prisma, DailyUsage).
 */
export function quotaIdentity(input: {
  userId: string | null;
  clientKey: string;
  /**
   * Sayacın AD ALANI. Aynı kişi için birbirinden bağımsız sayaçlar tutmayı
   * sağlar: arama hakkı bittiğinde kimlik sorusu muafiyetinin de bitmiş
   * sayılmaması gerekiyor (bkz. app/api/chat/route.ts — erken kapı).
   *
   * Varsayılan `"search"` HİÇ önek eklemiyor. Eklenseydi üretimdeki bütün
   * özetler değişir ve herkesin harcanmış hakkı bir anda sıfırlanırdı —
   * misafirin ömürlük hakkı düşünülünce sessiz ve geri alınamaz bir hata.
   *
   * `"message"` — tur başına harcanan mesaj sayacı (bkz. lib/chat/tier.ts,
   * `messageLimitsFor`). Arama sayacından ayrı tutulması ŞART: ikisi aynı
   * satıra yazsaydı bir bilgi sorusu arama hakkını yer, dört soru soran
   * kullanıcı hiç ürün göremezdi.
   */
  scope?: "search" | "about" | "message";
}): string {
  const scoped = input.userId ? `user:${input.userId}` : `ip:${input.clientKey}`;
  const namespaced =
    input.scope && input.scope !== "search" ? `${input.scope}:${scoped}` : scoped;

  return createHash("sha256").update(`${salt()}:${namespaced}`).digest("hex");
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

/**
 * Hak TAMAMEN bitti mi?
 *
 * `allowed` ile karıştırılmamalı. `consumeQuota` harcama anında
 * `allowed: count <= limit` döndürüyor — yani "başlattığın arama sınır
 * içindeydi". Bu fonksiyon farklı bir soruyu yanıtlıyor: "BİR TANE DAHA
 * yapabilir mi?" Misafirin tek hakkını kullandığı an ilki `true`, ikincisi
 * `true` olur; arayüzü kilitleyen ikincisidir.
 */
export function isExhausted(status: QuotaStatus): boolean {
  return status.enforced && status.used >= status.limit;
}

/** Sayaç ölçülemiyor: istek geçer, kimse kilitlenmez. */
function unmeasured(limit: number): QuotaStatus {
  return { used: 0, limit, allowed: true, enforced: false };
}

/** Sayacı okumadan önceki ortak kontroller; `null` "devam et" demektir. */
function shortCircuit(limit: number): QuotaStatus | null {
  /**
   * Sınırsız katmanda (yönetici) sayaç HİÇ tutulmaz.
   *
   * Tutulsaydı her arama bir veritabanı turu harcardı ve karşılığında hiçbir
   * karara girmeyen bir sayı üretirdi — `used >= Infinity` hiçbir zaman doğru
   * olmuyor.
   */
  if (!Number.isFinite(limit)) return unmeasured(limit);

  if (!isQuotaEnforced()) {
    warnQuotaDisabled();
    return unmeasured(limit);
  }

  if (!process.env.DATABASE_URL) return unmeasured(limit);

  return null;
}

/**
 * Mevcut durumu okur. Sayacı ARTIRMAZ — kontrol ile harcama ayrıdır, çünkü
 * her mesaj bir arama başlatmıyor.
 *
 * @param limits Katmanın hakkı ve penceresi (bkz. lib/chat/tier.ts).
 */
export async function readQuota(
  hash: string,
  limits: TierLimits,
): Promise<QuotaStatus> {
  const limit = limits.searches;

  const early = shortCircuit(limit);
  if (early) return early;

  try {
    const { prisma } = await import("@/lib/prisma");

    const used =
      limits.window === "lifetime"
        ? ((
            await prisma.guestUsage.findUnique({
              where: { identityHash: hash },
              select: { count: true },
            })
          )?.count ?? 0)
        : ((
            await prisma.dailyUsage.findUnique({
              where: { identityHash_day: { identityHash: hash, day: today() } },
              select: { count: true },
            })
          )?.count ?? 0);

    return { used, limit, allowed: used < limit, enforced: true };
  } catch (cause) {
    // Sayaç okunamıyorsa kullanıcıyı cezalandırma; sohbet aksamasın.
    console.error("[quota] Sayaç okunamadı, kota uygulanmıyor.", cause);
    return unmeasured(limit);
  }
}

/**
 * Bir arama hakkını harcar ve yeni durumu döndürür.
 *
 * Artırma `ON CONFLICT DO UPDATE` ile tek turda yapılır: iki eşzamanlı istek
 * aynı satırı okuyup aynı değeri yazarsa kullanıcı bedava hak kazanırdı.
 */
export async function consumeQuota(
  hash: string,
  limits: TierLimits,
): Promise<QuotaStatus> {
  const limit = limits.searches;

  /**
   * Kapalıyken sayaç ARTIRILMAZ. Yalnızca kapıyı açık bırakıp saymaya devam
   * etseydik, bayrağı geri kapattığımız an kullanıcı biriken tüm test
   * aramalarını ödemiş olurdu — misafirin ömürlük tek hakkında bu, hesabı
   * kalıcı olarak yakmak demek.
   */
  const early = shortCircuit(limit);
  if (early) return early;

  try {
    const { prisma } = await import("@/lib/prisma");

    const count =
      limits.window === "lifetime"
        ? (
            await prisma.guestUsage.upsert({
              where: { identityHash: hash },
              create: { identityHash: hash, count: 1 },
              update: { count: { increment: 1 } },
              select: { count: true },
            })
          ).count
        : (
            await prisma.dailyUsage.upsert({
              where: {
                identityHash_day: { identityHash: hash, day: today() },
              },
              create: { identityHash: hash, day: today(), count: 1 },
              update: { count: { increment: 1 } },
              select: { count: true },
            })
          ).count;

    return { used: count, limit, allowed: count <= limit, enforced: true };
  } catch (cause) {
    console.error("[quota] Sayaç artırılamadı.", cause);
    return unmeasured(limit);
  }
}

/**
 * ---------------------------------------------------------------------------
 * Harcanmış bir hakkı GERİ VERİR
 * ---------------------------------------------------------------------------
 * Hak, arama BAŞLARKEN harcanıyor (bkz. app/api/chat/route.ts) ve bu doğru:
 * sayaç, korumak istediği maliyetin önünde durmalı. Ama o sıra bir boşluk
 * bırakıyordu — hak gidiyor, ürün çekimi sonra yapılıyor ve çekim TAMAMEN
 * başarısız olursa kullanıcı hiçbir şey görmediği hâlde hakkı yanmış oluyordu.
 *
 * ÖLÇÜLDÜ (2026-07-30): Akakçe bot korumasına takıldı, iki tur üst üste boş
 * döndü ve o kimliğin misafir hakkı tükendi. Misafirin hakkı ÖMÜRLÜK olduğu
 * için sonuç kalıcı: kullanıcı, bizim tarafımızdaki bir arıza yüzünden
 * uygulamayı bir daha hiç deneyemez hâle geliyordu. Faturayı hatayı yapmayan
 * taraf ödüyordu.
 *
 * NEDEN "SONRA HARCA" DEĞİL DE İADE:
 * Harcamayı çekim başarılı olduktan sonraya almak da düşünüldü ama akışı
 * bozuyor — planın kurulduğu tur ile ürünlerin gösterildiği tur çoğu zaman AYNI
 * DEĞİL, arada 3-4 soru var. O tasarımda kullanıcı arka arkaya plan kurup hiç
 * sayaç kıpırdatmadan LLM maliyeti üretebilirdi. İade, sayacın koruyucu sırasını
 * bozmadan yalnızca haksız kalan durumu düzeltiyor.
 *
 * TABANI SIFIR (`GREATEST(count - 1, 0)`): eksiye düşen bir sayaç, kullanıcıya
 * hiç kazanmadığı bir arama hakkı vermek olurdu. Satır yoksa hiçbir şey yapmaz —
 * iade edilecek bir harcama da yok demektir.
 */
export async function refundQuota(
  hash: string,
  limits: TierLimits,
): Promise<QuotaStatus> {
  const limit = limits.searches;

  const early = shortCircuit(limit);
  if (early) return early;

  try {
    const { prisma } = await import("@/lib/prisma");

    if (limits.window === "lifetime") {
      await prisma.$executeRaw`
        UPDATE public.guest_usage
        SET count = GREATEST(count - 1, 0), updated_at = now()
        WHERE identity_hash = ${hash}
      `;
    } else {
      await prisma.$executeRaw`
        UPDATE public.daily_usage
        SET count = GREATEST(count - 1, 0), updated_at = now()
        WHERE identity_hash = ${hash} AND day = ${today()}
      `;
    }

    /**
     * Güncel durum YENİDEN OKUNUYOR, elde tutulan sayıdan çıkarılmıyor. Fark
     * eşzamanlılıkta ortaya çıkar: aynı kimlikle paralel giden başka bir tur
     * sayacı değiştirmiş olabilir ve bellekteki değer onu görmez.
     */
    return await readQuota(hash, limits);
  } catch (cause) {
    /**
     * İade edilemezse kullanıcı bir hak kaybeder ama sohbet AKSAMAZ. Bu yönde
     * hata yapmak doğru: iade bir düzeltme, turun kendisi değil.
     */
    console.error("[quota] Hak iade edilemedi.", cause);
    return unmeasured(limit);
  }
}

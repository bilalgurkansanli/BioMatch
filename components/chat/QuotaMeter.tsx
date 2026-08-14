import { TIER_LIMITS, type UserTier } from "@/lib/chat/tier";
import { cn } from "@/lib/utils";

/**
 * ---------------------------------------------------------------------------
 * Arama hakkı göstergesi
 * ---------------------------------------------------------------------------
 * Kullanıcı hakkının bittiğini ancak DUVARA ÇARPTIĞINDA öğreniyordu: mesajı
 * yazıyor, gönderiyor ve "hakkın doldu" cevabını alıyordu. Sayı ekranda
 * dururken ise kaçıncı aramada olduğunu baştan biliyor — giriş yapma kararını
 * da duvara çarpmadan verebiliyor.
 *
 * ---------------------------------------------------------------------------
 * İKİ KAYNAK, BİR GÖSTERGE
 * ---------------------------------------------------------------------------
 * İlk mesajdan ÖNCE sunucudan gelmiş bir sayı yok; o ana kadar KATMANIN
 * sınırı gösteriliyor (`TIER_LIMITS`) ve "kullanılan" bilinmiyor. Tur
 * tamamlandığında sunucu gerçek sayacı bildiriyor (bkz. types/chat.ts) ve
 * gösterge ona geçiyor.
 *
 * Alternatif, açılışta ayrı bir istek atıp sayacı okumaktı. Yapılmadı: her
 * sayfa açılışına bir veritabanı turu eklerdi ve karşılığı yalnızca ilk mesaja
 * kadar görünen bir sayı olurdu.
 *
 * ---------------------------------------------------------------------------
 * SAYI BAĞLAYICI DEĞİL, BİLGİLENDİRİCİ
 * ---------------------------------------------------------------------------
 * Gerçek kapı sunucuda (bkz. app/api/chat/route.ts). Buradaki gösterge yalnızca
 * kullanıcıya durumu söylüyor; istemcide değiştirilmesi hiçbir sınırı
 * gevşetmez.
 * ---------------------------------------------------------------------------
 */

interface QuotaMeterProps {
  tier: UserTier;
  /** Sunucudan gelen güncel sayaç; ilk turdan önce yok. */
  quota?: { used: number; limit: number; window: "lifetime" | "daily" } | null;
  className?: string;
}

export function QuotaMeter({ tier, quota, className }: QuotaMeterProps) {
  const katman = TIER_LIMITS[tier];

  /**
   * Sınırsız katmanda gösterge HİÇ ÇİZİLMİYOR. "∞ / ∞" yazmak ekranda yer
   * kaplayan ama hiçbir karara girmeyen bir satır olurdu.
   */
  if (!Number.isFinite(katman.searches)) return null;

  const limit = quota?.limit ?? katman.searches;
  const kullanilan = quota?.used ?? null;
  const kalan = kullanilan === null ? null : Math.max(0, limit - kullanilan);

  const pencere = quota?.window ?? katman.window;
  const pencereMetni = pencere === "daily" ? "bugün" : "toplam";

  /** Hak bittiğinde renk değişiyor — sayıyı okumadan da fark edilsin. */
  const bitti = kalan === 0;

  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 border-t border-border px-3 py-2.5",
        className,
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-medium text-muted">
          Arama hakkı
        </span>

        <span
          className={cn(
            "text-[11px] font-semibold tabular-nums",
            bitti ? "text-red-500" : "text-foreground",
          )}
        >
          {kalan === null ? `${limit} ${pencereMetni}` : `${kalan} / ${limit}`}
        </span>
      </div>

      {/*
        Çubuk, sayının GÖRSEL karşılığı — ikisi aynı bilgiyi veriyor ama çubuk
        bir bakışta okunuyor. `kalan` bilinmiyorken (ilk turdan önce) çizilmiyor:
        dolu bir çubuk göstermek, henüz ölçülmemiş bir şeyi ölçülmüş gibi
        sunmak olurdu.
      */}
      {kalan !== null ? (
        <div
          className="h-1 w-full overflow-hidden rounded-full bg-surface-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={kalan}
          aria-label="Kalan arama hakkı"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-500 ease-out",
              bitti ? "bg-red-500" : "bg-brand",
            )}
            style={{ width: `${(kalan / limit) * 100}%` }}
          />
        </div>
      ) : null}

      <p className="text-[10px] leading-relaxed text-muted">
        {pencere === "daily"
          ? "Her gün yenilenir."
          : "Bu hak yenilenmez; giriş yaparsan günde " +
            `${TIER_LIMITS.member.searches} arama hakkın olur.`}
      </p>
    </div>
  );
}

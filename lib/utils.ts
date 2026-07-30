import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Koşullu Tailwind sınıflarını birleştirir ve çakışan utility'leri
 * (örn. `px-2` + `px-4`) sonuncusu kazanacak şekilde sadeleştirir.
 *
 * @example cn("px-2 py-1", isActive && "bg-brand", className)
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Uygulama genelinde kullanılan para birimi. */
const CURRENCY = "TRY";
const LOCALE = "tr-TR";

/**
 * Fiyatı Türk Lirası formatında gösterir.
 *
 * @param value Kuruş değil, TL cinsinden ondalıklı tutar (örn. 1299.9).
 * @example formatPrice(1299.9) // "1.299,90 ₺"
 */
export function formatPrice(value: number): string {
  return new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency: CURRENCY,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Büyük sayıları okunabilir kısaltmaya çevirir (yorum sayısı gösterimi için).
 *
 * @example formatCompactNumber(12480) // "12,5 B"
 */
export function formatCompactNumber(value: number): string {
  return new Intl.NumberFormat(LOCALE, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

/**
 * ---------------------------------------------------------------------------
 * Göreli zaman — "2 saat önce"
 * ---------------------------------------------------------------------------
 * Kova sınırları bilerek kaba: saniye ve dakika hassasiyeti bu ekranlarda bir
 * şey anlatmıyor, kullanıcının sorduğu soru "bu veri taze mi" — dakika mı 40
 * dakika mı olduğu değil.
 *
 * DİKKAT: çıktı "şimdi"ye bağlı, yani aynı girdi iki farklı anda iki farklı
 * sonuç verir. Sunucuda çizilip istemcide hidrasyona giren bir ağaçta bu
 * uyuşmazlık demek; çağıran taraf değeri MONTAJDAN SONRA hesaplamak zorunda
 * (bkz. components/chat/ProductCard.tsx).
 *
 * @param isoDate ISO 8601 zaman damgası.
 * @returns "az önce" | "12 dakika önce" | "2 saat önce" | "3 gün önce"
 *          Damga okunamıyorsa ya da GELECEKTEYSE null — saati ileri ayarlı bir
 *          makinede "-2 saat önce" yazmaktansa hiçbir şey yazmamak iyi.
 */
export function formatRelativeTime(isoDate: string): string | null {
  const then = new Date(isoDate).getTime();
  if (Number.isNaN(then)) return null;

  const elapsedMs = Date.now() - then;
  if (elapsedMs < 0) return null;

  const minutes = Math.floor(elapsedMs / 60_000);
  if (minutes < 1) return "az önce";

  const relative = new Intl.RelativeTimeFormat(LOCALE, { numeric: "always" });

  if (minutes < 60) return relative.format(-minutes, "minute");

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative.format(-hours, "hour");

  return relative.format(-Math.floor(hours / 24), "day");
}

/**
 * Bir sayıyı verilen aralığa sıkıştırır. Tavsiye motorundaki normalizasyon
 * adımlarında, hesaplanan skorların [0, 1] dışına taşmasını engellemek için
 * kullanılır.
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

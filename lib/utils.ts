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
 * Bir sayıyı verilen aralığa sıkıştırır. Tavsiye motorundaki normalizasyon
 * adımlarında, hesaplanan skorların [0, 1] dışına taşmasını engellemek için
 * kullanılır.
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

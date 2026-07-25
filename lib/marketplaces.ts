import type { Marketplace } from "@/types/chat";

/**
 * Pazaryerlerinin arayüzde gösterim bilgisi.
 *
 * Rozet renkleri tam sınıf adı olarak yazılır (şablon birleştirme yok):
 * Tailwind sınıf isimlerini kaynak kodda statik olarak tarar, `bg-${x}-500`
 * gibi dinamik birleştirmeler üretim derlemesinde silinir.
 */
interface MarketplaceMeta {
  /** Kullanıcıya gösterilen ad. */
  label: string;
  /** Ürün kartındaki pazaryeri rozetinin sınıfları. */
  badgeClassName: string;
}

export const MARKETPLACE_META: Record<Marketplace, MarketplaceMeta> = {
  TRENDYOL: {
    label: "Trendyol",
    badgeClassName:
      "bg-orange-500/10 text-orange-700 ring-orange-500/25 dark:text-orange-300",
  },
  HEPSIBURADA: {
    label: "Hepsiburada",
    badgeClassName:
      "bg-rose-500/10 text-rose-700 ring-rose-500/25 dark:text-rose-300",
  },
  AMAZON_TR: {
    label: "Amazon TR",
    badgeClassName:
      "bg-sky-500/10 text-sky-700 ring-sky-500/25 dark:text-sky-300",
  },
};

/** Bilinmeyen bir değer gelirse arayüzü kırmadan makul bir ad üretir. */
export function marketplaceLabel(marketplace: Marketplace): string {
  return MARKETPLACE_META[marketplace]?.label ?? marketplace;
}

import type { Metadata } from "next";

import { ProductCard } from "@/components/chat/ProductCard";
import { InteractiveHoverButton } from "@/components/ui/interactive-hover-button";
import type { RecommendedProduct } from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * /demo/incele-button — "İncele" düğmesinin vitrin sayfası
 * ---------------------------------------------------------------------------
 * Ürün kartları yalnızca gerçek bir öneri turundan sonra çiziliyor; düğmeyi
 * kart bağlamında görebilmek için buradaki ürünler SAHTE.
 *
 * `imageUrl` bilerek null: görselsiz hâl kartın yedek ikonunu gösteriyor ve
 * demo, uzak bir görsel sunucusuna bağımlı olmuyor.
 *
 * SİLİNEBİLİR: ürün için gerekli değil.
 * ---------------------------------------------------------------------------
 */

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

const MOCK_PRODUCTS: RecommendedProduct[] = [
  {
    id: "demo-1",
    name: "Logitech G502 X Kablolu Oyuncu Mouse 25600 DPI",
    brand: "Logitech",
    marketplace: "AKAKCE",
    imageUrl: null,
    productUrl: "https://www.akakce.com/",
    price: 1349.9,
    rating: null,
    reviewCount: 0,
    sellerCount: 14,
    fpScore: 0.92,
    rank: 1,
    reason: "Bütçenin altında kalırken en yüksek sensör hassasiyetini veriyor.",
    specs: { dpi: "25600 DPI", agirlik: "89 g", baglanti: "Kablolu" },
  },
  {
    id: "demo-2",
    name: "Razer DeathAdder Essential",
    brand: "Razer",
    marketplace: "TRENDYOL",
    imageUrl: null,
    productUrl: "https://www.trendyol.com/",
    price: 899,
    rating: 4.6,
    reviewCount: 2847,
    fpScore: 0.78,
    rank: 2,
    reason: "Uzun süreli kullanımda en rahat kavrama.",
    specs: { dpi: "6400 DPI", agirlik: "96 g" },
  },
  {
    /*
      MARKASIZ ürün — pazaryeri rozetinin sağa yaslı kalıp kalmadığını
      gösteren tek durum (bkz. ProductCard, `ml-auto` notu). Marka adı da
      bilerek uzun tutuldu: kısalarak rozete yer açmalı.
    */
    id: "demo-3",
    name: "Artema A45708STA Rain L Duş Başlığı",
    brand: null,
    marketplace: "HEPSIBURADA",
    imageUrl: null,
    productUrl: "https://www.hepsiburada.com/",
    price: 1217.99,
    rating: null,
    reviewCount: 0,
    sellerCount: 29,
    fpScore: 0.72,
    rank: 3,
    reason: "Yağmur tipi, 29 mağazada bulunuyor ve orta fiyat seviyesinde.",
  },
];

export default function InceleButtonDemoPage() {
  return (
    <main className="min-h-dvh bg-background px-6 py-16">
      <div className="mx-auto flex max-w-4xl flex-col gap-12">
        <div className="flex flex-col gap-2">
          <h1 className="text-xl font-semibold">
            İncele düğmesi — InteractiveHoverButton
          </h1>
          <p className="max-w-lg text-sm leading-relaxed text-muted">
            Üzerine gelin: marka rengindeki nokta büyüyerek zemini dolduruyor ve
            metin ikonuyla birlikte yerini alıyor. Tema düğmesiyle açık/koyu
            arasında geçip iki temada da okunduğunu görebilirsiniz.
          </p>
        </div>

        {/* Tek başına, doğal ölçüsünde */}
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-muted">
            Doğal ölçü (bağlantı ve düğme hâli)
          </h2>
          <div className="flex flex-wrap items-center gap-4">
            <InteractiveHoverButton
              href="https://www.akakce.com/"
              target="_blank"
              rel="noopener noreferrer"
              text="İncele"
            />
            <InteractiveHoverButton text="Düğme" />
          </div>
        </section>

        {/* Gerçek kart içinde */}
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-muted">
            Ürün kartı içinde (gerçek kullanım)
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MOCK_PRODUCTS.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

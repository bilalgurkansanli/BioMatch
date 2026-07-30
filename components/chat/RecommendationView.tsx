"use client";

import { useState } from "react";

import { LayoutGrid, Table2 } from "lucide-react";

import { cn } from "@/lib/utils";
import type { RecommendedProduct } from "@/types/chat";

import { ProductCard } from "./ProductCard";
import { ProductComparison } from "./ProductComparison";

/**
 * ---------------------------------------------------------------------------
 * Tavsiye listesinin görünümü
 * ---------------------------------------------------------------------------
 * Aynı ürün kümesini iki biçimde gösterir: KARTLAR ve KARŞILAŞTIRMA TABLOSU.
 *
 * İkisi birlikte DEĞİL, dönüşümlü. Tabloyu kartların altına eklemek aynı veriyi
 * iki kez çizmek, sohbet akışında da her tavsiyeyi iki ekran boyuna uzatmak
 * olurdu. Kullanıcı listeye ilk baktığında ürünleri tanımak istiyor (görsel,
 * fiyat, "İncele"); farkları sormak ikinci adım.
 *
 * VARSAYILAN KARTLAR. Tablo veriyi daha yoğun gösteriyor ama görsel ve satın
 * alma düğmesi taşımıyor; ilk temasta ürün tanımak için kart gerekiyor.
 *
 * DURUM BURADA, `MessageBubble`'da değil: seçim TEK BİR tavsiye mesajına ait.
 * Yukarı taşınsaydı sohbetteki bütün listeler birlikte biçim değiştirirdi —
 * kullanıcı eski bir listeyi karşılaştırmak istediğinde ekrandaki hepsi
 * değişirdi.
 *
 * Seçim KALICI DEĞİL: yeni bir tavsiye kartlarla geliyor. Kalıcı olsaydı
 * kullanıcı bir kez tabloya geçtikten sonra bir daha ürün görseli görmezdi.
 * ---------------------------------------------------------------------------
 */

interface RecommendationViewProps {
  products: RecommendedProduct[];
  className?: string;
}

/**
 * Ürün ızgarasında tek bir kartın yerleşimi — yalnızca `lg` ve üstü.
 *
 * NEDEN 6 SÜTUN: sabit `lg:grid-cols-3` ızgarada 4 ürün 3+1'e bölünüyordu ve
 * tek başına kalan dördüncü kart, sol kenara yaslı boşlukla birlikte kırık
 * görünüyordu. 6 sütun hem 3'e hem 2'ye tam bölündüğü için her adet kendi
 * düzenini kurabiliyor — 12 sütun da işe yarardı ama gereksiz.
 *
 * Adede göre:
 *   1  -> ortada tek kart
 *   2  -> ortada iki kart (3'lünün kart genişliğiyle aynı; yarım genişlik
 *         yapsaydık aynı sohbette kartlar birbirinden farklı boyutta olurdu)
 *   3  -> yan yana üç
 *   4  -> 2 + 2
 *   5  -> 3 + 2, alttakiler ÜSTTEKİLERİN KESİŞİMİNE oturur: alt kart 2.–3.
 *         sütunu kaplar, yani üstteki 1. (1–2) ve 2. (3–4) kartın tam arasına
 *   6+ -> satır başına üç
 *
 * `col-start` verilen kartlar bir sonraki satıra kendiliğinden düşer: ızgara
 * yerleştirme algoritması, istenen sütunun boş olduğu ilk satırı arıyor.
 */
function gridItemClass(count: number, index: number): string {
  if (count === 1) return "lg:col-span-2 lg:col-start-3";

  if (count === 2) {
    return index === 0
      ? "lg:col-span-2 lg:col-start-2"
      : "lg:col-span-2 lg:col-start-4";
  }

  if (count === 4) return "lg:col-span-3";

  if (count === 5) {
    if (index === 3) return "lg:col-span-2 lg:col-start-2";
    if (index === 4) return "lg:col-span-2 lg:col-start-4";
    return "lg:col-span-2";
  }

  // 3, 6 ve üstü: satır başına üç, artan kart normal akışta devam eder.
  return "lg:col-span-2";
}

interface ViewOption {
  value: "cards" | "table";
  label: string;
  icon: typeof LayoutGrid;
}

const VIEWS: readonly ViewOption[] = [
  { value: "cards", label: "Kartlar", icon: LayoutGrid },
  { value: "table", label: "Karşılaştır", icon: Table2 },
];

export function RecommendationView({
  products,
  className,
}: RecommendationViewProps) {
  const [view, setView] = useState<ViewOption["value"]>("cards");

  if (products.length === 0) return null;

  /**
   * TEK ÜRÜNDE ANAHTAR GÖSTERİLMEZ: karşılaştırma en az iki şey gerektirir.
   * Tek satırlık bir tabloya geçiş düğmesi, hiçbir şey yapmayan bir düğme olur.
   */
  const canCompare = products.length > 1;
  const activeView = canCompare ? view : "cards";

  return (
    /* `pl-11`: kartlar asistan balonuyla aynı hizada başlar (avatar + boşluk). */
    <div className={cn("flex flex-col gap-2 pl-11", className)}>
      {canCompare ? (
        <div
          className="flex items-center gap-1 self-end rounded-lg border border-border bg-surface p-0.5"
          role="group"
          aria-label="Liste görünümü"
        >
          {VIEWS.map((option) => {
            const isActive = activeView === option.value;
            const Icon = option.icon;

            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setView(option.value)}
                /**
                 * `aria-pressed` — `aria-selected` DEĞİL: bunlar sekme değil,
                 * iki durumlu düğme. Sekme rolü `tablist`/`tabpanel` yapısı ve
                 * ok tuşu gezinmesi bekler; burada ikisi de yok.
                 */
                aria-pressed={isActive}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors",
                  isActive
                    ? "bg-brand/10 text-brand"
                    : "text-muted hover:bg-surface-muted hover:text-foreground",
                )}
              >
                <Icon className="size-3.5" aria-hidden />
                {option.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {activeView === "table" ? (
        <ProductComparison products={products} />
      ) : (
        <ul
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
          aria-label="Önerilen ürünler"
        >
          {products.map((product, index) => (
            <li
              key={product.id}
              className={cn("flex", gridItemClass(products.length, index))}
            >
              <ProductCard product={product} className="w-full" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

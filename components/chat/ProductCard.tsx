"use client";

import { useState } from "react";

import Image from "next/image";
import { ExternalLink, ImageOff, Star, Store } from "lucide-react";

import { MARKETPLACE_META, marketplaceLabel } from "@/lib/marketplaces";
import { cn, formatCompactNumber, formatPrice } from "@/lib/utils";
import type { RecommendedProduct } from "@/types/chat";

interface ProductCardProps {
  product: RecommendedProduct;
  className?: string;
}

/** Sıralamaya göre madalya rengi — 1. altın, 2. gümüş, 3. bronz. */
const RANK_STYLES: Record<number, string> = {
  1: "bg-amber-400 text-amber-950",
  2: "bg-slate-300 text-slate-900",
  3: "bg-orange-300 text-orange-950",
};

/**
 * Tavsiye edilen tek bir ürünün kartı.
 *
 * Saf sunum bileşenidir; veri çekmez, yalnızca aldığı `product` nesnesini çizer.
 * `"use client"` direktifinin tek sebebi görsel yüklenemediğinde yedek ikona
 * düşmek için tutulan yerel durumdur.
 */
export function ProductCard({ product, className }: ProductCardProps) {
  const [hasImageError, setHasImageError] = useState(false);

  const marketplace = MARKETPLACE_META[product.marketplace];
  const showImage = Boolean(product.imageUrl) && !hasImageError;

  // F/P skoru 0–1 aralığında gelir; ilerleme çubuğu için yüzdeye çevrilir.
  const fpPercent = Math.round(product.fpScore * 100);

  return (
    <article
      className={cn(
        "group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface",
        "shadow-sm transition-shadow hover:shadow-md",
        className,
      )}
    >
      {/* --- Görsel + rozetler --- */}
      <div className="relative aspect-4/3 w-full overflow-hidden bg-surface-muted">
        {showImage ? (
          <Image
            src={product.imageUrl as string}
            alt={product.name}
            fill
            // Kartlar mobilde tam genişlik, tablette yarım, masaüstünde üçte bir.
            sizes="(min-width: 1024px) 300px, (min-width: 640px) 50vw, 100vw"
            /**
             * `object-contain`, `object-cover` DEĞİL: ürün fotoğrafları
             * kırpılmamalı — mouse'un kuyruğunu ya da klavyenin kenarını
             * kesmek, kullanıcının bakmak istediği şeyi kesmek olur.
             *
             * Dolgu 4'ten 1'e indirildi: kaynak görseller zaten kendi beyaz
             * kenarlarıyla geliyor, üstüne bizim boşluğumuz binince ürün
             * kartın ortasında küçücük kalıyordu.
             */
            className="object-contain p-1 transition-transform duration-300 group-hover:scale-105"
            onError={() => setHasImageError(true)}
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted">
            <ImageOff className="size-8" aria-hidden />
            <span className="sr-only">Ürün görseli yok</span>
          </div>
        )}

        <span
          className={cn(
            "absolute left-3 top-3 flex size-7 items-center justify-center rounded-full text-xs font-bold shadow-sm",
            RANK_STYLES[product.rank] ?? "bg-surface text-foreground",
          )}
          aria-label={`${product.rank}. sırada`}
        >
          {product.rank}
        </span>

        <span
          className={cn(
            "absolute right-3 top-3 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset backdrop-blur-sm",
            marketplace.badgeClassName,
          )}
        >
          {marketplace.label}
        </span>
      </div>

      {/* --- Metin içeriği --- */}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          {product.brand ? (
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
              {product.brand}
            </span>
          ) : null}

          <h3 className="line-clamp-2 text-sm font-semibold leading-snug">
            {product.name}
          </h3>
        </div>

        {/*
          Güven satırı — kaynağa göre değişir.

          Fiyat karşılaştırma kaynakları (Akakçe) puan yayımlamıyor. Orada
          herkese "Henüz puanlanmamış" yazmak teknik olarak doğru ama boş bir
          cümle: kullanıcı bunu her üründe görüyor ve hiçbir şey öğrenmiyor.
          Satıcı sayısı ise o kümedeki tek gerçek ayırt edici sinyal.
        */}
        {product.rating !== null ? (
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <Star
              className="size-3.5 fill-amber-400 text-amber-400"
              aria-hidden
            />
            <span className="font-medium text-foreground">
              {product.rating.toFixed(1)}
            </span>
            <span>({formatCompactNumber(product.reviewCount)} yorum)</span>
          </div>
        ) : product.sellerCount ? (
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <Store className="size-3.5" aria-hidden />
            {product.sellerCount > 1 ? (
              <>
                <span className="font-medium text-foreground">
                  {product.sellerCount}
                </span>
                <span>mağazada satılıyor</span>
              </>
            ) : (
              <span>Tek mağazada satılıyor</span>
            )}
          </div>
        ) : (
          <span className="text-xs text-muted">Henüz puanlanmamış</span>
        )}

        {/* Teknik özellik rozetleri */}
        {product.specs && Object.keys(product.specs).length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {Object.entries(product.specs)
              // Kart yüksekliğini sabit tutmak için en fazla 3 özellik gösterilir.
              .slice(0, 3)
              .map(([key, value]) => (
                <li
                  key={key}
                  className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] text-muted"
                >
                  {value}
                </li>
              ))}
          </ul>
        ) : null}

        {/* F/P skoru */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between text-[11px]">
            <span className="font-medium text-muted">Fiyat/Performans</span>
            <span className="font-semibold text-accent">{fpPercent}</span>
          </div>
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
            role="meter"
            aria-valuenow={fpPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Fiyat/performans skoru"
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-500"
              style={{ width: `${fpPercent}%` }}
            />
          </div>
        </div>

        {product.reason ? (
          <p className="text-xs leading-relaxed text-muted">{product.reason}</p>
        ) : null}

        {/*
          --- Fiyat karşılaştırması ---
          Uygulamanın asıl vaadi burada görünür hâle geliyor: aynı ürün başka
          mağazada da bulunduysa oradaki fiyat ve aradaki fark gösterilir.
          Yalnızca kazanan fiyatı göstermek, karşılaştırmayı yapıp sonucu
          saklamak olurdu.
        */}
        {product.otherOffers?.length ? (
          <div className="flex flex-col gap-1 rounded-lg bg-bg/60 px-2.5 py-2">
            <span className="text-[11px] font-medium text-muted">
              Aynı ürün başka mağazada
            </span>
            {product.otherOffers.map((offer) => (
              <a
                key={`${offer.marketplace}:${offer.productUrl}`}
                href={offer.productUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 text-xs text-muted transition-colors hover:text-brand"
              >
                <span>{marketplaceLabel(offer.marketplace)}</span>
                <span className="tabular-nums">
                  <span className="line-through">{formatPrice(offer.price)}</span>
                  <span className="ml-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                    +{formatPrice(offer.price - product.price)}
                  </span>
                </span>
              </a>
            ))}
          </div>
        ) : null}

        {/* --- Fiyat + CTA (kartın en altına yaslanır) --- */}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="text-lg font-semibold tracking-tight">
            {formatPrice(product.price)}
          </span>

          <a
            href={product.productUrl}
            target="_blank"
            // noopener: açılan sekmenin window.opener üzerinden bu sayfayı
            // yönlendirmesini engeller (tabnabbing).
            rel="noopener noreferrer"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5",
              "text-xs font-medium text-brand-foreground transition-colors hover:bg-brand-hover",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
            )}
          >
            İncele
            <ExternalLink className="size-3.5" aria-hidden />
            <span className="sr-only">
              — {product.name}, {marketplace.label} (yeni sekmede açılır)
            </span>
          </a>
        </div>
      </div>
    </article>
  );
}

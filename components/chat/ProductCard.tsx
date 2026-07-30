"use client";

import { useState } from "react";

import Image from "next/image";
import { ExternalLink, ImageOff, Star, Store } from "lucide-react";

import { useIsMounted } from "./useIsMounted";

import { InteractiveHoverButton } from "@/components/ui/interactive-hover-button";
import { MARKETPLACE_META, marketplaceLabel } from "@/lib/marketplaces";
import {
  cn,
  formatCompactNumber,
  formatPrice,
  formatRelativeTime,
} from "@/lib/utils";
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

  /**
   * "Fiyat 2 saat önce alındı" metni.
   *
   * YALNIZCA TARAYICIDA hesaplanıyor. Göreli zaman "şimdi"ye bağlı, bu kart ise
   * sunucuda da çizilebiliyor (bkz. app/s/[token]/page.tsx — paylaşılan sohbet);
   * sunucunun yazdığı metinle istemcinin hesapladığı metin arasındaki saniyeler
   * hidrasyon uyuşmazlığı demek (bkz. ./useIsMounted).
   *
   * Bedeli ilk karede metnin olmaması. Alternatifi (`suppressHydrationWarning`)
   * uyarıyı susturur ama uyuşmazlığın kendisini bırakır — susturulan uyarı,
   * çözülmüş bir sorun değil.
   *
   * ZAMANLAYICI YOK: metin ilk çizime sabit. Sekme saatlerce açık kalırsa
   * "az önce" bir süre sonra yaşlanır; asıl değerli durum (günler önceki bir
   * sohbetin açılması) doğru hesaplanıyor ve kart başına bir sayaç kurmak o
   * küçük sapma için ağır bir bedel. Kesin an `title` ve `dateTime` içinde
   * duruyor.
   */
  const isMounted = useIsMounted();

  const priceAge =
    isMounted && product.fetchedAt
      ? formatRelativeTime(product.fetchedAt)
      : null;

  const marketplace = MARKETPLACE_META[product.marketplace];
  const showImage = Boolean(product.imageUrl) && !hasImageError;

  // F/P skoru 0–1 aralığında gelir; ilerleme çubuğu için yüzdeye çevrilir.
  const fpPercent = Math.round(product.fpScore * 100);

  return (
    <article
      className={cn(
        "group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface",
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

      </div>

      {/* --- Metin içeriği --- */}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-col gap-1">
          {/*
            MARKA + PAZARYERİ aynı satırda; rozet sağa yaslı.

            Rozet eskiden görselin sağ üst köşesinde duruyordu ve orada
            OKUNMUYORDU: ürün fotoğrafları kendi beyaz kenarlarıyla geliyor
            (bkz. yukarıdaki `object-contain` notu), rozetin zemini ise saydam
            — beyazın üstünde açık mor bir yazı kalıyordu. `backdrop-blur`
            bulanıklaştıracak bir şey bulamadığı için çare olmuyordu.

            Kart yüzeyinde böyle bir belirsizlik yok: zemin `--surface` ve iki
            temada da biliniyor, dolayısıyla kontrast garanti. Ayrıca bilgi
            doğru komşusuna kavuştu — marka ve satıldığı yer aynı cümlenin
            parçası.
          */}
          <div className="flex items-center gap-2">
            {/*
              `min-w-0` + `truncate`: uzun marka adı rozeti kartın dışına
              itmesin, kendisi kısalsın.
            */}
            {product.brand ? (
              <span className="min-w-0 truncate text-[11px] font-medium uppercase tracking-wide text-muted">
                {product.brand}
              </span>
            ) : null}

            {/*
              `ml-auto` — `justify-between` DEĞİL: markası olmayan üründe
              (`brand: null`) satırda tek eleman kalıyor ve `justify-between`
              onu sola yaslardı. `ml-auto` her iki durumda da sağa yaslıyor.
            */}
            <span
              className={cn(
                "ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
                marketplace.badgeClassName,
              )}
            >
              {marketplace.label}
            </span>
          </div>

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
                  <span className="line-through">
                    {formatPrice(offer.price)}
                  </span>
                  <span className="ml-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                    +{formatPrice(offer.price - product.price)}
                  </span>
                </span>
              </a>
            ))}
          </div>
        ) : null}

        {/* --- Fiyat + CTA (kartın en altına yaslanır) --- */}
        {/*
          `items-end` — `items-center` DEĞİL: fiyatın altına tazelik satırı
          eklendi ve sol sütun iki satır oldu. Ortalama hizada düğme, fiyat ile
          notun ARASINA denk geliyordu; alta hizalanınca düğme fiyat satırının
          hizasında kalıyor.
        */}
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          {/* `min-w-0`: uzun fiyat + not düğmeyi kartın dışına itmesin. */}
          <div className="flex min-w-0 flex-col">
            <span className="text-lg font-semibold tracking-tight">
              {formatPrice(product.price)}
            </span>

            {/*
              --- FİYAT TAZELİĞİ ---
              Fiyatlar 6 saate kadar önbellekten geliyor (bkz.
              lib/products/cache.ts) ve bu süre içinde mağazada değişebiliyor.
              Kullanıcı bu sayıya bakıp karar veriyor; sayının ne kadar eski
              olduğunu söylemezsek, verdiği karar ona hiç söylemediğimiz bir
              varsayıma dayanıyor olur.

              YERİ BİLİNÇLİ: tam fiyatın altında. Uyarı, uyardığı şeyin yanında
              dururken okunuyor — giriş kutusunun altındaki genel sorumluluk
              notundan bu yüzden çıkarılmıştı (bkz.
              components/chat/ChatContainer.tsx).

              `<time>` + `title`: kova kaba ("2 saat önce") ama kesin an
              kaybolmuyor; imleci üstüne getiren kullanıcı tam tarihi görüyor,
              yardımcı teknolojiler de makine okunur damgayı alıyor.
            */}
            {priceAge && product.fetchedAt ? (
              <time
                dateTime={product.fetchedAt}
                title={new Date(product.fetchedAt).toLocaleString("tr-TR")}
                className="truncate text-[10px] leading-tight text-muted"
              >
                Fiyat {priceAge} alındı
              </time>
            ) : null}
          </div>

          {/*
            İkon `ArrowRight` DEĞİL: bu bağlantı yeni sekmede başka bir siteye
            gidiyor ve `ExternalLink` bunu söylüyor. Sağ ok "ilerle" demek
            olurdu — kullanıcı sekme değiştiğinde şaşırırdı.

            `w-28` sabit: fiyatla aynı satırda duruyor ve genişliği metne
            bırakmak, kartlar arasında farklı genişlikte düğmeler demek olurdu
            (ürün adı ve fiyat uzunluğu her kartta değişiyor). `shrink-0` da
            aynı sebeple — uzun fiyat düğmeyi ezmesin.
          */}
          <InteractiveHoverButton
            href={product.productUrl}
            target="_blank"
            // noopener: açılan sekmenin window.opener üzerinden bu sayfayı
            // yönlendirmesini engeller (tabnabbing).
            rel="noopener noreferrer"
            text="İncele"
            icon={ExternalLink}
            srLabel={`— ${product.name}, ${marketplace.label} (yeni sekmede açılır)`}
            className="w-28 shrink-0 px-3 py-1.5 text-xs"
          />
        </div>
      </div>
    </article>
  );
}

"use client";

import { ExternalLink } from "lucide-react";

import { useIsMounted } from "./useIsMounted";

import { marketplaceLabel } from "@/lib/marketplaces";
import {
  cn,
  formatCompactNumber,
  formatPrice,
  formatRelativeTime,
} from "@/lib/utils";
import type { RecommendedProduct } from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * Karşılaştırma tablosu
 * ---------------------------------------------------------------------------
 * Kart ızgarası tek tek ürünleri iyi anlatıyor ama kullanıcının listeye
 * bakarken sorduğu soru "bunların FARKI ne". Izgarada bu soruyu cevaplamak için
 * gözün dört kartın içinde aynı satırı araması gerekiyor.
 *
 * EK MALİYETİ YOK: tablo, kartların çizdiği veriyle aynı nesneden besleniyor
 * (`RecommendedProduct`). Ne bir istek, ne bir model çağrısı.
 *
 * ---------------------------------------------------------------------------
 * ÜRÜNLER SATIR, ÖZELLİKLER SÜTUN
 * ---------------------------------------------------------------------------
 * Klasik karşılaştırma tabloları bunun tersini yapar (ürünler sütun). Burada
 * ters çevrildi çünkü liste 6 üründen oluşabiliyor: 6 sütunluk bir tabloya ürün
 * adları sığmıyor, telefonda ise hiç sığmıyor. 6 SATIR ise sohbetin geri kalanı
 * gibi aşağı doğru akıyor.
 *
 * Karşılaştırma gücü kaybolmuyor, yön değişiyor: "en ucuz hangisi" sorusu bir
 * satırı değil bir sütunu taramak oluyor ve gözün işi aynı.
 *
 * ---------------------------------------------------------------------------
 * SÜTUNLAR VERİYE GÖRE ELENİR
 * ---------------------------------------------------------------------------
 * Her üründe AYNI değeri taşıyan bir sütun karşılaştırmaya hiçbir şey katmaz,
 * yalnızca tabloyu genişletir. Akakçe yolunda "Kaynak" sütunu tam olarak
 * böyle: bütün satırlar aynı kaynaktan geliyor ve sütun kendiliğinden düşüyor.
 *
 * Fiyat ve F/P bu kuralın DIŞINDA, her zaman gösteriliyor: ikisi listenin
 * varlık sebebi ve eşit çıktıklarında bile kullanıcının görmek istediği şey
 * onlar. "Hepsi aynı fiyat" da bir cevaptır; sütunu silmek o cevabı gizlemek
 * olurdu.
 *
 * TEKNİK ÖZELLİK SÜTUNU YOK. Canlı yolda `specs` her zaman boş geliyor
 * (bkz. lib/products/fetch.ts, `normalize`) — arama sonucu sayfası bu veriyi
 * taşımıyor. Üretimde hiç dolmayacak sütunlar eklemek, tabloyu bakılmayan boş
 * hücrelerle şişirmek olurdu.
 * ---------------------------------------------------------------------------
 */

interface ProductComparisonProps {
  /** Karşılaştırılacak ürünler; sıralama korunur (rank sırası). */
  products: RecommendedProduct[];
  className?: string;
}

/**
 * Ürünün gösterebildiği güven sinyali.
 *
 * Kaynağa göre değişiyor ve `ProductCard` ile AYNI kural uygulanıyor: puan
 * varsa puan, yoksa mağaza sayısı. İki yüzeyin aynı ürün için farklı sinyal
 * göstermesi, kullanıcıya iki farklı gerçek anlatmak olurdu.
 */
type TrustKind = "rating" | "sellers";

interface Trust {
  kind: TrustKind;
  /** Sıralama için ham değer. */
  value: number;
  /** Hücrede görünen metin. */
  text: string;
}

function trustOf(product: RecommendedProduct): Trust | null {
  if (product.rating !== null) {
    /**
     * `toFixed(1)` — yerele göre virgüllü biçimlendirme DEĞİL. Kart da aynı
     * şeyi yapıyor; aynı ekranda aynı sayının iki farklı yazımı (4.6 / 4,6)
     * kullanıcıya iki farklı veri gibi görünür.
     */
    const shown = product.rating.toFixed(1);

    return {
      kind: "rating",
      // Ham puan DEĞİL, gösterilen puan — bkz. `varies` üstündeki not.
      value: Number(shown),
      text: `${shown} · ${formatCompactNumber(product.reviewCount)} yorum`,
    };
  }

  if (product.sellerCount) {
    return {
      kind: "sellers",
      value: product.sellerCount,
      text:
        product.sellerCount > 1
          ? `${product.sellerCount} mağaza`
          : "Tek mağaza",
    };
  }

  return null;
}

/** Değerlerin en az ikisi farklı mı? Aynıysa vurgulanacak bir "en iyi" yok. */
function varies(values: readonly unknown[]): boolean {
  return new Set(values).size > 1;
}

/**
 * ---------------------------------------------------------------------------
 * VURGU, GÖSTERİLEN DEĞERE GÖRE HESAPLANIR — ham değere göre değil
 * ---------------------------------------------------------------------------
 * F/P skoru 0-1 arası ondalıklı geliyor ve tabloda 100 üzerinden yuvarlanarak
 * yazılıyor. Ham değere göre karşılaştırıldığında şu görüldü (2026-07-30,
 * 4 mouse'luk gerçek liste): iki satır da "72" yazıyor ama yalnızca biri "en
 * yüksek" işaretini alıyor — çünkü arkada 0,7231 ile 0,7198 var.
 *
 * Kullanıcı arkadaki sayıyı görmüyor. Gördüğü şey iki eşit değer ve birinin
 * sebepsizce işaretlenmiş olması; yani doğru hesap, yanlış görünen bir sonuç
 * üretiyor. Karşılaştırma bu yüzden EKRANDAKİ değerle yapılıyor: eşit görünen
 * hücreler eşit sayılıyor ve ikisi de işaretleniyor.
 *
 * Alternatif, ondalık göstermekti (72,3 / 72,0). Reddedildi: skor küme içinde
 * normalize edilmiş GÖRECELİ bir değer (bkz. lib/recommendation/score.ts),
 * ondalık basamak ona olmayan bir hassasiyet atfeder. Kart da tam sayı
 * gösteriyor.
 * ---------------------------------------------------------------------------
 */

/** F/P skorunun kullanıcıya gösterilen hâli (0-100). */
function shownScore(product: RecommendedProduct): number {
  return Math.round(product.fpScore * 100);
}

/** Vurgulanan hücrenin sınıfları — renk tek başına yeterli değil, kalınlık da var. */
const BEST_CELL = "font-semibold text-brand";

/**
 * Tablonun altındaki fiyat tazeliği notu.
 *
 * Kart bu bilgiyi ürün başına gösteriyor (bkz. ProductCard); tabloda sütun
 * başına bir zaman damgası koymak fiyat sütununu ikiye böler ve karşılaştırmayı
 * zorlaştırır. Onun yerine tek satır, en ESKİ damgaya göre.
 *
 * Notun tabloda da olması şart: görünüm değiştiren kullanıcı bilgiyi
 * kaybetmemeli. Aynı fiyatın bir görünümde "6 saat önce alındı", diğerinde
 * damgasız görünmesi, iki görünümden birinin eksik olduğunu söyler.
 *
 * @returns Hiçbir üründe damga yoksa null — mock katalog yolunda böyle olur.
 */
function priceAgeNote(products: RecommendedProduct[]): string | null {
  const stamps = products
    .map((product) => product.fetchedAt)
    .filter((value): value is string => typeof value === "string");

  if (stamps.length === 0) return null;

  const labels = stamps
    .map(formatRelativeTime)
    .filter((label): label is string => label !== null);

  if (labels.length === 0) return null;

  /**
   * Hepsi aynı kovaya düşüyorsa (tipik durum: tek bir çekimden gelen havuz)
   * düz cümle kurulur.
   *
   * Düşmüyorsa EN ESKİ damga kullanılır ve cümle "en fazla" ile kurulur: en
   * eski damga, listedeki hiçbir fiyatın aşamadığı yaş demek. Ortalama ya da en
   * yeniyi kullanmak, bir kısmı daha bayat olan bir listeyi olduğundan taze
   * göstermek olurdu.
   */
  if (new Set(labels).size === 1) return `Fiyatlar ${labels[0]} alındı`;

  const oldest = stamps.reduce((earliest, stamp) =>
    new Date(stamp) < new Date(earliest) ? stamp : earliest,
  );

  const label = formatRelativeTime(oldest);
  return label ? `Fiyatlar en fazla ${label} alındı` : null;
}

export function ProductComparison({
  products,
  className,
}: ProductComparisonProps) {
  const prices = products.map((product) => product.price);
  const scores = products.map(shownScore);

  /**
   * "En iyi" YALNIZCA farklılık varsa işaretlenir. Bütün hücreleri birden
   * vurgulamak bilgi değil gürültü: altı ürünün altısında da "en ucuz" yazan
   * bir sütun hiçbir şey söylemiyor.
   */
  const cheapest = varies(prices) ? Math.min(...prices) : null;
  const bestScore = varies(scores) ? Math.max(...scores) : null;

  const trusts = products.map(trustOf);
  const presentTrusts = trusts.filter((entry): entry is Trust => entry !== null);

  /**
   * Güven sinyalleri KARŞILAŞTIRILABİLİR Mİ?
   *
   * Değilse (bir üründe puan, diğerinde mağaza sayısı) sütun gösterilir ama
   * hiçbir hücre vurgulanmaz: "4,6 puan" ile "12 mağaza" arasında bir "daha
   * iyi" tanımlamak, olmayan bir ölçüyü uydurmak olurdu. Karışık kaynaklı
   * listelerde (yedek yol) gerçekten olabilen bir durum.
   */
  const trustComparable =
    presentTrusts.length === products.length &&
    !varies(presentTrusts.map((entry) => entry.kind));

  const bestTrust =
    trustComparable && varies(presentTrusts.map((entry) => entry.value))
      ? Math.max(...presentTrusts.map((entry) => entry.value))
      : null;

  const showTrust = presentTrusts.length > 0;

  const brands = products.map((product) => product.brand?.trim() ?? "");
  const showBrand = brands.some((brand) => brand.length > 0) && varies(brands);

  const sources = products.map((product) => product.marketplace);
  const showSource = varies(sources);

  /**
   * YALNIZCA TARAYICIDA — `ProductCard` ile aynı gerekçe: göreli zaman
   * "şimdi"ye bağlı ve bu ağaç sunucuda da çizilebiliyor (paylaşılan sohbet).
   */
  const isMounted = useIsMounted();
  const ageNote = isMounted ? priceAgeNote(products) : null;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {/**
       * Yatay kaydırma KENDİ kabında. Tablo dar ekranda taşabiliyor ve bu
       * taşmayı sayfaya bırakmak, sohbetin tamamını yana kaydırılabilir hâle
       * getirirdi.
       */}
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[32rem] border-collapse text-left text-xs">
          <caption className="sr-only">
            Önerilen ürünlerin fiyat, fiyat/performans
            {showTrust ? " ve güven sinyali" : ""} karşılaştırması
          </caption>

          <thead>
            <tr className="border-b border-border bg-surface-muted text-[11px] uppercase tracking-wide text-muted">
              <th scope="col" className="px-3 py-2 font-medium">
                Ürün
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Fiyat
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                F/P
              </th>
              {showTrust ? (
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Güven
                </th>
              ) : null}
              {showBrand ? (
                <th scope="col" className="px-3 py-2 font-medium">
                  Marka
                </th>
              ) : null}
              {showSource ? (
                <th scope="col" className="px-3 py-2 font-medium">
                  Kaynak
                </th>
              ) : null}
            </tr>
          </thead>

          <tbody>
            {products.map((product, index) => {
              const trust = trusts[index];
              const score = shownScore(product);
              const isCheapest = cheapest !== null && product.price === cheapest;
              const isBestScore = bestScore !== null && score === bestScore;
              const isBestTrust =
                bestTrust !== null && trust?.value === bestTrust;

              return (
                <tr
                  key={product.id}
                  className="border-b border-border last:border-b-0"
                >
                  {/*
                    Ürün adı satırın BAŞLIĞI (`th scope="row"`): ekran okuyucu her
                    hücreyi okurken hangi ürünün değerini söylediğini de söylüyor.
                    Sütun başlığıyla birlikte "Logitech G305 — Fiyat — 439 ₺"
                    oluyor; olmasa yalnızca sayılar okunurdu.
                  */}
                  <th scope="row" className="px-3 py-2 font-normal">
                    <a
                      href={product.productUrl}
                      target="_blank"
                      // Bkz. ProductCard: açılan sekmenin bu sayfayı yönlendirmesini
                      // engeller (tabnabbing).
                      rel="noopener noreferrer"
                      className="group flex items-start gap-2 text-foreground transition-colors hover:text-brand"
                    >
                      {/*
                        Sıra numarası kartlardaki madalya renklerini TAŞIMIYOR:
                        tablonun işi veriyi kıyaslamak ve altı renkli rozet o işin
                        önüne geçer. Numaranın kendisi iki görünüm arasında geçiş
                        yapan kullanıcı için yeterli bağ.
                      */}
                      <span className="mt-px shrink-0 tabular-nums text-muted">
                        {product.rank}.
                      </span>

                      {/* `line-clamp-2`: uzun pazaryeri başlıkları satırı üç kata
                          çıkarmasın; tam adı `title` taşıyor. */}
                      <span className="line-clamp-2 min-w-[10rem] max-w-[18rem]" title={product.name}>
                        {product.name}
                      </span>

                      <ExternalLink
                        className="mt-px size-3 shrink-0 text-muted transition-colors group-hover:text-brand"
                        aria-hidden
                      />
                      <span className="sr-only">(yeni sekmede açılır)</span>
                    </a>
                  </th>

                  <td
                    className={cn(
                      "whitespace-nowrap px-3 py-2 text-right tabular-nums",
                      isCheapest && BEST_CELL,
                    )}
                  >
                    {formatPrice(product.price)}
                    {/*
                      Vurgu RENKTEN BAŞKA bir şeyle de anlatılıyor. Renk körlüğü
                      ve ekran okuyucu bir yana, tablo ekran görüntüsü olarak da
                      dolaşıyor; "en ucuz" bilgisinin tek taşıyıcısı bir ton
                      farkı olmamalı.
                    */}
                    {isCheapest ? (
                      <span className="ml-1 text-[10px] font-medium">
                        en ucuz
                      </span>
                    ) : null}
                  </td>

                  <td
                    className={cn(
                      "whitespace-nowrap px-3 py-2 text-right tabular-nums",
                      isBestScore && BEST_CELL,
                    )}
                  >
                    {score}
                    {isBestScore ? (
                      <span className="ml-1 text-[10px] font-medium">
                        en yüksek
                      </span>
                    ) : null}
                  </td>

                  {showTrust ? (
                    <td
                      className={cn(
                        "whitespace-nowrap px-3 py-2 text-right",
                        isBestTrust && BEST_CELL,
                      )}
                    >
                      {/* Sinyali olmayan ürün: boş hücre değil, açık bir çizgi. */}
                      {trust ? trust.text : <span className="text-muted">—</span>}
                    </td>
                  ) : null}

                  {showBrand ? (
                    <td className="px-3 py-2">
                      {product.brand ?? <span className="text-muted">—</span>}
                    </td>
                  ) : null}

                  {showSource ? (
                    <td className="whitespace-nowrap px-3 py-2 text-muted">
                      {marketplaceLabel(product.marketplace)}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/*
        Not kaydırma kabının DIŞINDA: içeride olsaydı tabloyla birlikte yana
        kayar ve dar ekranda görünmez olurdu — tam olarak en çok okunması
        gereken yerde.
      */}
      {ageNote ? (
        <p className="px-1 text-[10px] leading-tight text-muted">{ageNote}</p>
      ) : null}
    </div>
  );
}

import type { Marketplace } from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * Dışarıdan gelen adreslerin doğrulanması
 * ---------------------------------------------------------------------------
 * `productUrl` alanı KULLANICIYA TIKLATILAN bir bağlantıya dönüşüyor
 * (bkz. components/chat/ProductCard.tsx, `href={product.productUrl}`) ve değeri
 * bizim üretmediğimiz bir HTML'den geliyor. Arada hiçbir doğrulama yoktu.
 *
 * ---------------------------------------------------------------------------
 * NEDEN ÖNEMLİ — React `href`'i TEMİZLEMEZ
 * ---------------------------------------------------------------------------
 * Yaygın bir yanlış bilgi, React'in her şeyi kaçırdığı. Metin için doğru ama
 * `href` için değil: `javascript:` ile başlayan bir adres olduğu gibi çiziliyor
 * ve tıklandığında sayfanın kendi kaynağında çalışıyor.
 *
 * Ölçülen durum (2026-07-30, kod okunarak):
 *
 *   Akakçe      -> `${BASE}${path}` — önek sayesinde kazara güvenliydi
 *   Amazon      -> `${BASE}/dp/${asin}` — ASIN regex'ten geçiyor, güvenli
 *   Hepsiburada -> `href.startsWith("http") ? href : ...` — MUTLAK adresi
 *                  olduğu gibi kabul ediyordu; sayfadaki herhangi bir dış
 *                  bağlantı ürün linki olabilirdi
 *   MediaMarkt  -> `productUrl: url` — sayfanın ld+json'undan gelen değer
 *                  hiçbir kontrolden geçmeden `href`'e ulaşıyordu
 *
 * Sömürülmesi kaynak sitenin zehirlenmesini gerektiriyor, yani uzak bir
 * ihtimal. Ama bedeli yüksek (kullanıcı BİZE güvenerek tıklıyor) ve önlemi bir
 * fonksiyon; bu oran, "olası değil" diye bırakılacak bir oran değil.
 *
 * ---------------------------------------------------------------------------
 * HOST DA DOĞRULANIYOR, YALNIZCA ŞEMA DEĞİL
 * ---------------------------------------------------------------------------
 * Sadece `javascript:`i elemek yetmezdi: `https://kotu-site.example/...` de
 * geçerli bir https adresi. Ürün linkinin gideceği yer bellidir — o
 * pazaryerinin kendi alan adı. Beklenmeyen bir host, ürünün kendisini şüpheli
 * yapar; bağlantıyı gizleyip ürünü göstermek yerine ÜRÜN DÜŞÜRÜLÜYOR.
 * Tıklanamayan bir ürün kartı kullanıcıya zaten bir işe yaramıyor.
 * ---------------------------------------------------------------------------
 */

/**
 * Pazaryeri başına kabul edilen host'lar.
 *
 * Alt alan adları da geçerli (`www.` ve bölgesel önekler için); eşleşme
 * "aynı ya da nokta ile biten alt alan" kuralıyla yapılıyor. Düz `endsWith`
 * KULLANILMIYOR: `evilakakce.com` de `akakce.com` ile biterdi.
 */
const IZINLI_HOSTLAR: Record<Marketplace, string[]> = {
  AKAKCE: ["akakce.com"],
  HEPSIBURADA: ["hepsiburada.com"],
  MEDIAMARKT: ["mediamarkt.com.tr"],
  AMAZON_TR: ["amazon.com.tr"],
  TRENDYOL: ["trendyol.com"],
};

function hostUyuyorMu(host: string, izinli: string[]): boolean {
  const normal = host.toLowerCase();
  return izinli.some(
    (kok) => normal === kok || normal.endsWith(`.${kok}`),
  );
}

/**
 * Adres güvenli ve beklenen pazaryerine aitse onu döndürür; değilse `null`.
 *
 * @param url Scraper'ın ürettiği ham adres.
 * @param marketplace Ürünün geldiği kaynak — host bununla karşılaştırılıyor.
 */
export function safeProductUrl(
  url: string | null | undefined,
  marketplace: Marketplace,
): string | null {
  if (!url || typeof url !== "string") return null;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    /**
     * Göreli adres buraya HİÇ gelmemeli: scraper'ların hepsi kendi kökünü
     * ekliyor. Gelmesi, o scraper'da bir hata olduğu anlamına gelir ve
     * tahminle düzeltmek yerine düşürmek doğru.
     */
    return null;
  }

  // `javascript:`, `data:`, `vbscript:`, `file:` ve diğerleri.
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;

  if (!hostUyuyorMu(parsed.hostname, IZINLI_HOSTLAR[marketplace])) return null;

  /**
   * Kullanıcı adı/parola taşıyan adresler reddediliyor
   * (`https://akakce.com@kotu.example/`). Tarayıcıların bir kısmı bunu
   * gösterirken alan adı kısmını kırpıyor ve kullanıcı gittiği yeri yanlış
   * okuyor — kimlik avının klasik biçimi.
   */
  if (parsed.username || parsed.password) return null;

  return parsed.toString();
}

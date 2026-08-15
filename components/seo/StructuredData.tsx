import { CONTACT } from "@/lib/legal/policy";
import { siteUrl } from "@/lib/site";

/**
 * ---------------------------------------------------------------------------
 * Yapılandırılmış veri (JSON-LD)
 * ---------------------------------------------------------------------------
 * Arama motoruna sayfanın NE OLDUĞUNU makine okunur biçimde söyler. Meta
 * etiketler "şu başlık, şu açıklama" der; bu blok "bu bir web uygulaması,
 * Türkçe, ücretsiz, sahibi şu kişi" der.
 *
 * ---------------------------------------------------------------------------
 * İDDİA UYDURULMUYOR — özellikle `aggregateRating` YOK
 * ---------------------------------------------------------------------------
 * Yıldız puanı ve yorum sayısı arama sonucunda en görünür alan ve bu yüzden
 * uydurulması en cazip olan alan. Uygulamanın toplanmış bir kullanıcı puanı
 * YOK; olmayan bir sayıyı yazmak hem yanlış hem de Google'ın yapılandırılmış
 * veri politikasına göre yaptırım sebebi. Sayı gerçekten toplandığında eklenir.
 *
 * `SearchAction` da yazılmadı: o işaret, sitede `?q=` biçiminde bir arama
 * adresi olduğunu söylüyor. BioMatch'te arama bir adres değil bir sohbet turu;
 * işaret konsaydı arama motoru var olmayan bir adrese istek atardı.
 *
 * ---------------------------------------------------------------------------
 * RICH RESULTS TEST'TEKİ HATA BEKLENEN SONUÇTUR — "DÜZELTMEYİN"
 * ---------------------------------------------------------------------------
 * Google'ın `SoftwareApplication` zengin sonucu `aggregateRating` VEYA `review`
 * alanını ŞART koşuyor. İkisi de bizde gerçek olmadığı için o zengin sonuç
 * bilerek alınmıyor ve test aracı bunu eksik alan olarak raporluyor.
 *
 * Bu hata giderilecek bir arıza DEĞİL. Giderilmesinin tek yolu uydurma bir puan
 * yazmak olurdu; o da Google'ın yapılandırılmış veri politikasına göre doğrudan
 * yaptırım sebebi. Sayı gerçekten toplandığında alan eklenir, o güne kadar
 * hata olduğu yerde kalır.
 *
 * ---------------------------------------------------------------------------
 * FAQPage / HowTo / speakable NEDEN YOK
 * ---------------------------------------------------------------------------
 * Ana sayfada görünür bir SSS bölümü var (bkz. app/page.tsx) ama işaretlemesi
 * YOK ve bu bilinçli: Google FAQ zengin sonuçlarını yetkili sağlık/kamu
 * siteleriyle sınırladı, `HowTo`yu ise tamamen kaldırdı. Ölçülmüş çalışmalar
 * bu işaretlemelerin yanıt motorlarında alıntı getirmediğini gösteriyor.
 *
 * Kazanç GÖRÜNÜR METİNDE. Karşılığı olmayan bir işaretleme eklemek yalnızca
 * bakım borcu olurdu: SSS metni değiştiğinde iki yerin eşitlenmesi gerekirdi.
 *
 * ---------------------------------------------------------------------------
 * `price: "0"` — DOĞRU ama eksiksiz değil
 * ---------------------------------------------------------------------------
 * Uygulama ücretsiz; para alınmıyor. Kullanım hakkının sınırlı olması
 * (misafirde tek arama, üyede günde üç) bir ücret değil bir kota, o yüzden
 * fiyat alanı sıfır kalıyor. Sınırlar politika metninde açıkça yazılı
 * (bkz. lib/legal/policy.ts).
 * ---------------------------------------------------------------------------
 */

const YAZAR = "Bilal Gürkan Şanlı";

export function StructuredData() {
  const base = siteUrl();

  /**
   * İki nesne TEK bir `@graph` içinde. Ayrı iki `<script>` de çalışırdı ama
   * `@id` ile birbirlerine bağlanamazlardı; grafik biçimi "bu uygulama şu
   * sitenin parçası" ilişkisini kurabiliyor.
   */
  const veri = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${base}/#website`,
        url: `${base}/`,
        name: "BioMatch",
        description:
          "Sohbet ederek ihtiyacını anlatan, fiyat/performans oranını " +
          "hesaplayan ve Türkiye'deki mağazaların fiyatlarını karşılaştıran " +
          "yapay zeka alışveriş asistanı.",
        inLanguage: "tr-TR",
        publisher: { "@id": `${base}/#kisi` },
      },
      {
        "@type": "Person",
        "@id": `${base}/#kisi`,
        name: YAZAR,
        url: "https://projects.bilalgurkansanli.com",
        /**
         * VARLIK ÇÖZÜMLEME — şemanın kanıtla desteklenen tek işlevi.
         *
         * `sameAs`, "bu Person düğümü şuradaki profillerle AYNI kişi" demek.
         * Bir yanıt motoru "BioMatch'i kim yaptı" sorusunu ancak bu bağla
         * çözebiliyor; bağ yokken elinde yalnızca bir isim dizisi oluyor ve
         * aynı adı taşıyan başkalarından ayıramıyor.
         *
         * Alıntı sayısını artırmıyor — o beklentiyle eklenmedi. Yaptığı şey
         * kimliği belirsizlikten çıkarmak.
         *
         * ADRESLER SAHİBİNDEN ALINDI VE DOĞRULANDI, uydurulmadı: GitHub profili
         * API'den kontrol edildi (`login: bilalgurkansanli`, `name: Bilal Gürkan
         * Şanlı` — yukarıdaki `YAZAR` ile birebir aynı). LinkedIn otomatik
         * isteklere HTTP 999 döndürüyor; bu onun bot korumasının standart
         * davranışı, kırık adres değil.
         *
         * Yeni bir profil ancak SAHİBİ verirse eklenir. Var olduğu tahmin
         * edilen bir adres yazmak, şemanın tek işini — kimliği kesinleştirmeyi —
         * bozardı.
         */
        sameAs: [
          "https://github.com/bilalgurkansanli",
          "https://www.linkedin.com/in/bilalgurkansanli",
        ],
        /**
         * İletişim noktası. E-posta zaten `/gizlilik` sayfasında görünür HTML
         * olarak duruyor (KVKK md. 11 başvuru adresi), yani burada tekrarlamak
         * yeni bir maruziyet yaratmıyor — yalnızca makine okunur hâle getiriyor.
         */
        contactPoint: {
          "@type": "ContactPoint",
          email: CONTACT,
          contactType: "customer support",
          availableLanguage: "Turkish",
        },
      },
      {
        "@type": "WebApplication",
        "@id": `${base}/#uygulama`,
        name: "BioMatch",
        url: `${base}/`,
        /**
         * `ShoppingApplication`: schema.org'un tanıdığı kategori adı. Serbest
         * metin ("alışveriş asistanı") yazmak, alanı doldurup hiçbir şey
         * anlatmamak olurdu.
         */
        applicationCategory: "ShoppingApplication",
        operatingSystem: "Web",
        browserRequirements: "JavaScript gerekir",
        inLanguage: "tr-TR",
        /**
         * Açıklama, `app/layout.tsx` içindeki cümlenin AYNISI. İki ayrı metin
         * yazılsaydı yapılandırılmış veri ile meta açıklaması farklı şeyler
         * söyler ve hangisinin doğru olduğu belirsiz kalırdı.
         */
        description:
          "Sohbet ederek ihtiyacını anlatan, fiyat/performans oranını " +
          "hesaplayan ve Türkiye'deki mağazaların fiyatlarını karşılaştırıp " +
          "en uygun ürünleri öneren yapay zeka asistanı.",
        /**
         * Kapsam AÇIKÇA Türkiye. Fiyatlar TL, ürünler Türkiye'deki
         * mağazalardan; bir yanıt motoru ürünü başka bir ülkedeki kullanıcıya
         * önerirse ikisi de kaybeder.
         */
        countriesSupported: "TR",
        isPartOf: { "@id": `${base}/#website` },
        author: { "@id": `${base}/#kisi` },
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "TRY",
          availability: "https://schema.org/InStock",
        },
        /**
         * Liste ürünün GERÇEKTEN yaptıklarını sayıyor, anahtar kelime
         * doldurmuyor. Her madde kodda bir karşılığa dayanıyor: netleştirici
         * sorular (lib/chat/plan.ts), marka eleme ve yeniden listeleme
         * (lib/chat/conversation.ts — `applyRefinement`), fiyat tazelik damgası
         * (lib/products/cache.ts — `fetchedAt`).
         */
        featureList: [
          "Sohbetle ihtiyaç belirleme",
          "Kategoriye özel netleştirici sorular",
          "Fiyat/performans skoruna göre sıralama",
          "Mağaza fiyatlarını karşılaştırma",
          "Ürün karşılaştırma tablosu",
          "Marka eleme ve yeniden listeleme",
          "Fiyatın alındığı zamanın gösterilmesi",
        ],
      },
    ],
  };

  /**
   * `dangerouslySetInnerHTML` burada güvenli: içerik dışarıdan gelmiyor,
   * yukarıdaki sabit nesneden üretiliyor. Yine de `<` kaçırılıyor — JSON
   * içinde beliren bir `</script>` dizisi etiketi erkenden kapatabilir ve
   * kalan metin sayfaya HTML olarak düşerdi. Bu veride öyle bir dize yok ama
   * korumanın maliyeti de yok.
   */
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(veri).replace(/</g, "\\u003c"),
      }}
    />
  );
}

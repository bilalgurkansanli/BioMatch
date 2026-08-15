import { CHAT_RETENTION_DAYS } from "@/lib/chat/retention";
import { TIER_LIMITS } from "@/lib/chat/tier";
import {
  MAX_RECOMMENDATIONS,
  MIN_RECOMMENDATIONS,
} from "@/lib/recommendation/score";

/**
 * ---------------------------------------------------------------------------
 * Sık sorulan sorular — TEK KAYNAK
 * ---------------------------------------------------------------------------
 * Hem `/sss` sayfası hem de o sayfanın `FAQPage` yapılandırılmış verisi buradan
 * okuyor. İkiye kopyalanmaları Google'ın açıkça yaptırım uyguladığı bir durum
 * olurdu: yapılandırılmış veride yazan cevabın sayfada GÖRÜNÜR olması şart.
 * Tek kaynak, ikisinin ayrışmasını imkânsız kılıyor.
 *
 * ---------------------------------------------------------------------------
 * SAYILAR KODDAN GELİYOR
 * ---------------------------------------------------------------------------
 * Kota, saklama süresi ve öneri aralığı elle yazılmadı. Elle yazılsaydı biri
 * limiti değiştirdiğinde SSS sessizce yalan söylemeye başlardı — ve bu metin
 * yalnızca ziyaretçiye değil, yanıt motorlarına da veriliyor. Yanlış bir sayı
 * bir kez alıntılandığında geri alınamıyor.
 *
 * ---------------------------------------------------------------------------
 * CEVAPLAR NEDEN BU KADAR DÜZ
 * ---------------------------------------------------------------------------
 * Her cevap TEK BAŞINA anlaşılacak biçimde yazıldı ve ilk cümlesi sorunun
 * doğrudan karşılığı. Sebep, bu metnin asıl okuyucusunun kim olduğu: bir yanıt
 * motoru sayfayı baştan sona okumuyor, sorusuna en iyi uyan paragrafı alıp
 * alıntılıyor. "Yukarıda anlatıldığı gibi" diye başlayan bir cevap, bağlamından
 * koparıldığında hiçbir şey anlatmaz.
 *
 * Aynı sebeple ürünün ADI cevapların içinde geçiyor. Alıntılanan paragraf
 * genellikle tek başına gösteriliyor; "biz" diyen bir cümle, kimin dediğini
 * söylemeyen bir cümledir.
 *
 * ---------------------------------------------------------------------------
 * SINIRLAR DA YAZILI
 * ---------------------------------------------------------------------------
 * "Ürün satmıyoruz", "fiyatlar bağlayıcı değil", "yapay zeka hata yapabilir",
 * "yalnızca Türkiye" — bunlar pazarlama metninden çıkarılacak cümleler değil.
 * Bir yanıt motoru ürünü önerirken sınırlarını da aktarıyor; sınırı biz
 * söylemezsek ya uydurur ya da hiç önermez.
 * ---------------------------------------------------------------------------
 */

export interface FaqEntry {
  soru: string;
  /** Her paragraf ayrı bir dize; ilk paragraf sorunun doğrudan cevabı. */
  cevap: string[];
}

const MISAFIR = TIER_LIMITS.guest;
const UYE = TIER_LIMITS.member;

export const FAQ: FaqEntry[] = [
  {
    soru: "BioMatch nedir?",
    cevap: [
      "BioMatch, Türkiye'deki alışveriş siteleri için yapay zeka destekli bir " +
        "fiyat/performans karşılaştırma asistanıdır. Bir arama kutusu değil, " +
        "sohbet eden bir asistandır: ne aradığınızı yazarsınız, size ihtiyacınızı " +
        "netleştiren sorular sorar ve fiyat/performans oranı en yüksek ürünleri " +
        "sıralar.",
      "Sıradan bir fiyat karşılaştırma sitesinden farkı, aramayı anahtar " +
        "kelimeyle değil konuşarak yapmasıdır. \"1500 TL altı oyuncu mouse\" " +
        "yazdığınızda bütçeyi, kullanım amacını ve tercihlerinizi anlar; " +
        "eksik kalan bilgileri sorar.",
    ],
  },
  {
    soru: "BioMatch ücretsiz mi?",
    cevap: [
      "Evet, BioMatch ücretsizdir ve ödeme alınmaz. Kullanım, maliyeti " +
        "sınırlamak için kotayla düzenlenir.",
      `Kayıt olmadan toplam ${MISAFIR.searches} ürün araması yapabilirsiniz; ` +
        `bu hak yenilenmez. Google ile giriş yaparsanız günde ${UYE.searches} ` +
        `ürün araması hakkınız olur ve her gün yenilenir.`,
      "Aramanın içindeki soru-cevap adımları ve \"başkalarını göster\" gibi " +
        "istekler ek hak harcamaz — hak, yeni bir ürün araması başlattığınızda " +
        "harcanır.",
    ],
  },
  {
    soru: "BioMatch nasıl çalışır?",
    cevap: [
      "BioMatch üç adımda çalışır: ne aradığınızı anlatırsınız, asistan " +
        "kategoriye özel sorular sorarak ihtiyacınızı netleştirir, sonra " +
        "mağaza fiyatlarını karşılaştırıp fiyat/performans sırasına göre " +
        "ürünleri listeler.",
      `Öneri sayısı sabit değildir: elde kaç gerçekten iyi ürün olduğuna göre ` +
        `${MIN_RECOMMENDATIONS} ile ${MAX_RECOMMENDATIONS} arasında değişir. ` +
        `Belirli bir sayı isterseniz (\"3 tane yeter\") o kadarını gösterir.`,
    ],
  },
  {
    soru: "Fiyat/performans skoru nasıl hesaplanıyor?",
    cevap: [
      "BioMatch her ürün için fiyatı, ürünün özelliklerini ve satıcı " +
        "yaygınlığını birlikte değerlendiren bir fiyat/performans skoru " +
        "hesaplar. Skor, en ucuz ürünü değil, ödediğiniz paranın karşılığını " +
        "en iyi veren ürünü öne çıkarır.",
      "Belirttiğiniz önceliğe göre ağırlık değişir: bütçe önceliğinde fiyat, " +
        "performans önceliğinde ürün nitelikleri daha belirleyici olur.",
    ],
  },
  {
    soru: "Fiyatlar nereden geliyor, ne kadar günceldir?",
    cevap: [
      "Fiyatlar Türkiye'deki fiyat karşılaştırma ve pazaryeri kaynaklarından " +
        "canlı olarak çekilir. Birincil kaynak Akakçe'dir; erişilemediğinde " +
        "Hepsiburada ve Amazon TR yedek olarak devreye girer.",
      "Her ürün kartında fiyatın ne zaman alındığı yazar. Sonuçlar en fazla " +
        "6 saat önbellekte tutulur.",
      "Bağlayıcı olan tek fiyat, satıcının sayfasında satın alma anında " +
        "gördüğünüz fiyattır. BioMatch aradaki farktan sorumlu tutulamaz.",
    ],
  },
  {
    soru: "BioMatch ürün satıyor mu?",
    cevap: [
      "Hayır. BioMatch ürün satmaz, stok tutmaz ve ödeme almaz. Farklı " +
        "satıcıların fiyatlarını karşılaştırır ve sizi satıcının kendi " +
        "sayfasına yönlendirir.",
      "Satın alma işlemi tamamen satıcı ile aranızdadır: ödeme, teslimat, " +
        "iade ve garanti onun sorumluluğundadır.",
    ],
  },
  {
    soru: "Kayıt olmadan kullanabilir miyim?",
    cevap: [
      `Evet. Kayıt olmadan toplam ${MISAFIR.searches} ürün araması ` +
        `yapabilirsiniz ve bu hak yenilenmez.`,
      `Google ile giriş yaparsanız günde ${UYE.searches} arama hakkınız olur, ` +
        `sohbetleriniz hesabınıza kaydedilir ve hangi cihazdan girerseniz girin ` +
        `aynı listeyi görürsünüz.`,
    ],
  },
  {
    soru: "Sohbetlerim saklanıyor mu?",
    cevap: [
      `Giriş yaptıysanız sohbetleriniz hesabınıza kaydedilir ve ` +
        `${CHAT_RETENTION_DAYS} gün sonra otomatik olarak silinir. Kayıt ` +
        `olmadan kullanırsanız sohbet geçmişi tutulmaz.`,
      "Kullanım hakkını sayabilmek için bir kimlik özeti tutulur; IP adresinin " +
        "kendisi hiçbir yerde saklanmaz. Ayrıntılar gizlilik politikasında " +
        "yazılıdır.",
    ],
  },
  {
    soru: "BioMatch hangi ürün kategorilerinde çalışır?",
    cevap: [
      "BioMatch belirli bir kategori listesiyle sınırlı değildir; kategori " +
        "planını aradığınız ürüne göre üretir. Elektronik (kulaklık, mouse, " +
        "klavye, laptop, telefon), küçük ev aletleri ve günlük tüketim " +
        "ürünlerinde çalışır.",
      "Yasa dışı veya zararlı ürün talepleri (silah, reçeteli ilaç, sahte " +
        "ürün, çalıntı mal gibi) kabul edilmez.",
    ],
  },
  {
    soru: "BioMatch'in Akakçe, Cimri gibi sitelerden farkı ne?",
    cevap: [
      "Akakçe ve Cimri gibi siteler bir ürünün fiyatlarını listeler; " +
        "hangi ürünü alacağınızı siz bilirsiniz. BioMatch ise önce hangi " +
        "ürünün size uygun olduğunu bulur: sohbet ederek ihtiyacınızı " +
        "netleştirir, sonra fiyat/performans sırasına göre ürünleri sıralar.",
      "Yani karşılaştırma yapılan şey yalnızca fiyat değil, fiyat ile ürünün " +
        "size uygunluğu birlikte. BioMatch bu veriyi Akakçe gibi kaynaklardan " +
        "alır; onların yerine geçmez, üzerine bir karar katmanı ekler.",
    ],
  },
  {
    soru: "Önerileri ne kadar güvenebilirim?",
    cevap: [
      "Sıralama ve gerekçeler otomatik üretilir; hata yapabilir, eksik ya da " +
        "yanıltıcı olabilir. Öneriler tavsiye niteliğindedir, uzman görüşü ya " +
        "da garanti değildir.",
      "Kararı siz verirsiniz. Önemli bir alım öncesinde ürünün kendi " +
        "sayfasındaki bilgileri kontrol etmenizi öneririz.",
    ],
  },
  {
    soru: "BioMatch Türkiye dışında kullanılabilir mi?",
    cevap: [
      "BioMatch yalnızca Türkiye pazarına hizmet eder. Fiyatlar Türk " +
        "Lirası cinsindendir ve ürünler Türkiye'deki mağazalardan gelir.",
      "Arayüz ve asistan yalnızca Türkçedir.",
    ],
  },
  {
    soru: "BioMatch'i kendi siteme ekleyebilir miyim?",
    cevap: [
      "Evet. BioMatch tek satırlık bir betikle başka bir siteye gömülebilir; " +
        "sohbet, sayfanın köşesinde açılan bir panelde çalışır.",
      "Gömülü sürümde giriş yoktur ve kullanıcı misafir katmanının " +
        "sınırlarına tabidir.",
    ],
  },
];

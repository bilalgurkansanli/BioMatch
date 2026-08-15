import { CHAT_RETENTION_DAYS } from "@/lib/chat/retention";
import { TIER_LIMITS } from "@/lib/chat/tier";

/**
 * ---------------------------------------------------------------------------
 * Gizlilik Politikası ve Kullanım Şartları — METİN
 * ---------------------------------------------------------------------------
 * AYRI SAYFA YOK. Metinler giriş ekranının içinde, tıklanınca açılan bir
 * pencerede okunuyor. Kullanıcının onayı bu ekranda alınıyor ve okuduğu şeyin
 * onayladığı şey olması için metnin de orada olması gerekiyor — başka bir
 * sekmede açılan bir sayfa, pratikte hiç okunmayan bir bağlantıdır.
 *
 * ---------------------------------------------------------------------------
 * SAYILAR KODDAN GELİYOR
 * ---------------------------------------------------------------------------
 * Saklama süresi ve kota, metne elle yazılmıyor; `CHAT_RETENTION_DAYS` ve
 * `TIER_LIMITS` üzerinden okunuyor. Elle yazılsaydı biri kotayı değiştirdiğinde
 * politika sessizce yanlışa dönerdi — ve yanlış olduğu ancak biri okuyup
 * karşılaştırdığında anlaşılırdı. Bir politikanın en kötü hâli, doğru olduğu
 * sanılan yanlış hâlidir.
 *
 * ---------------------------------------------------------------------------
 * ŞİRKET ADI GEÇMİYOR — KATEGORİ GEÇİYOR
 * ---------------------------------------------------------------------------
 * Kullanılan servislerin ticari adları bilerek yazılmadı (kullanıcının kararı).
 * Yerine ne İŞ yaptıkları yazılıyor: "yapay zekâ sağlayıcısı", "aracı servis",
 * "bulut altyapısı".
 *
 * Bu ayrım önemli, çünkü ATLANMAYAN şey isim değil ESAS: kullanıcının yazdığı
 * metnin siteden ÇIKTIĞI bilgisi. Kimse sohbet kutusuna yazdığı şeyin üçüncü
 * bir tarafa gittiğini varsaymıyor; ismi yazmamak bir tercih, bunu hiç
 * söylememek ise yanıltmak olurdu.
 *
 * ---------------------------------------------------------------------------
 * TODO — BU METİN HUKUKÇU GÖZÜNDEN GEÇMEDİ
 * ---------------------------------------------------------------------------
 * İçeriği kodda gerçekten ne olduğuna bakılarak yazıldı, yani teknik olarak
 * doğru. Ama KVKK aydınlatma metninin biçimsel gerekleri (veri sorumlusu
 * kimliği, başvuru usulü, gerekiyorsa VERBİS kaydı) bir hukukçu tarafından
 * doğrulanmalı.
 *
 * BAŞVURU ADRESİ ARTIK VAR (`CONTACT`, 2026-07-30): KVKK md. 11 veri sahibine
 * erişme/silme hakkı veriyor ve o hakkın kullanılacağı adres yazılmamıştı.
 * Geriye kalan eksik biçimsel: veri sorumlusunun kimliği (gerçek kişi mi tüzel
 * kişi mi), başvuru usulünün resmî tarifi ve gerekiyorsa VERBİS kaydı.
 *
 * `POLICY_VERSION` bu ekleme için ARTIRILMADI ve bu bilinçli: sürüm, metnin
 * ESASI değiştiğinde artırılıyor (bkz. lib/auth/gate.ts — artırmak, onayı
 * vermiş herkesten onayı yeniden ister). Kullanıcıya bir hak vermek onun
 * aleyhine bir değişiklik değil; daha önce onay verenleri, lehlerine eklenen
 * bir satır yüzünden yeniden kapıya göndermenin karşılığı yok.
 * ---------------------------------------------------------------------------
 */

/**
 * Metin sürümü.
 *
 * Onay bu sürümle birlikte saklanıyor (bkz. lib/auth/gate.ts). Metin esaslı
 * biçimde değiştiğinde bu değer artırılır ve onay yeniden istenir; artırılmazsa
 * kullanıcı okumadığı bir metni onaylamış sayılırdı.
 */
export const POLICY_VERSION = "1";

/**
 * Metnin son ESASLI değişiklik tarihi (ISO, `YYYY-AA-GG`).
 *
 * Sürümden ayrı tutuluyor çünkü iki farklı soruya cevap veriyorlar: sürüm
 * "hangi metni onayladın", tarih "bu metin ne zaman yazıldı". Kullanıcı
 * ikincisini soruyor, arama motoru da öyle.
 *
 * ELLE GÜNCELLENİR ve bu bilinçli. `new Date()` yazmak her derlemede yeni bir
 * tarih üretirdi — içerik hiç değişmediği hâlde "az önce güncellendi" demek,
 * arama motoruna söylenebilecek en işe yaramaz şeydir ve tazelik sinyalini
 * değersizleştirir. Değer, git geçmişindeki gerçek tarihten alındı
 * (`git log -1 -- lib/legal/policy.ts`).
 *
 * Metin esaslı biçimde değişirse: bu tarihi güncelle, `POLICY_VERSION`u
 * artır ve `app/sitemap.ts` içindeki `lastModified` otomatik takip eder.
 */
export const POLICY_UPDATED = "2026-07-30";

/**
 * Başvuru adresi. BOŞ olduğu sürece "Haklarınız" bölümünde adres gösterilmez.
 *
 * Boş bırakmak eksik; uydurmak yanlış. İkisi arasında eksik olan seçilmişti;
 * adres belirlendi (2026-07-30) ve "Haklarınız" bölümü artık onu gösteriyor.
 *
 * KODA GÖMÜLÜ, ortam değişkeninde değil: bu bir sır değil, politikanın
 * METNİNİN parçası. Ortama taşınsaydı, değişkeni tanımlamayı unutan bir dağıtım
 * KVKK md. 11 başvuru adresi olmayan bir politika yayınlar ve bunu kimse fark
 * etmezdi — metnin eksildiğini gösteren tek şey, olmayan bir satır olurdu.
 */
export const CONTACT = "bilalsanli129@gmail.com";

export interface PolicySection {
  title: string;
  /** Her madde bir paragraf. */
  body: string[];
}

export interface PolicyDocument {
  id: "privacy" | "terms";
  /** Pencerede ve onay satırında görünen ad. */
  title: string;
  sections: PolicySection[];
}

const GUEST_SEARCHES = TIER_LIMITS.guest.searches;
const MEMBER_SEARCHES = TIER_LIMITS.member.searches;

export const PRIVACY_POLICY: PolicyDocument = {
  id: "privacy",
  title: "Gizlilik Politikası",
  sections: [
    {
      title: "Hangi verileri işliyoruz",
      body: [
        "Google ile giriş yaparsan hesabından adın, e-posta adresin ve varsa profil fotoğrafın alınır. Şifreni görmeyiz; girişi Google tarafı yapar.",
        "Sohbette yazdığın mesajlar ve sana gösterilen ürün önerileri kaydedilir.",
        "Kullanım hakkını sayabilmek için bir kimlik özeti tutulur. Misafir kullanımda bu özet IP adresinden üretilir; IP adresinin kendisi hiçbir yerde saklanmaz — bize gereken bilgi \"bu aynı ziyaretçi mi\" sorusunun cevabı, adresin kendisi değil.",
        "İsteğe bağlı analitik yalnızca çerez bandında kabul edersen çalışır. Reddedersen ilgili betik sayfaya hiç yüklenmez. Sohbet metinleri analitik kayıtlarında maskelenir.",
      ],
    },
    {
      title: "Neden işliyoruz",
      body: [
        "Sana ürün önerisi üretmek, sorularını yanıtlamak, sohbet geçmişini göstermek ve ücretsiz kullanım hakkını adil biçimde uygulamak için.",
        "Verilerini satmıyoruz ve reklam amacıyla üçüncü taraflarla paylaşmıyoruz.",
      ],
    },
    {
      title: "Verinin gittiği yerler",
      body: [
        "Yanıtı üretebilmek için yazdığın mesaj bir yapay zekâ sağlayıcısına iletilir. Yani sohbet kutusuna yazdığın metin bu siteden çıkar. Kişisel bilgilerini (kimlik, kart, adres, şifre) sohbete yazmamanı öneririz — istenmiyor ve gerekmiyor.",
        "Güncel ürün ve fiyat verisi için aracı bir servis kullanılır. Ona yalnızca arama terimi gider; kimliğin ya da sohbetinin geri kalanı gitmez.",
        "Veriler bulut altyapı ve veritabanı sağlayıcılarında barındırılır. Bu sağlayıcıların sunucuları yurt dışında bulunabilir; yani verinin yurt dışına aktarımı söz konusu olabilir.",
        "Bu servisler veriyi yalnızca bu hizmeti verebilmek için işler.",
      ],
    },
    {
      title: "Ne kadar süre saklanıyor",
      body: [
        `Sohbetler ${CHAT_RETENTION_DAYS} gün sonra otomatik olarak silinir.`,
        `"Geçici sohbet" seçeneği, sohbetin geçmiş listende GÖRÜNMEMESİ demektir — silinmesi demek değildir. Geçici sohbetler de sunucuda aynı ${CHAT_RETENTION_DAYS} günlük süre boyunca durur.`,
        "Misafir kullanım sayacı süresiz tutulur. Sebebi açık: misafirin arama hakkı yenilenmiyor ve sayaç silinse hak sessizce tazelenirdi. Bu kayıtta yalnızca kimlik özeti ve bir sayı vardır.",
        "Bize gönderdiğin geri bildirim mesajları otomatik silinmez; üzerine iş yapmak için saklanır.",
      ],
    },
    {
      title: "Sohbet paylaşımı",
      body: [
        "Bir sohbeti paylaşmayı seçersen o sohbet için bağlantı üretilir ve bağlantıyı bilen herkes sohbeti okuyabilir. Paylaşımı kaldırdığında bağlantı çalışmaz hâle gelir.",
        "Paylaşılan sohbete kimse yazamaz ve paylaşım arama motorlarına kapalıdır.",
      ],
    },
    {
      title: "Haklarınız",
      body: [
        "Hakkındaki verilere erişmeyi, düzeltilmesini ya da silinmesini isteyebilirsin. Hesabından çıkmak verini silmez; silinmesini istiyorsan bize başvurman gerekir.",
        ...(CONTACT ? [`Başvuru için: ${CONTACT}`] : []),
      ],
    },
    {
      title: "Değişiklikler",
      body: [
        "Bu metin değişirse onayın yeniden istenir. Eski bir onayla yeni bir metnin kabul edilmiş sayılması doğru olmazdı.",
      ],
    },
  ],
};

export const TERMS_OF_USE: PolicyDocument = {
  id: "terms",
  title: "Kullanım Şartları",
  sections: [
    {
      title: "Bu hizmet ne yapar",
      body: [
        "BioMatch ürün satmaz. Farklı satıcıların fiyatlarını karşılaştırır, fiyat/performans sırasına göre öneri sunar ve seni satıcının sayfasına yönlendirir.",
        "Satın alma işlemi tamamen satıcı ile arandadır: ödeme, teslimat, iade ve garanti onun sorumluluğundadır.",
      ],
    },
    {
      title: "Fiyatlar bağlayıcı değildir",
      body: [
        "Fiyatlar kaynaklardan belirli aralıklarla toplanır ve kısa bir süre önbellekte tutulabilir. Bu yüzden her ürün kartında fiyatın ne zaman alındığı yazar.",
        "Bağlayıcı olan tek fiyat, satıcının sayfasında satın alma anında gördüğün fiyattır. Aradaki farktan sorumlu tutulamayız.",
        "Stok durumu da aynı şekilde değişebilir.",
      ],
    },
    {
      title: "Öneriler yapay zekâ üretimidir",
      body: [
        "Sıralama ve gerekçeler otomatik üretilir; hata yapabilir, eksik ya da yanıltıcı olabilir. Öneriler tavsiye niteliğindedir, uzman görüşü ya da garanti değildir.",
        "Kararı sen veriyorsun. Önemli bir alım öncesinde ürünün kendi sayfasındaki bilgileri kontrol etmeni öneririz.",
      ],
    },
    {
      title: "Kullanım hakları",
      body: [
        `Misafir kullanımda toplam ${GUEST_SEARCHES} ürün araması yapılabilir ve bu hak yenilenmez. Google ile giriş yaparsan günde ${MEMBER_SEARCHES} arama hakkın olur.`,
        "Sınırlar hizmetin maliyetini karşılamak için var. Aramanın soru-cevap adımları ve \"başkalarını göster\" gibi istekler ek hak harcamaz.",
      ],
    },
    {
      title: "Yapılmaması gerekenler",
      body: [
        "Hizmeti otomatik araçlarla ölçeklenmiş biçimde sorgulamak, kullanım sınırlarını aşmaya çalışmak ya da başkalarının hizmete erişimini engellemek.",
        "Hizmeti hukuka aykırı bir amaç için kullanmak.",
      ],
    },
    {
      title: "Sorumluluk",
      body: [
        "Hizmet \"olduğu gibi\" sunulur. Kesintisiz ya da hatasız çalışacağına dair bir taahhüt verilmez.",
        "Önerilere dayanarak yaptığın alımlardan doğan zararlardan sorumlu tutulamayız.",
      ],
    },
  ],
};

export const POLICY_DOCUMENTS = [PRIVACY_POLICY, TERMS_OF_USE] as const;

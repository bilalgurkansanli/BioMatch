# BioMatch — Yapay Zeka Destekli E-Ticaret Asistanı

> **Bu proje durduruldu (Aralık 2026).** Canlı servis kapatıldı; depo yalnızca
> açık kaynak olarak, olduğu gibi duruyor. Bakım, güncelleme ve destek
> yapılmıyor; depo arşivlendiği için issue ve pull request açılamıyor.
>
> Kod [MIT lisansıyla](LICENSE) serbestçe kullanılabilir, çatallayıp
> (fork) dilediğiniz gibi geliştirebilirsiniz. Hiçbir anahtar olmadan da
> çalışır — bkz. [Hızlı Başlangıç](#hızlı-başlangıç).

*English: BioMatch is a Turkish, chat-based shopping assistant (Next.js 16,
Supabase, Claude/Gemini) that asks a few questions, scores products by
price/performance and compares store prices. The project is discontinued and
archived; the code is available under the MIT License and runs without any API
keys using a built-in mock catalog. Documentation is in Turkish.*

Sohbet tabanlı, interaktif bir fiyat/performans karşılaştırma platformu.
Kullanıcı ne almak istediğini yazar; asistan doğru soruları sorarak ihtiyacı
netleştirir, F/P skoruna göre sıralama yapar ve Türkiye'deki mağazaların
fiyatlarını karşılaştırıp en uygun ürünleri önerir.

Öneri sayısı **sabit değildir**: kullanıcı açıkça bir sayı istemediyse elde kaç
gerçekten iyi ürün olduğuna göre 3–6 arasında değişir (bkz.
`MIN_RECOMMENDATIONS` / `MAX_RECOMMENDATIONS` — [lib/recommendation/score.ts](lib/recommendation/score.ts)).

## Teknoloji Yığını

| Katman      | Teknoloji                                                   |
| ----------- | ----------------------------------------------------------- |
| Framework   | Next.js 16 (App Router), React 19, TypeScript 5             |
| Stil        | Tailwind CSS v4 (CSS-first konfigürasyon)                   |
| Veritabanı  | Supabase (Postgres) + Prisma ORM                            |
| Kimlik      | Supabase Auth (Google ile giriş)                            |
| Yapay Zeka  | Claude (`claude-haiku-4-5`) — yedekte Google Gemini          |
| Veri kaynağı| Akakçe (Firecrawl ile) — yedekte pazaryeri scraper'ları     |
| Ölçüm       | Microsoft Clarity (yalnızca kullanıcı onay verirse)         |
| İkonlar     | lucide-react                                                |
| Doğrulama   | zod                                                         |

## Hızlı Başlangıç

Gereken: Node.js 20+ ve npm.

```bash
git clone https://github.com/bilalgurkansanli/BioMatch.git
cd BioMatch
npm install
npm run db:generate   # Prisma istemcisini üretir; veritabanı gerekmez
npm run dev
```

Uygulama <http://localhost:3000> adresinde açılır.

### Anahtarsız deneme

**Hiçbir anahtar zorunlu değil.** `.env.local` hiç oluşturulmasa da uygulama
derlenir, açılır ve ürün listesine kadar çalışır; her eksik servis kendi
yedeğine düşer:

| Tanımlanmazsa | Ne olur |
| ------------- | ------- |
| `DATABASE_URL` | Oturumlar bellekte tutulur; kota uygulanmaz |
| `NEXT_PUBLIC_SUPABASE_URL` / `..._ANON_KEY` | Google girişi kapanır, herkes misafir |
| `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` | Sohbet kural tabanlı yedekle sürer |
| `FIRECRAWL_API_KEY` | Akakçe yerine pazaryeri scraper'ları, onlar da sonuç vermezse örnek katalog |

Ağa hiç çıkmadan, yalnızca yerleşik örnek katalogla denemek için:

```bash
ENABLE_SCRAPING=false npm run dev          # bash
$env:ENABLE_SCRAPING="false"; npm run dev  # PowerShell
```

> Bu değişken `false` yapılmazsa uygulama, anahtar olmasa bile pazaryeri
> sitelerinden **canlı** veri çekmeyi dener. Bunu yapmadan önce
> [Uyulan kurallar](#uyulan-kurallar) bölümündeki kullanım şartları uyarısını
> okuyun.

### Tam kurulum

1. Ortam değişkenlerini hazırlayın — sihirbazla (`npm run setup:env`) ya da
   elle: `.env.example` dosyasını `.env.local` olarak kopyalayıp doldurun.
   Kopyalanan dosyadaki yer tutucular (`<PROJE_REF>`, `<SIFRE>`) boş değer
   sayılmaz; kullanmayacağınız satırları silin ya da boşaltın.
2. Veritabanı şemasını kurun: [Veritabanı › Kurulum](#kurulum).
3. Her değişkenin ne işe yaradığı ve yokluğunda ne olduğu:
   [Ortam değişkenleri](#ortam-değişkenleri).

`.env*` dosyaları `.gitignore` içindedir (yalnızca `.env.example` hariç);
gerçek anahtarlarınızı commit etmeyin.

### Kendi adınıza yayına alacaksanız

Şu yerler bu projenin sahibine ait bilgiler taşıyor; kendinizinkiyle
değiştirin:

| Dosya | Ne var |
| ----- | ------ |
| [lib/legal/policy.ts](lib/legal/policy.ts) | `CONTACT` (KVKK başvuru adresi) ve politika metni |
| [components/seo/StructuredData.tsx](components/seo/StructuredData.tsx) | Yazar adı ve profil bağlantıları (JSON-LD) |
| [app/page.tsx](app/page.tsx) | Tanıtım sayfasındaki "Geliştiren" satırı |
| [components/chat/ChatContainer.tsx](components/chat/ChatContainer.tsx) | `PROJECTS_URL` bağlantısı |
| [public/brand/](public/brand/) | Logo dosyaları |

Gizlilik politikası ve kullanım şartları bu servis için yazıldı; kendi
dağıtımınızda geçerli olup olmadıkları sizin sorumluluğunuzdadır.

## Klasör Yapısı

```
BioMatch/
├── app/                      # App Router
│   ├── api/
│   │   ├── chat/             # Sohbet orkestrasyon rotası
│   │   ├── cron/cleanup/     # Saklama politikası temizliği (Vercel Cron)
│   │   └── sessions/         # Geçmiş listesi ve tek oturumun dökümü
│   ├── auth/                 # Google giriş callback'i ve çıkış
│   ├── login/                # Giriş ekranı: politika onayı + misafir/giriş
│   ├── embed/                # Üçüncü taraf sitelere gömülen sohbet sayfası
│   ├── globals.css           # Tailwind v4 tema token'ları
│   ├── layout.tsx            # Root layout (Server Component)
│   └── page.tsx              # Ana sayfa (Server Component)
├── components/
│   ├── analytics/            # Çerez onayı ve onaya bağlı ölçüm
│   ├── chat/
│   │   ├── ChatContainer.tsx   # Client — tüm etkileşimli durum burada
│   │   ├── ChatSidebar.tsx     # Client — önceki sohbetler
│   │   ├── LoginScreen.tsx     # Client — /login: onay + misafir/giriş çatalı
│   │   ├── PolicyDialog.tsx    # Sunum — politika metni penceresi
│   │   ├── ChatInput.tsx       # Client — otomatik büyüyen textarea
│   │   ├── use*.ts             # Giriş, misafir modu, geçmiş, montaj kancaları
│   │   ├── AuthButton.tsx      # Sunum — giriş durumu
│   │   ├── MessageBubble.tsx   # Sunum — kullanıcı / asistan / tavsiye balonu
│   │   ├── RecommendationView.tsx   # Kart ızgarası ↔ karşılaştırma anahtarı
│   │   ├── ProductComparison.tsx    # Sunum — karşılaştırma tablosu
│   │   ├── ProductCard.tsx     # Sunum — tek ürün kartı
│   │   ├── QuickReplies.tsx    # Sunum — hazır cevap butonları
│   │   ├── StageProgress.tsx   # Sunum — durum makinesi göstergesi
│   │   └── TypingIndicator.tsx # Sunum — bekleme göstergesi + aşama metni
│   └── ui/                   # Paylaşılan atomik bileşenler
├── lib/
│   ├── auth/
│   │   └── gate.ts           # Giriş kapısı: onay ve ziyaret çerezleri
│   ├── legal/
│   │   └── policy.ts         # Gizlilik Politikası + Kullanım Şartları metni
│   ├── chat/
│   │   ├── answer.ts         # Kullanıcının sorusuna kısıtlı cevap
│   │   ├── conversation.ts   # Durum makinesi + asistan metinleri
│   │   ├── plan.ts           # Kategori planı: etiket, arama terimi, sorular
│   │   ├── quota.ts          # Arama hakkı sayacı
│   │   ├── retention.ts      # Saklama süreleri
│   │   ├── purge.ts          # Süresi dolmuş kayıtların temizliği
│   │   ├── safety.ts         # Metin temizleme, yasak kategori, enjeksiyon sınırı
│   │   ├── select.ts         # Havuzdan son seçim ve gerekçeler
│   │   ├── session-store.ts  # Prisma / bellek saklama
│   │   ├── provider.ts       # Model sağlayıcısı: Claude / Gemini seçimi
│   │   ├── stream.ts         # Yanıt akışı: yazan ve okuyan taraf
│   │   ├── tier.ts           # Katman sınırları (misafir / üye)
│   │   └── understand.ts     # NLU: Claude + kural tabanlı yedek
│   ├── products/
│   │   ├── scrapers/           # Akakçe (Firecrawl) + pazaryeri scraper'ları
│   │   ├── akakce-filter.ts    # Cevapları Akakçe filtre sözlüğüyle eşleştirir
│   │   ├── cache.ts            # Sorgu önbelleği + ProductCache write-through
│   │   ├── catalog.ts          # Mock katalog (son çare) ve kategori soruları
│   │   ├── category-profile.ts # Kategori başına plan + Akakçe slug/filtre kaydı
│   │   ├── after-response.ts   # Yanıt gönderildikten sonra çalışan işler
│   │   ├── fetch.ts            # Orkestrasyon: önbellek → canlı → mock
│   │   └── query.ts            # Tercihlerden arama sorgusu üretimi
│   ├── recommendation/
│   │   └── score.ts          # F/P skorlama ve tekilleştirme
│   ├── supabase/             # Supabase istemcileri (server / browser)
│   ├── marketplaces.ts       # Pazaryeri etiket ve rozet meta verisi
│   ├── prisma.ts             # Prisma Client singleton
│   └── utils.ts              # cn(), formatPrice(), clamp() vb.
├── prisma/
│   ├── schema.prisma         # Veri modeli
│   └── sql/                  # Supabase'de elle çalıştırılan SQL (trigger + RLS)
├── generated/prisma/         # Prisma Client (üretilir, git'e girmez)
├── scripts/                  # Elle çalıştırılan doğrulama betikleri
├── middleware.ts             # Supabase oturum jetonunu her istekte tazeler
├── next.config.ts            # Güvenlik başlıkları, çerçeveleme politikası
├── prisma.config.ts          # Prisma 7 CLI konfigürasyonu
├── types/chat.ts             # Arayüz ↔ API sözleşmesi
└── public/                   # Statik dosyalar + embed.js
```

## Sohbet Arayüzü

Tek bir Client Component adası var: `ChatContainer`. Mesaj listesi, oturum
kimliği, durum makinesi aşaması, bekleme ve hata durumunun tamamı orada tutulur.
Diğer tüm sohbet bileşenleri saf sunum bileşenidir — veri çekmez, durum tutmaz.

Sunucuyla sözleşme `types/chat.ts` içindedir:

```
POST /api/chat   ChatRequestBody  ->  ChatStreamEvent akışı (NDJSON)
```

### Giriş ekranı ve politika onayı — `/login`

Giriş ekranının artık kendi adresi var. Eskiden `/` içinde koşullu çizilen bir
bileşendi: adresi olmadığı için paylaşılamıyor, doğrudan açılamıyor ve tarayıcı
geçmişine girmiyordu.

Politikalar **ayrı sayfada değil**, giriş ekranında tıklanınca açılan bir
pencerede okunuyor ([PolicyDialog](components/chat/PolicyDialog.tsx)). Onay bu
ekranda alındığı için metnin de orada olması gerekiyor; başka bir sekmeye
gönderilen metin pratikte okunmayan bir bağlantıdır.

Hem giriş hem misafir yolu onaya bağlı — misafir de sohbet yazıyor ve o metin de
aynı şekilde işleniyor.

**Kapı iki AYRI olgu tutuyor** ([lib/auth/gate.ts](lib/auth/gate.ts)) ve
karıştırılmamaları önemli:

| Olgu | Ömür | Neden |
| ---- | ---- | ----- |
| Onay | Kalıcı (1 yıl, sürümlü) | Her ziyarette sormak, onayı bir tıklama alışkanlığına çevirir |
| Ziyaret | Oturum çerezi | Giriş ekranı bir süs değil giriş çağrısı; her ziyarette görülmeli |

Sonuç: ekran her ziyarette çıkar ama onay kutusu **işaretli** gelir. İşaretli
gelme kararı SUNUCUDAN okunuyor ([app/login/page.tsx](app/login/page.tsx));
istemcide okunsaydı kutu ilk karede boş çizilir, sonra kendiliğinden
işaretlenirdi — kullanıcının vermediği bir onayın gözünün önünde belirmesi.

`localStorage` yerine **çerez** kullanılıyor: yönlendirmeyi artık sunucu yapıyor
ve `localStorage`'ı göremez. Göremediği için önce sohbeti çizer, sonra giriş
ekranı üstüne kapanırdı.

**Kapının kapsamı dar ve KAPSAMAYLA kuruldu:** yalnızca `/` ve `/c/{id}`.
"Şunlar hariç her şey" demek, yarın eklenecek bir rotanın sessizce kapının
arkasında kalması demekti. Dışarıda kalanlar: `/login` (kapının kendisi),
`/embed` (iframe içinde giriş göstermek yanlış olurdu), `/s/{token}`
(bağlantıyı alan kişiden, ona ait olmayan bir veri için onay istenemez), `/api`,
`/auth`, `/demo`.

> **Ağ arızasında kapı açılır** — ama "oturum yok" arıza değildir. Bu ayrım ilk
> yazılışta atlandı ve kapıyı TAMAMEN etkisiz kıldı (yakalandı 2026-07-30,
> doğrulama sırasında): `getUser()` anonim ziyaretçide de hata döndürüyor
> (`AuthSessionMissingError`), "hata varsa geçir" kuralı da herkesi geçiriyordu.
> Artık yalnızca `AuthRetryableFetchError` arıza sayılıyor.

Metin sürümlü (`POLICY_VERSION`): esaslı bir değişiklikte artırılır ve onay
yeniden istenir. Sayılar (saklama süresi, kota) metne elle yazılmıyor, koddan
okunuyor — yoksa kota değiştiğinde politika sessizce yanlışa dönerdi.

**Onay hesaba değil tarayıcıya bağlı.** Aynı kullanıcı yeni bir cihazdan girerse
onayı tekrar verir. Kabul edilen bir sınır: onay kaydını hesapla ilişkilendirmek
bir veritabanı tablosu ve giriş öncesi kimlik gerektirirdi — oysa onay tam olarak
girişten ÖNCE alınıyor.

### Yanıt akış hâlinde gelir

Bir tavsiye turu ölçülen en kötü hâlde **32 saniye** sürüyor ve kullanıcı bu
sürenin tamamını tek bir "yazıyor" göstergesine bakarak geçiriyordu. Artık
sunucu turun neresinde olduğunu söylüyor; gövde akışın son olayı olarak gelir.

Ölçüm (2026-07-30, aynı tur):

| Olay | Geliş anı |
| ---- | --------- |
| `progress: thinking` | 0 ms |
| `progress: searching` | 2.272 ms |
| `progress: comparing` | 28.661 ms |
| `done` (gövde) | 32.395 ms |

Biçim NDJSON: satır başına bir JSON nesnesi, sonda tek bir `done` ya da
`error`. Protokolün iki yarısı da tek dosyada
([lib/chat/stream.ts](lib/chat/stream.ts)) — yazan taraf sunucuda, okuyan taraf
tarayıcıda, satır biçimi ortada.

**Hızlı retler akışa girmez.** Hız sınırı (429) ve doğrulama hataları (400) düz
JSON döner: durum satırı gövdenin ilk baytıyla birlikte gittiği için, akış
açıldığı anda durum kodu 200'e çakılır ve bu retler doğru kodlarını
kaybederdi. Aynı sebeple akış içindeki arıza `error` olayı olarak taşınır,
500 olarak değil.

**Aşamalar üç tane ve kaynak adı anmıyor.** Kullanıcının bu ekrandan ihtiyacı
olan tek şey "çalışıyor ve kabaca nerede"; hangi sitenin okunduğu kararına
hiçbir şey katmaz ve arayüze sızarsa altyapı değiştiğinde gösterilen metin
sessizce yanlışa döner. Metinler sunucuda değil arayüzde tutulur — tel üzerinde
yalnızca anahtar gider ([components/chat/TypingIndicator.tsx](components/chat/TypingIndicator.tsx)).

Havuz derinleştirme ayrı bir aşama **almaz**: aynı işin devamı, yani ekrandaki
`searching` zaten doğru. Yalnızca bir model çağrısından oluşan turlar (soru
yanıtlama) da tek aşamada kalır — üç aşama varmış gibi göstermek bilgi değil
dekor olurdu.

> Gösterge daha önce aşama metinlerini **kendi zamanlayıcısıyla** değiştiriyordu,
> yani ekrandaki ilerleme sunucuda olan bitenle ilgisizdi: hızlı biten tur üç
> aşamayı da atlıyor, takılan tur son aşamada sonsuza kadar duruyordu.

`npm run test:e2e` akışı satır satır okur ve her aşamanın geliş anını yazdırır.
Bildirimlerin gövdeyle **aynı anda** gelmesi, akış diye adlandırılmış ama
tamponlanan bir yanıt demektir (araya giren bir vekil bunu sessizce yapabiliyor;
`cache-control: no-transform` ve `x-accel-buffering: no` başlıkları bu yüzden
var).

### Fiyat tazeliği

Fiyatlar **6 saate kadar** önbellekten geliyor ve bu süre içinde mağazada
değişebiliyor. Kart bunu artık söylüyor: fiyatın tam altında **"Fiyat 2 saat
önce alındı"**. Kullanıcı bir sayıya bakıp karar veriyor; sayının ne kadar eski
olduğunu söylemezsek, verdiği karar ona hiç söylemediğimiz bir varsayıma
dayanıyor olur.

Damga ürünle birlikte taşınıyor (`CatalogProduct.fetchedAt` →
`RecommendedProduct.fetchedAt`) ve **çekim anını** gösteriyor, önbellekten
okunma anını değil. Ölçüm (2026-07-30): aynı sorgunun önbellek isabetinde damga
`01:01:54.664` olarak aynı kaldı ve yaş 4 sn → **95 sn** oldu. Tersi
yazılsaydı her önbellek isabetinde fiyat yeniden "az önce" olur ve tazelik
bilgisi tam olarak bayatladığı yerde yalan söylerdi.

Geçmiş sohbetlerde de doğru çalışıyor ve orada daha değerli: iki gün önceki bir
listeyi açan kullanıcı "Fiyat 2 gün önce alındı" görüyor.

Mock katalog satırlarında damga **yok** ve olmaması doğru — elle yazılmış sabit
veriye çekim anı koymak, çekilmemiş bir fiyatın çekildiğini söylemek olurdu.

**Göreli zaman yalnızca tarayıcıda hesaplanıyor** (`useIsMounted` —
`useSyncExternalStore` üzerine kurulu). Zorunlu: çıktı "şimdi"ye bağlı, kartlar
ise sunucuda da çiziliyor (`/s/{token}`), yani doğrudan render'da hesaplamak
hidrasyon uyuşmazlığı demek. `useEffect` + `setState` de aynı işi yapardı ama
efekt gövdesinde senkron `setState` cascading render tetikliyor ve lint kuralı
bunu reddediyor; `useSyncExternalStore` sunucu ile istemci anlık görüntüsünün
farklı olabildiği tek API.

Sayaç **yok**: metin ilk çizime sabit. Sekme saatlerce açık kalırsa "az önce"
yaşlanır; kart başına bir zamanlayıcı o küçük sapma için ağır bir bedel. Kesin
an `title` ve `dateTime` içinde duruyor.

### Karşılaştırma tablosu

Izgara tek tek ürünleri iyi anlatıyor ama kullanıcının listeye bakarken sorduğu
soru "bunların **farkı** ne". Tavsiyenin üstündeki anahtar aynı kümeyi tabloya
çeviriyor: **Kartlar ↔ Karşılaştır**.

**Ek maliyeti yok.** Tablo, kartların çizdiği aynı `RecommendedProduct`
nesnesinden besleniyor — ne bir istek, ne bir model çağrısı.

İkisi aynı anda gösterilmiyor. Tabloyu kartların altına eklemek aynı veriyi iki
kez çizmek ve her tavsiyeyi iki ekran boyuna uzatmak olurdu. Varsayılan kartlar:
tablo veriyi daha yoğun gösteriyor ama görsel ve "İncele" düğmesi taşımıyor, ilk
temasta ürünü tanımak için kart gerekiyor.

**Ürünler satır, özellikler sütun** — klasik karşılaştırma tablolarının tersi.
Sebep adet: liste 6 ürün olabiliyor ve 6 sütuna ürün adları sığmıyor, telefonda
hiç sığmıyor. 6 satır ise sohbetin geri kalanı gibi aşağı akıyor; "en ucuz
hangisi" sorusu bir satırı değil bir sütunu taramak oluyor ve gözün işi aynı.

**Sütunlar veriye göre elenir.** Her üründe aynı değeri taşıyan bir sütun
karşılaştırmaya hiçbir şey katmaz. Akakçe yolunda "Kaynak" sütunu tam olarak
böyle — bütün satırlar aynı kaynaktan geliyor ve sütun kendiliğinden düşüyor.
Fiyat ve F/P bu kuralın dışında: eşit çıktıklarında bile kullanıcının görmek
istediği şey onlar.

| Sütun | Koşul |
| ----- | ----- |
| Ürün, Fiyat, F/P | Her zaman |
| Güven | En az bir üründe puan ya da mağaza sayısı varsa |
| Marka | Markalar birbirinden farklıysa |
| Kaynak | Ürünler farklı kaynaklardan geldiyse |

**Vurgu gösterilen değere göre hesaplanır**, ham değere göre değil. Ölçüm
(2026-07-30, 4 mouse'luk gerçek liste): F/P sütununda iki satır da "72"
yazıyordu ama arkada 0,7231 ile 0,7198 olduğu için yalnızca biri "en yüksek"
işaretini alıyordu. Kullanıcı arkadaki sayıyı görmüyor; gördüğü şey iki eşit
değer ve birinin sebepsiz işaretlenmesi. Artık eşit **görünen** hücreler eşit
sayılıyor ve ikisi de işaretleniyor. Ondalık göstermek (72,3 / 72,0) reddedildi:
skor küme içinde normalize edilmiş göreceli bir değer, ondalık basamak ona
olmayan bir hassasiyet atfeder.

Vurgu **yalnızca farklılık varsa** konur — altı ürünün altısında da "en ucuz"
yazan bir sütun hiçbir şey söylemez. Karışık kaynaklı listelerde güven sütunu
vurgusuz kalır: "4,6 puan" ile "12 mağaza" arasında bir "daha iyi" tanımlamak,
olmayan bir ölçüyü uydurmak olurdu.

Tablonun altında tek satırlık fiyat tazeliği notu var ("Fiyatlar 3 dakika önce
alındı"), en **eski** damgaya göre. Görünüm değiştiren kullanıcı bilgiyi
kaybetmemeli: aynı fiyatın bir görünümde tarihli, diğerinde tarihsiz görünmesi,
iki görünümden birinin eksik olduğunu söyler. Damgalar aynı kovaya düşmüyorsa
cümle "en fazla" ile kurulur — en eski damga, listedeki hiçbir fiyatın aşamadığı
yaş. Not kaydırma kabının **dışında**: içinde olsaydı tabloyla birlikte yana
kayar ve dar ekranda görünmez olurdu.

> **Teknik özellik sütunu yok.** Canlı yolda `specs` her zaman boş geliyor —
> arama sonucu sayfası bu veriyi taşımıyor ve ürün sayfasını okumak ürün başına
> ayrı bir çekim demek (bkz. [lib/products/fetch.ts](lib/products/fetch.ts),
> `normalize`). Üretimde hiç dolmayacak sütunlar eklemek tabloyu bakılmayan boş
> hücrelerle şişirirdi.

### Kullanıcı soru sorarsa

Kullanıcı seçim yapmadan önce sorabilir: *"Yarı otomatik ve tam otomatik
arasındaki fark nedir?"* Bu durumda asistan **önce soruyu yanıtlar, sonra
kaldığı soruyu yeniden sorar**. Durum ilerlemez — soru sormak seçim yapmak
değildir.

Ayrım iki katmanda yapılır: LLM şemasındaki `question` alanı ve kural tabanlı
bir kalıp (LLM'e ulaşılamadığında da çalışsın diye). `question` doluysa `answer`
kesin olarak düşer.

Bu ayrım olmadan gerçekleşen hata şuydu: mesajda "yarı otomatik" ve "tam
otomatik" kelimeleri geçtiği için `detectAnswer` bunu **seçim** sandı,
kullanıcı adına yanlış bir tercih kaydetti ve soruyu hiç yanıtlamadan bir
sonraki soruya geçti.

Yanıtı üreten modül ([lib/chat/answer.ts](lib/chat/answer.ts)) bilerek
kısıtlı: 2-3 cümle, **fiyat/stok/marka önerisi yasak** (o veriler bu çağrıda
elimizde yok, model uydurursa kullanıcı yanlış bilgiyle karar verir), konu
dışı sorularda reddeder.

`npm run test:question` — kalıbın iki yönü de test edilir. Soruları kaçırmak
hatayı geri getirir; **cevapları soru sanmak daha kötüdür**, kullanıcı hiçbir
seçim yapamaz hâle gelir. Not: Türkçe harfler JavaScript'in `\b` kelime sınırı
tanımına girmediği için sınır elle kuruluyor — `\bönerir` hiçbir zaman
eşleşmez.

### Tavsiye sonrası sohbet

Liste geldikten sonra sohbet bitmez. Kullanıcının listeye verdiği tepki
`Refinement` olarak çözümlenir ve duruma uygulanır:

| İstek | Ne olur |
| ----- | ------- |
| "Beğenmedim, başkalarını göster" | Gösterilenler elenir, sıradaki ürünler gelir |
| "Daha ucuzları göster" | Öncelik bütçeye çekilir + gösterilenler elenir |
| "Bütçemi artırayım" | Bütçe sınırı kalkar + gösterilenler elenir |
| "Logitech olmasın" | O marka elenir; gösterilenler korunur |
| "Tümünü tekrar göster" | Gösterim geçmişi temizlenir, liste baştan kurulur |

Gösterilen ürün kimlikleri oturumda (`shownIds`) tutulur — bu liste olmadan
aynı sorgu aynı önbelleği okuyup aynı skorları üretiyor, kullanıcı beğenmediğini
söylediği listeyi tekrar görüyordu.

**Havuz derinleştirme.** Aday sayısı üst sınırın (`MAX_RECOMMENDATIONS`) altına
düşerse aynı sorgunun bir sonraki arama sayfası çekilir (`searchDepth`, en fazla
2 ek sayfa). İlk tavsiye her zaman tek sayfayla kalır; derinleşme yalnızca
gerektiğinde ve ilk çağrıdan ARTAN zaman bütçesiyle yapılır, böylece turun
toplam süresi `SCRAPE_BUDGET_MS` (14 sn) sınırında kalır.

Ölçüm (2026-07-28) mekanizmayı belirledi:

| Yöntem | Sonuç |
| ------ | ----- |
| Sayfalama (3 sayfa) | **111 benzersiz ürün**, sayfalar arası çakışma 3 |
| Farklı ifadeyle arama ("gaming mouse") | ~0 yeni ürün — arama motoru eşanlamlıları aynı kümeye indiriyor |

Önce ifade çeşitlendirme uygulanmıştı; ölçüm işe yaramadığını gösterince
sayfalamaya geçildi. Uçtan uca etkisi: 20 ürün / 4 tur → **35 ürün / 7 tur**.

İki tasarım kararı:

- **Marka dışlaması gevşetilmez.** `fetchProducts` sonuç bulamayınca filtreleri
  kademeli gevşetir; marka dışlaması bilerek onun dışında, skorlamadan önce
  uygulanır. Kullanıcının açık bir "hayır"ı gevşetilecek bir tercih değildir.
- **Havuz tükenince farklı mesaj verilir.** "Ürün bulamadım" ile "hepsini
  gösterdim" aynı şey değildir; ikincisinde kullanıcıya çıkış yolları sunulur.

### Kullanım katmanları ve kota

Sınırlar **katmana** bağlıdır ve tek yerde tanımlıdır (`lib/chat/tier.ts`):

| Katman | Arama hakkı | Sayaç | Mesaj sınırı | Sohbet geçmişi |
| ------ | ----------- | ----- | ------------ | -------------- |
| Misafir | 1 | `guest_usage` — **hiç sıfırlanmaz** | 200 karakter | Yok |
| Google ile giriş | 3 | `daily_usage` — her gün (UTC) | 500 karakter | Var |
| Yönetici | Sınırsız | Tutulmaz | 2.000 karakter | Var |

**Yönetici katmanı** `ADMIN_EMAILS` ile belirlenir (virgülle ayrılmış e-posta
adresleri). İki şart birden aranır: kullanıcı **giriş yapmış** olmalı ve
e-postası **sağlayıcı tarafından doğrulanmış** olmalı. İkinci şart olmadan
yetki, doğru adresi yazabilen herkese açık olurdu — Supabase projesinde
e-posta/parola kaydı açıksa biri o adresle kaydolup adresin sahibi olduğunu hiç
kanıtlamadan sınırsız hak alırdı.

Sayısal sınırların ortam değişkeniyle ayarlanamamasıyla çelişmiyor: bu bir sayı
değil, bir **kimlik listesi**. Yanlışlıkla taşınan bir değerin sonucu "adı
yazılı tek hesap sınırsız çalışır" olur, "kota kalkar" değil. Kod yerine ortam
değişkeninde olmasının sebebi ise kişisel e-posta adresinin depoya girmemesi.

Yönetici katmanında sayaç **hiç yazılmaz**: sonu gelmeyen bir sayacı saymak her
aramada boşuna bir veritabanı turu demek.

Katmanı **sunucu** belirler: oturum çerezi `getUser()` ile doğrulanır. Arayüzün
elindeki değer yalnızca gösterim içindir — istemcinin "ben üyeyim" demesi sınırı
yükseltmez. Sınırlar ortam değişkeniyle **ayarlanamaz**; bu sayaç kullanıcıların
çıkardığı LLM ve Firecrawl maliyetini sınırlayan tek koruma ve yanlışlıkla
üretime taşınan bir değişken onu sessizce yükseltebilirdi.

Misafirin hakkı **ömürlüktür**: bir kez bakar, devamı için giriş yapar. Bunun
bilinen bedeli, kabul edilerek seçildi — misafirin tek kimliği IP özeti olduğu
için aynı IP'yi paylaşan herkes tek hakkı paylaşır ve o hak yenilenmez. Türkiye
mobil operatörlerinde CGNAT yaygın, yani bir çıkış IP'sinin arkasında yüzlerce
kişi olabiliyor: o ağdan ilk gelen hakkı kullanınca sonrakiler doğrudan giriş
ekranına çarpar. Alternatifler daha kötüydü — tarayıcı işareti gizli sekmede
sıfırlanır (yani hiç koruma değil), giriş zorunluluğu ise ürüne bakmak isteyen
herkesi kapıda kaybettirirdi.

Giriş yapmış kullanıcı **hesabıyla** sayılır, IP'siyle değil — ağ değiştirince
hakkı sıfırlanmaz, paylaşılan bir IP'de de başkasının hakkını yemez.

Ürün listesini gören ve hakkı biten kullanıcının **yazma alanı kapanır**
(`ChatResponseBody.locked`). Bu bir gösterim kolaylığı; gerçek kapı sunucuda.

**Kota mesaj başına değil, arama başına harcanır.** Sebep akışın kendisi:
kullanıcı "mouse arıyorum" dedikten sonra asistan 3-4 soru soruyor. Mesaj
başına sayılsaydı tek bir arama hakkın tamamını yer, kullanıcı tavsiyeyi hiç
göremezdi. Ölçüm: 7 mesajlık bir oturum (5 soru-cevap + "başkalarını göster" +
"daha ucuzları göster") sayacı **1** artırır.

Hak, kategori planı gerçekten kurulduğunda harcanır — reddedilen ya da
üretilemeyen aramalar kullanıcının hakkını yemez. Kontrol iki noktada yapılır:

- **Erken kapı:** hakkı bitmiş kullanıcı LLM'e hiç gidilmeden reddedilir — hem
  henüz arama başlatmamışsa hem de ürün listesini zaten görmüşse. Biten kota
  için para harcamanın anlamı yok.
- **Geç kapı:** hakkını harcayıp planı kurulmuş ama henüz ürün görmemiş
  kullanıcı serbesttir; soruları cevaplayıp listesini alabilir. Yalnızca
  **yeni** bir arama başlatmak istediğinde reddedilir. Kapatılsaydı misafir ilk
  mesajından sonra kilitlenir, hakkı hiç kullanılmadan yanardı.

### Arızada hak iade edilir

Hak arama **başlarken** harcanıyor ve bu doğru: sayaç, koruduğu maliyetin
önünde durmalı. Ama arada bir boşluk vardı — hak gidiyor, ürün çekimi sonra
yapılıyor ve çekim tamamen başarısız olursa kullanıcı hiçbir şey görmediği
hâlde hakkı yanıyordu.

Ölçüldü (2026-07-30): veri kaynağı bot korumasına takıldı, iki tur üst üste boş
döndü ve o kimliğin misafir hakkı tükendi. Misafirin hakkı **ömürlük** olduğu
için sonuç kalıcıydı: kullanıcı, bizim tarafımızdaki bir arıza yüzünden
uygulamayı bir daha hiç deneyemez hâle geliyordu.

Artık üç şart birden sağlanırsa hak geri veriliyor
([`refundQuota`](lib/chat/quota.ts)):

| Şart | Neden gerekli |
| --- | --- |
| Hiçbir kaynak başarılı olmadı | Boşluğun sebebi arıza; kullanıcının kriteri değil |
| Hiç ürün gösterilmedi | Gerçekten karşılıksız kalmış olmalı |
| Bu arama için daha önce de ürün görmemişti | Yoksa "başkalarını göster" turundaki arıza, ilk listeyi çoktan görmüş kullanıcıya bedava arama verirdi |

Sayaç **sıfırın altına inmez** (`GREATEST(count - 1, 0)`). Kullanıcıya da
söyleniyor: arıza mesajı artık "arama hakkını harcamadım, iade ettim" diyor ve
bu söz koddaki davranışla birebir aynı. `npm run test:quota` ile doğrulanır —
sentetik kimlikle çalışır, kimsenin satırına dokunmaz.

**Gizlilik:** hiçbir sayaç tablosunda IP adresi tutulmaz. `identity_hash`,
`QUOTA_SALT` ile karıştırılmış SHA-256 özetidir (misafirde `ip:<adres>`, üyede
`user:<uuid>`) — sayaç tutmak için IP'nin kendisini bilmek gerekmiyor, "aynı
ziyaretçi mi" sorusunun cevabı yeterli. Tablolar RLS ile kapalıdır; yalnızca
sunucu erişir.

`guest_usage` satırları 30 günlük temizlikte **silinmez** — silinseydi ömürlük
hak sessizce yenilenirdi. Satır başına ~80 bayt.

> Yöntem kusurludur ve öyle olduğu bilinerek seçilmiştir: aynı NAT arkasındaki
> kullanıcılar tek kimlik sayılır. Kesin çözüm giriş zorunluluğu olurdu.

`DATABASE_URL` yoksa kota **uygulanmaz** (açık başarısızlık): veritabanısız
yerel geliştirmeyi bloke etmek, kotanın koruduğu şeyden pahalıya gelirdi.

Kurulum: `npm run db:push` — ya da Supabase panelinden
`prisma/sql/003_daily_usage.sql`.

## Siteye Gömme (Embed)

Hedef sitenin herhangi bir yerine tek satır:

```html
<script src="https://SUNUCUNUZ/embed.js" defer></script>
```

Seçenekler: `data-label` (düğme metni), `data-position="left"`,
`data-open="true"`. Çalışan örnek: `/embed-demo.html` — **yalnızca geliştirmede
açık**, üretimde 404 döner (bkz. [middleware.ts](middleware.ts),
`isDevOnlyPath`). Aynı kural `/demo/*` vitrin sayfaları için de geçerli: ikisi
de ürünün parçası değil, bir şeyi tek başına görebilmek için var.

Sohbet, BioMatch'in kendi origin'indeki `/embed` sayfasını bir iframe içinde
açar. Hedef site iframe'in içeriğini okuyamaz, BioMatch de hedef sayfayı
okuyamaz; aradaki tek bağ panelin açılıp kapanmasıdır.

**Çerçeveleme politikası** — sitenin geri kalanı gömülemez:

| Yol | Başlık |
| --- | ------ |
| `/embed` | `frame-ancestors 'self' <izinli origin'ler>` |
| diğer her şey | `X-Frame-Options: DENY` + `frame-ancestors 'none'` |

İzin verilen siteler `EMBED_ALLOWED_ORIGINS` ile tanımlanır (virgülle ayrılır).
**Varsayılan kapalıdır:** tanımlanmadıkça yalnızca kendi origin'imiz
çerçeveleyebilir. Bir gömme özelliğinin sessizce "herkese açık" gelmesi,
kimsenin fark etmediği bir tıklama hırsızlığı yüzeyi bırakırdı. Yıldız (`*`)
bilerek kabul edilmez.

İki ayrıntı bilinçli:

- `/embed` sayfasına `X-Frame-Options` **verilmez** — o başlık origin listesi
  desteklemez (yalnızca `DENY`/`SAMEORIGIN`) ve verilirse bazı tarayıcılarda
  `frame-ancestors`'ı ezip gömmeyi tamamen engeller.
- iframe `sandbox` **almaz** — `allow-same-origin` olmadan `localStorage`
  kapanır, çerez tercihi ve misafir seçimi hatırlanamaz. İçerik zaten bizim
  origin'imizden geliyor.

## Veritabanı

Şema Prisma ile yönetilir, veriler Supabase Postgres'te durur.

| Model          | Sorumluluk                                                     |
| -------------- | -------------------------------------------------------------- |
| `User`         | `auth.users` tablosunun public şemadaki aynası                  |
| `ChatSession`  | Oturum + durum makinesinin kalıcı hâli (aşama, kategori, bütçe) |
| `Message`      | Append-only sohbet geçmişi; öneriler `metadata` içinde          |
| `ProductCache` | Pazaryeri ürün verisinin TTL'li önbelleği                       |

### Kurulum

Önce ortam değişkenleri (şifreyi URL-encode eder, `connection_limit` ekler):

```bash
npm run setup:env
```

Sonra şema — iki yoldan biri:

**A) Prisma CLI ile** (bağlantı dizesi çalışıyorsa)

```bash
npm run db:push
```

**B) Supabase panelinden** (bağlantı kurulamıyorsa ya da şifre elde yoksa)

Dashboard > SQL Editor'de `prisma/sql/000_schema.sql` dosyasını çalıştır.
Prisma'nın üreteceği DDL'in birebir aynısıdır.

Her iki durumda da ardından sırayla:

1. `prisma/sql/001_auth_user_sync.sql` — `auth.users` → `public.users` trigger'ı
2. `prisma/sql/002_rls_policies.sql` — Row Level Security politikaları

### Mimari notlar

- **Prisma 7** kullanılıyor: bağlantı URL'leri `schema.prisma` yerine
  `prisma.config.ts` içinde, çalışma zamanı bağlantısı ise `@prisma/adapter-pg`
  driver adapter'ı üzerinden kurulur.
- **Prisma `auth` şemasına dokunmaz.** Kullanıcılar Supabase Auth'ta yaşar;
  `public.users` bir trigger ile senkron tutulan aynadır.
- **Prisma RLS'i baypas eder** (`postgres` rolü). Sunucu tarafındaki her sorguda
  yetkilendirmeyi kodda yapın; RLS ikinci savunma hattıdır.

## Üretime Çıkış

### Ortam değişkenleri

Barındırma ortamında (Vercel > Settings > Environment Variables) **tek tek**
doğrulanması gerekenler. `.env.local` yalnızca yerel makineyi bağlar; oraya
yazılan hiçbir şey üretime gitmez.

| Değişken | Yoksa ne olur |
| -------- | ------------- |
| `DATABASE_URL` | Oturumlar **belleğe** düşer, örnekler arasında paylaşılmaz ve kota hiç uygulanmaz. Sadece bir uyarı loglanır — sessiz veri kaybı. |
| `DIRECT_URL` | Uygulama çalışır; yalnızca Prisma CLI (`db push`, `migrate`) kırılır. |
| `NEXT_PUBLIC_SUPABASE_URL` / `..._ANON_KEY` | Giriş tamamen kapanır, herkes misafir katmanında kalır. |
| `ANTHROPIC_API_KEY` (ya da `GEMINI_API_KEY`) | Sohbet çalışmaya devam eder ama **körelir**: her katman kural tabanlı yedeğine düşer. |
| `FIRECRAWL_API_KEY` | Akakçe okunamaz; pazaryeri yedeklerine, oradan da mock kataloğa düşülür. |
| `CRON_SECRET` | Temizlik rotası 503 döner ve **hiç çalışmaz** — eski sohbetler silinmez, Supabase projesi 7 gün sonra duraklatılabilir. |
| `QUOTA_SALT` | Kota çalışır ama kimlik özetleri kaba kuvvetle çözülebilir (IPv4 uzayı küçük). |
| `ADMIN_EMAILS` | Yönetici katmanı kimseye açılmaz. Açık başarısızlık; sessiz bir yetki yok. |
| `NEXT_PUBLIC_SITE_URL` | Paylaşım bağlantıları, `robots.txt`, `sitemap.xml` ve meta veri tabanı **tahmine** düşer (Vercel üretim alan adı, o da yoksa `localhost`). |

`SUPABASE_SERVICE_ROLE_KEY` **tanımlanmamalı**: kodun hiçbir yeri onu okumuyor
ve RLS'i tamamen baypas eden bir anahtarın kullanılmadığı yerde durması sadece
sızma yüzeyi. Daha önce tanımlandıysa barındırma ortamından da silin.

### Alan adı bağlama

Adres **üç yerden birden** okunuyor ve hepsi tek kaynaktan gelir
([lib/site.ts](lib/site.ts)): paylaşım bağlantıları, `robots.txt` + `sitemap.xml`
ve meta veri tabanı (`metadataBase`).

Alan adı bağlanırken **üç panelin üçü de** güncellenmeli; biri unutulursa arıza
sessiz olur:

| Yer | Ne yazılmalı | Unutulursa |
| --- | --- | --- |
| Vercel > Settings > Environment Variables | `NEXT_PUBLIC_SITE_URL=https://<alan-adınız>` | Paylaşım linkleri ve kanonik adres tahmine düşer |
| Vercel > Domains + DNS (CNAME) | Alt alan adı → Vercel | Site açılmaz |
| Supabase > Authentication > URL Configuration | Site URL + Redirect URL olarak yeni adres | **Google girişi sessizce kırılır** |
| Google Cloud Console > OAuth istemcisi | Authorized redirect URI: `https://<alan-adınız>/auth/callback` | **Google girişi sessizce kırılır** |

Son ikisi en tehlikelisi: uygulama açılır, her şey çalışıyor görünür, yalnızca
giriş denemesi hata sayfasına düşer.

### Adres düzeni: tanıtım sayfası ve sohbet ayrıldı

| Adres | Ne | Kapı |
| --- | --- | --- |
| `/` | **Tanıtım sayfası** — herkese açık, statik | Yok |
| `/sohbet` | Yeni sohbet | Kapının arkasında |
| `/c/{id}` | Kayıtlı sohbet | Kapının arkasında |
| `/login` | Onay + misafir/giriş çatalı | Kapının kendisi |

Sohbet eskiden `/` adresindeydi ve **taşınmasının sebebi ölçülmüş bir arıza**:
Google OAuth marka doğrulaması "ana sayfanız uygulamanın amacını açıklamıyor"
ve "yapılandırdığınız ad ana sayfadaki adla eşleşmiyor" diyerek reddetti.
Doğrulayıcının gördüğü şey **15 baytlık boş bir yönlendirme gövdesiydi**
(ölçüldü 2026-08-09) — çünkü `/` giriş kapısına yönleniyordu.

Aynı boşluk arama motorunda da vardı: dizine açık tek sayfa bir giriş duvarıydı
ve toplam **761 karakter** metin taşıyordu. Tanıtım sayfasıyla bu 2.054
karaktere çıktı ve sayfa **statik** üretiliyor, yani tarayıcı dolu HTML görüyor.

Ölçülen davranış:

| İstek | Çerezsiz (ziyaretçi/tarayıcı) | Kapıyı geçmiş |
| --- | --- | --- |
| `/` | 200 | 200 |
| `/sohbet` | 307 → `/login` | 200 |
| `/login` | 200 | 307 → `/sohbet` |

Tanıtım sayfası **çereze göre değişmiyor**. "Kapıyı geçmişe farklı içerik
göster" denenebilirdi ama sayfayı dinamikleştirir ve arama motoruna gösterilen
içerikle ziyaretçinin gördüğünü ayırırdı. Düğme herkese aynı yere çıkıyor;
kimin içeri gireceğine `middleware.ts` karar veriyor.

Sayfadaki **sayılar koddan geliyor** — kota `TIER_LIMITS`'ten, saklama süresi
`CHAT_RETENTION_DAYS`'ten, öneri aralığı `MIN/MAX_RECOMMENDATIONS`'tan. Elle
yazılsaydı biri kotayı değiştirdiğinde tanıtım sayfası sessizce yalan söylemeye
başlardı.

### Arama motorları

`robots.txt` ([app/robots.ts](app/robots.ts)) ve `sitemap.xml`
([app/sitemap.ts](app/sitemap.ts)) üretiliyor. Dizine açık tek adres **ana
sayfa**; `/c/`, `/s/`, `/embed`, `/login`, `/api/` ve `/demo/` kapalı.

İki savunma birlikte çalışıyor ve ikisi de tek başına eksik: `Disallow` isteğin
kendisini durduruyor ama yalnızca kurallara uyan tarayıcıyı bağlıyor; sayfaların
`robots` meta etiketi ise doğrudan bağlantı verilen bir sayfayı dizinden uzak
tutuyor. Paylaşılan sohbetlerin dizine girmemesi
[gizlilik politikasında kullanıcıya taahhüt edilmiş](lib/legal/policy.ts) bir
davranış.

### Paylaşım kartı, yapılandırılmış veri, ana ekrana ekleme

| Ne | Nerede | Not |
| --- | --- | --- |
| Open Graph + X kartı | [app/layout.tsx](app/layout.tsx) | `og:image` elle yazılmıyor; Next dosya konvansiyonundan üretiyor |
| Paylaşım görseli (1200×630) | [app/opengraph-image.tsx](app/opengraph-image.tsx) | Derlemede üretilir; **dış font/görsel çağrısı yok** |
| Kanonik adres | `alternates.canonical` | `www`'lu/`www`'suz ve önizleme adreslerinin değeri bölmesini engeller |
| JSON-LD | [components/seo/StructuredData.tsx](components/seo/StructuredData.tsx) | Yalnızca ana sayfada — dizine kapalı sayfalara işaret konmuyor |
| Manifest | [app/manifest.ts](app/manifest.ts) | `display: standalone`, maskable ikon |

**Uydurulmayan iki alan var ve bilerek yok.** `aggregateRating` (yıldız puanı)
yazılmadı: toplanmış bir kullanıcı puanı yok ve olmayan bir sayıyı yazmak hem
yanlış hem de Google'ın yaptırım sebebi. `SearchAction` da yok: o işaret sitede
`?q=` biçiminde bir arama adresi olduğunu söyler, oysa burada arama bir adres
değil bir sohbet turu — işaret konsaydı tarayıcı var olmayan bir adrese istek
atardı.

Paylaşım görseli neden üretiliyor: elle çizilmiş bir PNG her metin
değişikliğinde yeniden çizim işi demek ve o iş çoğunlukla yapılmıyor — görsel,
siteyle çelişen eski bir vaadi aylarca taşıyor.

### Mobil

Ölçülen ve düzeltilenler (375 px, gerçek DOM üzerinden):

| Sorun | Etkisi | Çözüm |
| --- | --- | --- |
| Girdi yazısı 14 px | iOS, alana dokunulunca **sayfayı otomatik büyütüyordu** | Mobilde 16 px (`text-base sm:text-sm`) |
| `viewport-fit` yok | Çentikli ekranda üst/alt şeritler boş kalıyordu | `viewportFit: "cover"` + `env(safe-area-inset-*)` |
| Dokunma hedefleri 28–32 px | Parmakla ıskalanıyordu | Mobilde 40 px; masaüstünde eski ölçü |

Yakınlaştırma **kapatılmadı** (`maximum-scale` yok): o ayar sayfayı büyütmek
*isteyen* kullanıcıyı da engeller ve az gören biri için erişilebilirliği kırar.
Otomatik büyütme sorunu yazı boyutuyla çözüldü — kimseden bir şey götürmeden.

Masaüstü ölçüleri değişmedi: başlık 56 px, ortadaki bağlantı tam merkezde,
girdi 14 px.

### Hata ekranları

`app/not-found.tsx` (404), `app/error.tsx` (sayfa çizimi) ve
`app/global-error.tsx` (kök düzenin kendisi) var. Üçü de Türkçe ve temaya uyumlu;
sonuncusu kök düzenin yerine geçtiği için `<html>`/`<body>` etiketlerini kendisi
kuruyor ve satır içi stil kullanıyor — Tailwind jetonları o noktada yüklenmemiş
oluyor.

Kullanıcıya `error.message` **gösterilmiyor**; yalnızca sunucu logundaki kaydı
bulmaya yarayan `digest` imzası yazılıyor.

### Yalnızca geliştirmeye açık adresler

`/demo/*` ve `/embed-demo.html` üretimde 404 döner
([middleware.ts](middleware.ts), `isDevOnlyPath`). Karar sayfaların içinde değil
middleware'de: `public/embed-demo.html` bir sayfa değil statik bir dosya, içine
kod konamıyor ve kuralın ikiye bölünmesi gerekirdi.

## Geliştirme Geçmişi

- [x] **Adım 1** — Next.js iskeleti, klasör yapısı, tema ve temel yardımcılar
- [x] **Adım 2** — Prisma şeması, Supabase Auth senkronizasyonu ve RLS politikaları
- [x] **Adım 3** — Sohbet arayüzü bileşenleri
- [x] **Adım 4** — `/api/chat` rotası, mock veri katmanı ve F/P algoritması
- [x] **Adım 5** — Tavsiye sonrası sohbet, havuz derinleştirme, tekilleştirme
- [x] **Adım 6** — Kullanım kotası, siteye gömme
- [x] **Adım 7** — Google girişi, açılış ekranı, katman sınırları, çerez onayı
- [x] **Adım 8–28** — Ayrıntılar commit geçmişinde (`git log`)
- [x] **Proje durduruldu (Aralık 2026)** — Canlı servis kapatıldı, depo MIT
  lisansıyla açık kaynak olarak arşivlendi

### Akakçe kategori yolu — cevapların gerçekten uygulanması

Kullanıcının seçtiği özellik **üç katmanda** korunuyor. Sıralama gücüne göre:

1. **Akakçe kategori filtresi (yapısal).** Arama sayfası yerine kategori
   sayfasına gidilir: `/kulaklik/kulak-ustu-kulaklik.html`. Ürünler Akakçe'nin
   *kendi* sınıflandırmasına göre süzülü gelir, yani yanlış sınıftan ürün
   gelmesi mümkün değil (ölçüm 2026-07-29: `/kulaklik/kulak-ici-kulaklik.html`
   → 32 ürün, 0 kulak üstü).
2. **Başlık çelişkisi** (`contradictsAnswers`) — kalan boyutlar için.
3. **Seçim modeli** — tercihleri havuz üzerinde son kez uygular.

Kategori yolu **fazladan istek gerektirmez**: slug, ilk aramanın ürün
URL'lerinden okunur (`/klavye/en-ucuz-…` → `klavye`). Filtre sözlüğü kategori
sayfasından bir kez okunur ve 30 gün yaşar; bu okuma **yanıt gönderildikten
sonra** yapılır — turun içinde denendiğinde soğuk sayfa (~10,6 sn) tur
bütçesine sığmıyor ve sözlük her seferinde sessizce boş kalıyordu.

Ölçülen URL davranışı:

| URL | Sonuç |
| --- | --- |
| `/kulaklik.html` | kategori, 32 ürün |
| `/kulaklik/kulak-ici-kulaklik.html` | nitelik filtresi, 32 ürün, 0 kulak üstü |
| `/kulaklik.html/0-3000tl` | fiyat filtresi çalışıyor |
| `/kulaklik/kulak-ici-kulaklik.html/0-3000tl` | **404** — ikisi birleşmiyor |

Fiyat bu yüzden URL'den değil kendi kodumuzdan uygulanıyor; zaten doğru
bölünme, çünkü bütçemiz bir tavan değil hedef bandı.

İki emniyet var: filtre **eşleşmezse** filtresiz kategoriye düşülür (yanlış
filtre uygulamaktansa), kategori yolu **sonuç vermezse** aramaya dönülür (yanlış
tahminin bedeli sessiz bir boşluk olmasın). Ayrıca öğrenilen slug kullanıcının
sorduğu genelliğe çekilir: "kulaklık" araması ağırlıkla `bluetooth-kulaklik`
döndürüyor ve o yola sabitlenmek kablolu modelleri sessizce listeden düşürürdü.

## Veri Kaynağı (Scraping)

Ürün verisi canlı olarak çekilir. Sıra: **sorgu önbelleği → canlı çekim → mock
katalog**. Hepsi başarısız olsa bile uygulama çalışmaya devam eder.

### Hangi kaynak kullanılıyor?

Birincil kaynak **Akakçe**'dir ve sayfa Firecrawl üzerinden okunur. Pazaryeri
scraper'ları (Hepsiburada, MediaMarkt, Amazon, Trendyol) **yedektir** — Akakçe
çalışırken hiç çağrılmazlar.

#### İki aşamalı çekim: ucuz yoklama → gerekirse stealth

Akakçe'nin bot koruması **oran tabanlı**: aynı sayfa saatler arayla hem
`SCRAPE_ALL_ENGINES_FAILED` hem `200` dönebiliyor (ölçüldü 2026-07-30). Varsayılan
proxy engellendiğinde çözüm Firecrawl'un `proxy: "stealth"` seçeneği — ama onu
her isteğe koymak pahalı. Ölçülen kredi tablosu:

| İstek | Süre | Kredi |
| --- | --- | --- |
| Varsayılan proxy + `maxAge` (önbellek dolu) | 4,6 sn | **1** |
| `stealth` + `maxAge` (önbellek dolu) | 1,5 sn | **5** |
| `stealth`, canlı çekim | 7,5 sn | 5 |
| Varsayılan proxy, canlı çekim (engelliyken) | — | başarısız |

Firecrawl ücreti **istenen** proxy'ye göre kesiyor, işin gerçekten yapılıp
yapılmadığına göre değil. Sabit stealth, önbellekten dönen ucuz yanıtı da beş
katına çıkarırdı.

Bu yüzden sıra: önce varsayılan proxy ile kısa bir **önbellek yoklaması**
(1 kredi), boş dönerse **stealth** (5 kredi). Stealth'in çektiği sayfa
Firecrawl'un önbelleğine düştüğü için sonraki 6 saat herkes ucuz yoldan geçiyor.

Tırmanma **yapılmayan** durumlar: hedef 404 (sayfa gerçekten yok), 402/429/401
(hesap sorunu), ve dar bütçe (yarıda kesilecek bir stealth çekimi krediyi
sonuçsuz harcar). `npm run test:firecrawl` ile doğrulanır — `fetch` taklit
edilir, **0 kredi** harcar. Canlı bağımlı bir test bu dalda kodun bozulduğunu
değil sitenin o anki hâlini ölçerdi.

İkisi **birlikte** çalıştırılmaz, sırayla denenir. Sebep kredi ve süre: Akakçe
zaten aynı ürünü satan tüm mağazaların en ucuzunu veriyor; yanına dört pazaryeri
daha koymak aynı bilgiyi ikinci kez toplamak olurdu, üstelik her turu bu
isteklerin en yavaşı kadar uzatarak.

**Yedek kümesi: Hepsiburada + Amazon TR.** Akakçe/Firecrawl yolu açıkken bu
ikisi **hiç çağrılmaz**; yalnızca o yol kapandığında devreye girerler.

Yedeğe düşme üç durumda olur ve üçü de otomatiktir:

| Durum | Nasıl anlaşılır |
| ----- | --------------- |
| Firecrawl anahtarı tanımlı değil | `FIRECRAWL_API_KEY` boş |
| Firecrawl kotası bitti | 402/429/401 sonrası o anahtar kilitlenir |
| Akakçe üst üste sonuç döndürmedi | Devre kesici (3 başarısızlık → 10 dk) |

Üçüncüsü kaynağın **bot korumasına takıldığı** durumu da kapsıyor: anahtar
sağlam ve kredi yerinde olabilir ama sayfa açılmıyorsa sonuç yine boş döner.
Devre kesici 10 dakika sonra kapanınca Akakçe kendiliğinden birinci sıraya
döner — yedekte kalıcı olarak takılı kalınmaz.

**MediaMarkt ve Trendyol yedek kümesinde değil** ama kayıtlı kalıyorlar
(`SCRAPERS`), yani koda dokunmadan geri açılabilirler. MediaMarkt ölçümde
çalışıyor (24 ürün) ama yalnızca elektronik satıyor, yani kategorilerin
çoğunda zaten boş dönüyor; yedeğin işi kapsamı çoğaltmak değil, kaynak
düştüğünde ekranı boş bırakmamak. Trendyol devre dışı (her UA ile 403).

Ölçülen yedek süreleri (2026-07-30, paralel gittikleri için tur en yavaşı kadar
sürer): Hepsiburada 2,9 sn / 36 ürün, Amazon 5,3 sn / 45 ürün.

Kaynak seçimi tek yerde: `activeScrapers()` —
[lib/products/scrapers/index.ts](lib/products/scrapers/index.ts).
`npm run test:sources` ile doğrulanır (ağ erişimi yok): Akakçe açıkken listede
yalnızca o var, kapalıyken yalnızca Hepsiburada + Amazon.

> Ürün linkleri Akakçe yolunda **Akakçe sayfasına** gider; oradan kullanıcı
> mağazayı kendi seçer. Yedek yolda link doğrudan pazaryerine gider.

### Fiyat karşılaştırması

> Aşağıdaki `otherOffers` mekanizması esas olarak **yedek yolda** devreye girer:
> Akakçe tek satırda zaten mağazaların en ucuzunu veriyor, o kaynakta güven
> sinyali `sellerCount` (ürünü kaç mağaza satıyor) oluyor.

Uygulamanın asıl vaadi "aynı ürünü en ucuz nereden alırım". Bunun için iki şey
gerekiyordu: **birden fazla kaynak** ve **aynı ürünü kaynaklar arasında
eşleştirmek**.

Tekilleştirme aynı ürünü iki mağazada bulduğunda en ucuzunu tutuyor ama
eskiden diğerini **siliyordu** — yani karşılaştırma yapılıp sonucu atılıyordu.
Artık yenilen listeleme `otherOffers` içinde saklanıyor ve kartta gösteriliyor:

```
Logitech K120 Kablolu Q Klavye
  Hepsiburada  439 TL        ← en ucuz
  MediaMarkt   499 TL  (+60)
```

Pazaryeri başına yalnızca en ucuz teklif tutulur; "MediaMarkt'ta 3 farklı
fiyat" demek kullanıcıya bir şey katmaz.

### Kaynak taraması

`npm run scan:sources` — kaynak durumu zamanla değişiyor (Amazon bir gün 503,
ertesi gün 46 ürün; Cloudflare bir siteye geliyor, başkasından kalkıyor). Bu
betik 29 Türk mağazasını tarar ve her biri için "robots.txt'ye uyarak veri
çekebilir miyiz" sorusunu cevaplar.

İki açıdan bakar: **arama** yolu ve **kategori** yolu. Ayrım kritik — bazı
siteler robots.txt'de aramayı yasaklayıp kategori sayfalarını serbest
bırakıyor. MediaMarkt tam olarak böyle bulundu.

Aşağıdaki tablo **yedek yolun** durumudur; birincil kaynak Akakçe'dir
(bkz. "Hangi kaynak kullanılıyor?").

| Kaynak | Durum | Not |
| --------- | ----- | --- |
| Akakçe | ✅ Birincil | Firecrawl ile okunur (sayfa istemcide render ediliyor, düz HTTP yetmiyor). Kategori sayfasından ~32 ürün; her satır ürünü **ve** onu satan mağazaların en ucuzunu temsil eder. Puan/yorum yayımlamadığı için güven sinyali mağaza sayısı |
| Hepsiburada | ✅ Çalışıyor | Sorgu başına ~36 ürün. İlk ~12 kartın görseli sunucuda render ediliyor, kalanı istemcide — görselsizler kategori SVG'sine düşer |
| MediaMarkt | ✅ Çalışıyor | **Kategori** sayfalarından okunur; arama yolu robots.txt'de yasak (`/*/search.html`, `/*query=`). Veri sitenin kendi `ld+json` `ItemList` yapısından gelir — ad, fiyat, puan, yorum, görsel, link tek yerde ve CSS seçicilerinden farklı olarak her derlemede değişmiyor. Sayfa başına 12 ürün, çağrı başına 2 sayfa. Yalnızca elektronik |
| Amazon TR | ⚠️ Kararsız | Parser doğrulandı (60 karttan 57'si). Ancak agresif hız sınırlaması: ardışık sorgularda **503 "automated access"**. Kalıcı çözüm: Product Advertising API |
| Trendyol | ❌ Devre dışı | Arama sayfası **her** UA ile **403** (Cloudflare). Meşru yol: resmî API / affiliate |

### Uyulan kurallar

- Her istekte **robots.txt** kontrol edilir; yasaklı yol çekilmez. Eşleştirme
  RFC 9309 söz dizimini uygular: `*` ve `$` jokerleri, `Allow` direktifi, en
  spesifik kuralın kazanması ve gruplanmış `User-agent` satırları.
  `npm run test:robots` ile doğrulanır (`LIVE=1` gerçek sitelere de bakar).
  Akakçe için de **aynen** uygulanır: sayfayı Firecrawl çekiyor ama isteği
  isteyen biziz, sorumluluk aracıya devredilmiyor
- Doğrudan HTTP yolunda host başına hız sınırı (varsayılan 1,5 sn; **Amazon
  4 sn**), 9 sn zaman aşımı, 429/5xx için tek yeniden deneme (3 sn geri çekilme).
  Firecrawl yolunda süreler ayrı: deneme başına 9 sn, ikinci deneme için 4 sn
  (ilki bıraksa da Firecrawl işi bitirip kendi önbelleğine yazıyor, ikinci
  deneme oradan okuyor)
- **Devre kesici:** üst üste 3 başarısızlıkta o pazaryeri 10 dakika atlanır —
  ölü bir kaynağı beklemek sohbet yanıtını ~7 sn geciktiriyordu
- Sonuçlar **6 saat** önbelleklenir — aynı arama tekrar scraping yapmaz
  (ölçüm: 2,7 sn → 52 ms)

**Bilerek yapılmayanlar:** proxy rotasyonu, tarayıcı parmak izi taklidi, CAPTCHA
çözümü. Bir site otomatik trafiği engelliyorsa doğru davranış çekilmektir —
Trendyol bu yüzden devre dışı. Meşru yol resmî API / affiliate programlarıdır.

> ⚠️ Pazaryerlerinin kullanım şartları otomatik veri çekmeyi kısıtlar. Bu kurulum
> geliştirme ve öğrenme amaçlıdır; ticari kullanımda resmî API'lere geçilmelidir.

`ENABLE_SCRAPING="false"` ile tamamen kapatılıp mock kataloğa düşülebilir.

## Model Sağlayıcısı — Claude ya da Gemini

Sohbetin dört LLM çağrısı (anlama, plan, cevap, seçim) sağlayıcıyı **bilmiyor**.
Hepsi `callModel` çağırıyor; hangi tarafa gideceğine
[lib/chat/provider.ts](lib/chat/provider.ts) karar veriyor.

**Geçiş tek hareket:** trafik büyüyüp Claude maliyeti ağırlaşırsa `.env.local`
içine `GEMINI_API_KEY` yazılır. Ne çağrı yerleri, ne şemalar, ne yedek yollar
değişir.

| Koşul | Sağlayıcı |
| ----- | --------- |
| `LLM_PROVIDER` tanımlı | O |
| yoksa `GEMINI_API_KEY` var | `gemini` |
| yoksa `ANTHROPIC_API_KEY` var | `anthropic` |
| hiçbiri yok | Yok — her katman kural tabanlı yedeğine düşer |

Gemini anahtarının Claude'un **önüne** geçmesi bilinçli: anahtarı yazan kişi
"girdim ama hâlâ eski sağlayıcıdan gidiyor" sürprizini yaşamamalı. Etkin
sağlayıcı ilk çağrıda loga yazılır (`[llm] Sağlayıcı: …`).

Çağrı yerlerindeki `process.env.ANTHROPIC_API_KEY` kontrolleri `isLlmConfigured()`
ile değiştirildi. Kalsalardı Gemini'ye geçildiği anda hepsi birden "anahtar yok"
deyip sistemi kural tabanlı yedeğe düşürürdü — "hiçbir şey değişmez" sözünü bozan
tam olarak bu olurdu.

**Gemini için SDK eklenmedi**, düz `fetch` kullanılıyor. Sebep: bu yol yalnızca
ihtiyaç duyulursa açılacak bir yedek ve hiç kullanılmayabilecek bir sağlayıcı
için paket bağımlılığı, her kuruluma kalıcı yük bindirmek olurdu. Bedeli: şema
dönüşümünü kendimiz yapıyoruz.

**Şema dönüşümü** (`toGeminiSchema`) zod çıktısını Gemini'nin kabul ettiği dar
alt kümeye budar. İki dönüşüm zorunlu:

- `$schema`, `additionalProperties` → atılır (Gemini bunları yok saymıyor,
  isteği **400** ile reddediyor)
- `anyOf: [X, {type:"null"}]` → `{...X, nullable: true}` — şemalarımızda bol
  `.nullable()` var ve Gemini `anyOf` içinde `"null"` tipini tanımıyor

Model adı `GEMINI_MODEL` ile ezilebilir. Sağlayıcıların model adları sık
değişiyor; koda gömülü tek bir ad, aylar sonra anahtarı girip "çalışmıyor" diyen
biri için teşhis edilmesi zor bir 404 demek olurdu.

Anahtar maskeleme iki kalıbı da tanıyor (`sk-ant-…` ve `AIza…`). Yalnızca biri
olsaydı, sağlayıcı değiştiği gün [llm-error.ts](lib/chat/llm-error.ts)'in verdiği
güvence sessizce ortadan kalkardı.

### İki doğrulama komutu

| Komut | Ne yapar | Kredi |
| ----- | -------- | ----- |
| `npm run test:gemini` | Yerel sahte uç nokta kurar, dört çağrıyı Gemini yolundan geçirir; istek şeklini ve şemayı denetler | Yok |
| `npm run test:llm` | Dört çağrıyı **gerçek** sağlayıcıya karşı koşar | Harcar |

İlki, Gemini yolu anahtar olmadan yazıldığı için var: "yazdım" ile "çalışıyor"
arasındaki farkı kapatıyor. Doğruladığı şeyler istek şekli (sistem talimatı,
`responseMimeType`, düşünmenin kapatılması, anahtarın başlıkta gitmesi), şema
dönüşümü ve yanıt ayrıştırma. **Doğrulamadığı şey**, Google'ın bu şemayı
gerçekten kabul ettiği — onu ancak gerçek anahtarla `test:llm` söyler.

## Tavsiye Motoru (F/P)

Skor, aday ürün kümesi **içinde** normalize edilir — mutlak değil, göreceli bir
değerdir. Üç bileşenin ağırlıklı toplamıdır:

| Bileşen | Nasıl hesaplanır |
| ------- | ---------------- |
| Fiyat   | Küme içinde ters min-max normalizasyon (ucuz olan kazanır) |
| Kalite  | Yorum puanı, Bayes kaydırmasıyla düzeltilir (IMDb formülü, m = 50 yorum) |
| Güven   | Yorum sayısı, logaritmik doygunlukla ölçeklenir |

Ağırlıklar kullanıcının önceliğine göre değişir:

| Öncelik     | Fiyat | Kalite | Güven |
| ----------- | ----- | ------ | ----- |
| Bütçe       | 0,55  | 0,30   | 0,15  |
| Dengeli     | 0,35  | 0,45   | 0,20  |
| Performans  | 0,15  | 0,60   | 0,25  |

Neden ham `puan / fiyat` oranı değil? O oran her zaman en ucuzu kazandırır:
189 TL'lik 3,6 puanlı mouse, 3.299 TL'lik 4,7 puanlı mouse'u ezer.

### Tekilleştirme

Sıralamadan önce aynı ürünün farklı listelemeleri birleştirilir ve **en ucuz
satıcı** bırakılır. Sabit bir anahtar kullanılamıyor, çünkü aynı ürün satıcıya
göre farklı başlıkla çıkıyor:

```
The One Junior Buğu Önleyici Yüzme Gözlüğü
Misda Store The One Junior Buğu Önleyici Yüzme Gözlüğü
CetKing The One Junior Buğu Önleyici Yüzme Gözlüğü
```

Satıcı adı başa eklenince hem "ilk kelime = marka" hem "ilk 3 kelime = kimlik"
varsayımı kayıyor ve tek gözlük üç ayrı ürün oluyordu. Karşılaştırma bu yüzden
çift çift yapılır:

1. **Model kodu kesin ayırıcıdır.** İkisinde de varsa karar yalnızca ona ve
   varyant kelimelerine (`pro`, `lightspeed`…) bakar. "G305 Kablosuz Oyuncu
   Mouse" ile "G502 Kablosuz Oyuncu Mouse" tek kelime dışında aynıdır ama ayrı
   ürünlerdir — yalnızca metin benzerliğine bakan bir ölçüt bunları birleştirir.
2. **Model kodu yoksa kapsama oranı** (kısa başlığın kelimelerinin ne kadarı
   uzun başlıkta geçiyor) 0,85 eşiğiyle kullanılır. Jaccard değil kapsama:
   satıcı adı eklendiğinde uzun başlık şişer, Jaccard düşer ve eşleşme kaçar.
3. **Marka yalnızca doğrulanmışsa** karşılaştırmaya girer — tahmin edilen marka
   satıcı adı olabilir.

Renk kelimeleri atılır (aynı ürünün beş rengi "5 farklı öneri" olmasın), ama
sayılar korunur: "2 kişilik" ile "4 kişilik" kamp sandalyesini ayıran tek işaret
o rakamdır.

## Lisans

[MIT](LICENSE) © 2026 Bilal Gürkan Şanlı. Yazılım "olduğu gibi" sunulur, hiçbir
garanti verilmez. Pazaryerlerinden veri çekmenin kullanım şartları açısından
sorumluluğu kodu çalıştıran kişiye aittir.

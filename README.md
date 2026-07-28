# BioMatch — Yapay Zeka Destekli E-Ticaret Asistanı

Sohbet tabanlı, interaktif bir fiyat/performans karşılaştırma platformu.
Kullanıcı ne almak istediğini yazar; asistan doğru soruları sorarak ihtiyacı
netleştirir, F/P skoruna göre sıralama yapar ve Trendyol, Hepsiburada, Amazon TR
linkleriyle en iyi 5 ürünü önerir.

## Teknoloji Yığını

| Katman     | Teknoloji                                       |
| ---------- | ----------------------------------------------- |
| Framework  | Next.js 16 (App Router), React 19, TypeScript 5 |
| Stil       | Tailwind CSS v4 (CSS-first konfigürasyon)       |
| Veritabanı | Supabase (Postgres) + Prisma ORM                |
| Yapay Zeka | Anthropic Claude API (`claude-haiku-4-5`)       |
| İkonlar    | lucide-react                                    |
| Doğrulama  | zod                                             |

## Klasör Yapısı

```
BioMatch/
├── app/                      # App Router
│   ├── api/
│   │   └── chat/             # Adım 4 — sohbet orkestrasyon rotası
│   ├── globals.css           # Tailwind v4 tema token'ları
│   ├── layout.tsx            # Root layout (Server Component)
│   └── page.tsx              # Ana sayfa (Server Component)
├── components/
│   ├── chat/
│   │   ├── ChatContainer.tsx   # Client — tüm etkileşimli durum burada
│   │   ├── ChatInput.tsx       # Client — otomatik büyüyen textarea
│   │   ├── MessageBubble.tsx   # Sunum — kullanıcı / asistan / tavsiye balonu
│   │   ├── ProductCard.tsx     # Sunum — tek ürün kartı
│   │   ├── QuickReplies.tsx    # Sunum — hazır cevap butonları
│   │   ├── StageProgress.tsx   # Sunum — durum makinesi göstergesi
│   │   └── TypingIndicator.tsx # Sunum — "yazıyor" animasyonu
│   └── ui/                   # Paylaşılan atomik bileşenler
├── lib/
│   ├── chat/
│   │   ├── conversation.ts   # Durum makinesi + asistan metinleri
│   │   ├── session-store.ts  # Prisma / bellek saklama
│   │   └── understand.ts     # NLU: Claude + kural tabanlı yedek
│   ├── products/
│   │   ├── scrapers/         # Pazaryeri scraper'ları (HTTP, ayrıştırma)
│   │   ├── cache.ts          # Sorgu önbelleği + ProductCache write-through
│   │   ├── catalog.ts        # Mock katalog (yedek) ve kategori soruları
│   │   ├── fetch.ts          # Orkestrasyon: önbellek → canlı → mock
│   │   └── query.ts          # Tercihlerden arama sorgusu üretimi
│   ├── recommendation/
│   │   └── score.ts          # F/P skorlama algoritması
│   ├── supabase/             # Supabase istemcileri (server / browser)
│   ├── marketplaces.ts       # Pazaryeri etiket ve rozet meta verisi
│   ├── prisma.ts             # Prisma Client singleton
│   └── utils.ts              # cn(), formatPrice(), clamp() vb.
├── prisma/
│   ├── schema.prisma         # Veri modeli
│   └── sql/                  # Supabase'de elle çalıştırılan SQL (trigger + RLS)
├── generated/prisma/         # Prisma Client (üretilir, git'e girmez)
├── prisma.config.ts          # Prisma 7 CLI konfigürasyonu
├── types/chat.ts             # Arayüz ↔ API sözleşmesi
└── public/                   # Statik dosyalar
```

## Sohbet Arayüzü

Tek bir Client Component adası var: `ChatContainer`. Mesaj listesi, oturum
kimliği, durum makinesi aşaması, bekleme ve hata durumunun tamamı orada tutulur.
Diğer tüm sohbet bileşenleri saf sunum bileşenidir — veri çekmez, durum tutmaz.

Sunucuyla sözleşme `types/chat.ts` içindedir:

```
POST /api/chat   ChatRequestBody  ->  ChatResponseBody
```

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
| "Beğenmedim, başkalarını göster" | Gösterilenler elenir, sıradaki 5 ürün gelir |
| "Daha ucuzları göster" | Öncelik bütçeye çekilir + gösterilenler elenir |
| "Bütçemi artırayım" | Bütçe sınırı kalkar + gösterilenler elenir |
| "Logitech olmasın" | O marka elenir; gösterilenler korunur |
| "Tümünü tekrar göster" | Gösterim geçmişi temizlenir, liste baştan kurulur |

Gösterilen ürün kimlikleri oturumda (`shownIds`) tutulur — bu liste olmadan
aynı sorgu aynı önbelleği okuyup aynı skorları üretiyor, kullanıcı beğenmediğini
söylediği listeyi tekrar görüyordu.

**Havuz derinleştirme.** Aday sayısı 5'in altına düşerse aynı sorgunun bir
sonraki arama sayfası çekilir (`searchDepth`, en fazla 2 ek sayfa). İlk tavsiye
her zaman tek sayfayla kalır; derinleşme yalnızca gerektiğinde ve ilk çağrıdan
ARTAN zaman bütçesiyle yapılır, böylece turun toplam süresi 6 sn sınırında kalır.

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

### Kendi API anahtarı

Kullanıcı kendi Anthropic anahtarını girerse sorular onun kotasından düşer ve
dakikalık istek sınırı 20'den 60'a çıkar.

Anahtar bir **kimlik bilgisidir**; tasarım buna göre:

| Karar | Neden |
| ----- | ----- |
| İstek **gövdesinde değil, `x-anthropic-api-key` başlığında** | Gövde doğrulama hatalarında yankılanabiliyor, ara katmanlarda kaydediliyor ve tarayıcı geliştirici araçlarının "Payload" sekmesinde kalıcı görünüyor |
| Sunucuda **hiçbir yere yazılmaz** | Veritabanına değil, oturuma değil, loga değil. Yalnızca o turdaki LLM çağrılarına verilir |
| Loga **ham hata nesnesi gitmez** | Bazı HTTP istemcileri hata nesnesine isteği (başlıklar dahil) iliştiriyor. `describeApiError` yalnızca durum kodu + maskelenmiş mesaj çıkarır |
| Biçim elemesi (`sk-ant-…`) | Yanlış yapıştırılan bir parolayı Anthropic'e göndermeden yakalar |
| Tarayıcıda `localStorage` | Sunucu saklamadığı için kalıcılığın tek yeri burası. XSS'te okunabilir — panel bunu açıkça söyler |

Anahtar reddedilirse (401/403) veya kotaya takılırsa (429) sohbet **kesilmez**:
kural tabanlı anlama yoluna düşer ve kullanıcıya "asistan basit modda" uyarısı
gösterilir. Sessizce körelmek, kullanıcının anahtarının çalıştığını sanmasına
yol açardı.

`npm run test:apikey` bu iddiaları doğrular (`LIVE=1` ile çalışan sunucuya karşı
geçersiz anahtar denemesi de yapar).

> Dakikalık tavan kendi anahtarıyla da vardır, yalnızca yükselir. Sebebi: hız
> sınırı bizim LLM maliyetimizi **ve** pazaryerlerine binen yükü koruyor;
> kullanıcının anahtarı yalnızca birincisini üstlenir.

### Ücretsiz kullanım kotası

Ücretsiz katmanda günde **3 ürün araması** hakkı vardır (`FREE_DAILY_SEARCHES`).

**Kota mesaj başına değil, arama başına harcanır.** Sebep akışın kendisi:
kullanıcı "mouse arıyorum" dedikten sonra asistan 3-4 soru soruyor. Mesaj
başına sayılsaydı tek bir arama günlük hakkın tamamını yer, kullanıcı tavsiyeyi
hiç göremezdi. Ölçüm: 7 mesajlık bir oturum (5 soru-cevap + "başkalarını
göster" + "daha ucuzları göster") sayacı **1** artırır.

Hak, kategori planı gerçekten kurulduğunda harcanır — reddedilen ya da
üretilemeyen aramalar kullanıcının hakkını yemez. Kontrol iki noktada yapılır:

- **Erken kapı:** aktif araması olmayan ve hakkı bitmiş kullanıcı LLM'e hiç
  gidilmeden reddedilir. Biten kota için para harcamanın anlamı yok.
- **Geç kapı:** mevcut aramasına devam eden kullanıcı serbesttir; yalnızca
  **yeni** bir arama başlatmak istediğinde reddedilir.

Kendi API anahtarını giren kullanıcı bu sayaçtan hiç geçmez.

**Gizlilik:** `daily_usage` tablosunda IP adresi tutulmaz. `identity_hash`,
IP'nin `QUOTA_SALT` ile karıştırılmış SHA-256 özetidir — sayaç tutmak için
IP'nin kendisini bilmek gerekmiyor, "aynı ziyaretçi mi" sorusunun cevabı
yeterli. Tablo RLS ile kapalıdır; yalnızca sunucu erişir.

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
`data-open="true"`. Çalışan örnek: `/embed-demo.html`.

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
  kapanır ve kullanıcının kendi API anahtarını kaydetme özelliği çalışmaz.
  İçerik zaten bizim origin'imizden geliyor.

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

## Kurulum

1. Bağımlılıkları yükleyin (proje oluşturulurken zaten yüklendi):

   ```bash
   npm install
   ```

2. Ortam değişkenlerini hazırlayın (PowerShell):

   ```bash
   Copy-Item .env.example .env.local
   ```

3. Geliştirme sunucusunu başlatın:

   ```bash
   npm run dev
   ```

   Uygulama <http://localhost:3000> adresinde çalışır.

## Yol Haritası

- [x] **Adım 1** — Next.js iskeleti, klasör yapısı, tema ve temel yardımcılar
- [x] **Adım 2** — Prisma şeması, Supabase Auth senkronizasyonu ve RLS politikaları
- [x] **Adım 3** — Sohbet arayüzü bileşenleri
- [x] **Adım 4** — `/api/chat` rotası, mock veri katmanı ve F/P algoritması
- [x] **Adım 5** — Tavsiye sonrası sohbet, havuz derinleştirme, tekilleştirme
- [x] **Adım 6** — Kendi API anahtarı, günlük kota, siteye gömme

## Veri Kaynağı (Scraping)

Ürün verisi canlı olarak pazaryerlerinden çekilir. Sıra: **sorgu önbelleği →
canlı scraping → mock katalog**. Hepsi başarısız olsa bile uygulama çalışmaya
devam eder.

### Fiyat karşılaştırması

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

| Pazaryeri | Durum | Not |
| --------- | ----- | --- |
| Hepsiburada | ✅ Çalışıyor | Sorgu başına ~36 ürün. İlk ~12 kartın görseli sunucuda render ediliyor, kalanı istemcide — görselsizler kategori SVG'sine düşer |
| MediaMarkt | ✅ Çalışıyor | **Kategori** sayfalarından okunur; arama yolu robots.txt'de yasak (`/*/search.html`, `/*query=`). Veri sitenin kendi `ld+json` `ItemList` yapısından gelir — ad, fiyat, puan, yorum, görsel, link tek yerde ve CSS seçicilerinden farklı olarak her derlemede değişmiyor. Sayfa başına 12 ürün, çağrı başına 2 sayfa. Yalnızca elektronik |
| Amazon TR | ⚠️ Kararsız | Parser doğrulandı (60 karttan 57'si). Ancak agresif hız sınırlaması: ardışık sorgularda **503 "automated access"**. Kalıcı çözüm: Product Advertising API |
| Trendyol | ❌ Devre dışı | Arama sayfası **her** UA ile **403** (Cloudflare). Meşru yol: resmî API / affiliate |

### Uyulan kurallar

- Her istekte **robots.txt** kontrol edilir; yasaklı yol çekilmez. Eşleştirme
  RFC 9309 söz dizimini uygular: `*` ve `$` jokerleri, `Allow` direktifi, en
  spesifik kuralın kazanması ve gruplanmış `User-agent` satırları.
  `npm run test:robots` ile doğrulanır (`LIVE=1` gerçek sitelere de bakar)
- Host başına hız sınırı (varsayılan 1,5 sn; **Amazon 4 sn**), 9 sn zaman aşımı,
  429/5xx için tek yeniden deneme (3 sn geri çekilme)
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

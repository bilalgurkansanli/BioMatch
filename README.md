# BioMatch — Yapay Zeka Destekli E-Ticaret Asistanı

Sohbet tabanlı, interaktif bir fiyat/performans karşılaştırma platformu.
Kullanıcı ne almak istediğini yazar; asistan doğru soruları sorarak ihtiyacı
netleştirir, F/P skoruna göre sıralama yapar ve Trendyol, Hepsiburada, Amazon TR
linkleriyle en iyi 3 ürünü önerir.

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

## Veri Kaynağı (Scraping)

Ürün verisi canlı olarak pazaryerlerinden çekilir. Sıra: **sorgu önbelleği →
canlı scraping → mock katalog**. Hepsi başarısız olsa bile uygulama çalışmaya
devam eder.

| Pazaryeri | Durum | Not |
| --------- | ----- | --- |
| Hepsiburada | ✅ Çalışıyor | Sorgu başına ~36 ürün. İlk ~12 kartın görseli sunucuda render ediliyor, kalanı istemcide — görselsizler kategori SVG'sine düşer |
| Amazon TR | ⚠️ Kararsız | Parser doğrulandı (60 karttan 57'si). Ancak agresif hız sınırlaması: ardışık sorgularda **503 "automated access"**. Kalıcı çözüm: Product Advertising API |
| Trendyol | ❌ Devre dışı | Arama sayfası **her** UA ile **403** (Cloudflare). Meşru yol: resmî API / affiliate |

### Uyulan kurallar

- Her istekte **robots.txt** kontrol edilir; yasaklı yol çekilmez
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

Sıralamadan önce aynı ürünün farklı pazaryerlerindeki listeleri tekilleştirilir
ve **en ucuz satıcı** bırakılır.

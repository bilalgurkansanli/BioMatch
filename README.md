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
| Yapay Zeka | Anthropic Claude API                            |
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
│   ├── chat/                 # Adım 3 — ChatContainer, MessageBubble, ProductCard
│   └── ui/                   # Paylaşılan atomik bileşenler
├── lib/
│   ├── ai/                   # Adım 4 — prompt'lar ve LLM istemcisi
│   ├── recommendation/       # Adım 4 — F/P skorlama algoritması
│   ├── supabase/             # Supabase istemcileri (server / browser)
│   └── utils.ts              # cn(), formatPrice(), clamp() vb.
├── prisma/
│   ├── schema.prisma         # Veri modeli
│   └── sql/                  # Supabase'de elle çalıştırılan SQL (trigger + RLS)
├── generated/prisma/         # Prisma Client (üretilir, git'e girmez)
├── prisma.config.ts          # Prisma 7 CLI konfigürasyonu
├── types/                    # Paylaşılan TypeScript tipleri
└── public/                   # Statik dosyalar
```

## Veritabanı

Şema Prisma ile yönetilir, veriler Supabase Postgres'te durur.

| Model          | Sorumluluk                                                     |
| -------------- | -------------------------------------------------------------- |
| `User`         | `auth.users` tablosunun public şemadaki aynası                  |
| `ChatSession`  | Oturum + durum makinesinin kalıcı hâli (aşama, kategori, bütçe) |
| `Message`      | Append-only sohbet geçmişi; öneriler `metadata` içinde          |
| `ProductCache` | Pazaryeri ürün verisinin TTL'li önbelleği                       |

### Kurulum sırası

```bash
npm run db:push
```

Ardından Supabase Dashboard > SQL Editor'de sırayla çalıştırın:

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
- [ ] **Adım 3** — Sohbet arayüzü bileşenleri
- [ ] **Adım 4** — `/api/chat` rotası, mock veri katmanı ve F/P algoritması

import type { Marketplace } from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * Mock ürün kataloğu
 * ---------------------------------------------------------------------------
 * ARTIK BİRİNCİL KAYNAK DEĞİL, son çare yedeği: veri canlı olarak Akakçe'den
 * (ya da o kapalıysa pazaryeri scraper'larından) geliyor ve hepsi başarısız
 * olduğunda `fetchProducts` buraya düşüyor (bkz. lib/products/fetch.ts).
 *
 * Kapsamı yalnızca KÜRATÖRLÜ dört kategoridir. Kullanıcı başka bir ürün
 * aradığında yedek havuz boş kalır — bu doğru davranış: uydurma ürün
 * göstermektense "bulamadım" demek gerekir.
 *
 * Şeklen `ProductCache` modeliyle uyumludur (bkz. prisma/schema.prisma).
 *
 * `productUrl` alanları bilerek DERIN LINK değil, pazaryeri ARAMA sayfasıdır:
 * uydurma bir ürün kimliği 404 verirdi; arama linki ise gerçekten çalışır ve
 * kullanıcıyı doğru ürüne götürür.
 * ---------------------------------------------------------------------------
 */

export interface CatalogProduct {
  /** Pazaryerinin kendi ürün kimliği — `marketplace` ile birlikte tekil. */
  externalId: string;
  marketplace: Marketplace;

  name: string;
  /** Başlıktan çıkarılamayan markalar için null olabilir (canlı veri). */
  brand: string | null;
  /** Normalize kategori anahtarı — `CATEGORIES` içindeki `key` ile eşleşir. */
  category: string;

  price: number;
  /** 0.0 – 5.0 arası ortalama puan; yeni ürünlerde null. */
  rating: number | null;
  reviewCount: number;
  /**
   * Ürünü satan mağaza sayısı — yalnızca Akakçe gibi karşılaştırma
   * kaynaklarında dolu. Puan/yorum vermeyen kaynaklarda güven sinyali olarak
   * kullanılır (bkz. lib/recommendation/score.ts).
   */
  sellerCount?: number;
  inStock: boolean;

  imageUrl: string | null;
  productUrl: string;

  /**
   * Bu fiyatın kaynaktan OKUNDUĞU an (ISO 8601).
   *
   * Fiyatlar 6 saate kadar önbellekten geliyor (bkz. lib/products/cache.ts) ve
   * bu süre içinde mağazada değişebiliyor. Damga, kartın "fiyat ne kadar taze"
   * sorusunu cevaplayabilmesi için taşınıyor.
   *
   * OPSİYONEL çünkü her ürünün bir okuma anı yok: mock katalog satırları elle
   * yazılmış sabit veri (bkz. `CATALOG`). Onlara bir zaman damgası koymak,
   * çekilmemiş bir fiyatın çekildiğini söylemek olurdu.
   *
   * Önbellekten dönen üründe de DOLU kalır ve kalması şart: damga ürünün
   * çekildiği anı gösteriyor, önbellekten okunduğu anı değil. İkincisini
   * yazsaydık her önbellek isabetinde fiyat yeniden "az önce" olur ve tazelik
   * bilgisi tam olarak bayatladığı yerde yalan söylerdi.
   */
  fetchedAt?: string;

  /** Kartta rozet olarak gösterilen teknik özellikler. */
  specs: Record<string, string>;

  /**
   * Kullanıcı tercihleriyle eşleştirmek için normalize etiketler.
   * `preferences` değerleri (örn. "gaming", "wireless") burada aranır.
   */
  tags: string[];

  /**
   * AYNI ürünün diğer pazaryerlerindeki, daha pahalı listelemeleri.
   *
   * Tekilleştirme sırasında doldurulur. Eskiden bu bilgi ÜRETİLİP ATILIYORDU:
   * aynı mouse iki mağazada bulunuyor, ucuz olan tutuluyor, diğeri siliniyordu.
   * Oysa uygulamanın vaadi "en ucuz nerede" — o cevabı verebilmek için
   * karşılaştırılan fiyatı da göstermek gerekiyor.
   */
  otherOffers?: { marketplace: Marketplace; price: number; productUrl: string }[];
}

/** Kullanıcıya sorulacak tek bir filtreleme sorusu. */
export interface CategoryQuestion {
  /** `ChatSession.preferences` içindeki anahtar. */
  id: string;
  prompt: string;
  options: { label: string; value: string }[];
}

export interface CategoryDefinition {
  key: string;
  label: string;
  /** Kural tabanlı kategori tespitinde aranan kelimeler (küçük harf). */
  keywords: string[];
  /** Sorulma sırasına göre filtreleme soruları. */
  questions: CategoryQuestion[];
}

// ---------------------------------------------------------------------------
// Pazaryeri arama linki üreticileri
// ---------------------------------------------------------------------------

const SEARCH_URL: Record<Marketplace, (query: string) => string> = {
  TRENDYOL: (q) => `https://www.trendyol.com/sr?q=${encodeURIComponent(q)}`,
  HEPSIBURADA: (q) => `https://www.hepsiburada.com/ara?q=${encodeURIComponent(q)}`,
  AMAZON_TR: (q) => `https://www.amazon.com.tr/s?k=${encodeURIComponent(q)}`,
  /**
   * MediaMarkt'ın arama yolu robots.txt'de yasak; scraper kategori sayfalarını
   * okuyor. Buradaki adres yalnızca MOCK katalog satırları için üretiliyor ve
   * kullanıcıyı tarayıcıda arama sonucuna götürüyor — bizim otomatik
   * çektiğimiz bir yol değil (bkz. scrapers/mediamarkt.ts).
   */
  MEDIAMARKT: (q) =>
    `https://www.mediamarkt.com.tr/tr/search.html?query=${encodeURIComponent(q)}`,
  AKAKCE: (q) => `https://www.akakce.com/arama/?q=${encodeURIComponent(q)}`,
};

/** Katalog satırlarını kısa tutmak için yardımcı fabrika. */
function product(
  input: Omit<CatalogProduct, "productUrl" | "imageUrl"> &
    Partial<Pick<CatalogProduct, "imageUrl">>,
): CatalogProduct {
  return {
    ...input,
    imageUrl: input.imageUrl ?? `/products/${input.category}.svg`,
    productUrl: SEARCH_URL[input.marketplace](
      [input.brand, input.name].filter(Boolean).join(" "),
    ),
  };
}

// ---------------------------------------------------------------------------
// Kategoriler ve filtreleme soruları
// ---------------------------------------------------------------------------

export const CATEGORIES: CategoryDefinition[] = [
  {
    key: "mouse",
    label: "mouse",
    keywords: ["mouse", "fare", "mous"],
    questions: [
      {
        id: "usage",
        prompt: "Mouse'u ağırlıklı olarak ne için kullanacaksın?",
        options: [
          { label: "Oyun için", value: "gaming" },
          { label: "Ofis / günlük iş", value: "office" },
          { label: "Tasarım / grafik", value: "creative" },
        ],
      },
      {
        id: "connection",
        prompt: "Kablosuz mu olsun, kablolu mu?",
        options: [
          { label: "Kablosuz", value: "wireless" },
          { label: "Kablolu", value: "wired" },
          { label: "Farketmez", value: "any" },
        ],
      },
    ],
  },
  {
    key: "kulaklik",
    label: "kulaklık",
    keywords: ["kulaklık", "kulaklik", "headphone", "headset", "earbud"],
    questions: [
      {
        id: "usage",
        prompt: "Kulaklığı en çok nerede kullanacaksın?",
        options: [
          { label: "Oyun için", value: "gaming" },
          { label: "Müzik / günlük", value: "music" },
          { label: "Toplantı / ofis", value: "office" },
        ],
      },
      {
        id: "form",
        prompt: "Hangi tip kulaklık tercih edersin?",
        options: [
          { label: "Kulak üstü", value: "overear" },
          { label: "Kulak içi", value: "inear" },
          { label: "Farketmez", value: "any" },
        ],
      },
    ],
  },
  {
    key: "laptop",
    label: "laptop",
    keywords: ["laptop", "dizüstü", "dizustu", "notebook", "bilgisayar"],
    questions: [
      {
        id: "usage",
        prompt: "Laptop'u ağırlıklı olarak ne için kullanacaksın?",
        options: [
          { label: "Oyun için", value: "gaming" },
          { label: "Ofis / okul", value: "office" },
          { label: "Yazılım / tasarım", value: "creative" },
        ],
      },
      {
        id: "portability",
        prompt: "Taşınabilirlik senin için ne kadar önemli?",
        options: [
          { label: "Çok önemli, hafif olsun", value: "light" },
          { label: "Önemli değil, güçlü olsun", value: "power" },
        ],
      },
    ],
  },
  {
    key: "robot-supurge",
    label: "robot süpürge",
    keywords: ["robot süpürge", "robot supurge", "süpürge", "supurge", "robot"],
    questions: [
      {
        id: "usage",
        prompt: "Evinde ağırlıklı olarak hangi zemin var?",
        options: [
          { label: "Halı ağırlıklı", value: "carpet" },
          { label: "Sert zemin (parke/seramik)", value: "hardfloor" },
          { label: "Karışık", value: "mixed" },
        ],
      },
      {
        id: "mopping",
        prompt: "Paspas özelliği gerekli mi?",
        options: [
          { label: "Evet, paspas da yapsın", value: "mopping" },
          { label: "Hayır, sadece süpürsün", value: "vacuum" },
        ],
      },
    ],
  },
];

/** Kategori anahtarından tanımı bulur. */
export function findCategory(key: string): CategoryDefinition | undefined {
  return CATEGORIES.find((category) => category.key === key);
}

// ---------------------------------------------------------------------------
// Ürünler
// ---------------------------------------------------------------------------
// Not: Bazı ürünler bilerek birden fazla pazaryerinde farklı fiyatlarla yer
// alıyor. Tavsiye motoru bunları tekilleştirip en ucuz satıcıyı seçer.

export const CATALOG: CatalogProduct[] = [
  // --- mouse ---------------------------------------------------------------
  product({
    externalId: "ty-mouse-001",
    marketplace: "TRENDYOL",
    name: "G502 X Lightspeed Kablosuz Oyuncu Mouse",
    brand: "Logitech",
    category: "mouse",
    price: 3299.9,
    rating: 4.7,
    reviewCount: 18420,
    inStock: true,
    specs: { dpi: "25.600 DPI", weight: "102 g", battery: "140 saat" },
    tags: ["gaming", "wireless"],
  }),
  product({
    externalId: "hb-mouse-001",
    marketplace: "HEPSIBURADA",
    name: "G502 X Lightspeed Kablosuz Oyuncu Mouse",
    brand: "Logitech",
    category: "mouse",
    price: 3149.0,
    rating: 4.6,
    reviewCount: 9310,
    inStock: true,
    specs: { dpi: "25.600 DPI", weight: "102 g", battery: "140 saat" },
    tags: ["gaming", "wireless"],
  }),
  product({
    externalId: "ty-mouse-002",
    marketplace: "TRENDYOL",
    name: "Viper V3 Hyperspeed Kablosuz Oyuncu Mouse",
    brand: "Razer",
    category: "mouse",
    price: 2199.0,
    rating: 4.5,
    reviewCount: 3140,
    inStock: true,
    specs: { dpi: "30.000 DPI", weight: "82 g", battery: "280 saat" },
    tags: ["gaming", "wireless"],
  }),
  product({
    externalId: "am-mouse-001",
    marketplace: "AMAZON_TR",
    name: "Model O 2 Kablolu Oyuncu Mouse",
    brand: "Glorious",
    category: "mouse",
    price: 1449.0,
    rating: 4.4,
    reviewCount: 860,
    inStock: true,
    specs: { dpi: "26.000 DPI", weight: "59 g", battery: "—" },
    tags: ["gaming", "wired"],
  }),
  product({
    externalId: "hb-mouse-002",
    marketplace: "HEPSIBURADA",
    name: "MX Master 3S Kablosuz Mouse",
    brand: "Logitech",
    category: "mouse",
    price: 3890.0,
    rating: 4.8,
    reviewCount: 12750,
    inStock: true,
    specs: { dpi: "8.000 DPI", weight: "141 g", battery: "70 gün" },
    tags: ["office", "creative", "wireless"],
  }),
  product({
    externalId: "ty-mouse-003",
    marketplace: "TRENDYOL",
    name: "M330 Silent Plus Sessiz Kablosuz Mouse",
    brand: "Logitech",
    category: "mouse",
    price: 749.9,
    rating: 4.6,
    reviewCount: 24100,
    inStock: true,
    specs: { dpi: "1.000 DPI", weight: "91 g", battery: "24 ay" },
    tags: ["office", "wireless"],
  }),
  product({
    externalId: "am-mouse-002",
    marketplace: "AMAZON_TR",
    name: "Pulsefire Haste 2 Kablolu Oyuncu Mouse",
    brand: "HyperX",
    category: "mouse",
    price: 1199.0,
    rating: 4.3,
    reviewCount: 410,
    inStock: true,
    specs: { dpi: "26.000 DPI", weight: "53 g", battery: "—" },
    tags: ["gaming", "wired"],
  }),
  product({
    externalId: "hb-mouse-003",
    marketplace: "HEPSIBURADA",
    name: "Basic Optik Kablolu Ofis Mouse",
    brand: "Rampage",
    category: "mouse",
    price: 189.0,
    rating: 3.6,
    reviewCount: 5200,
    inStock: true,
    specs: { dpi: "1.600 DPI", weight: "78 g", battery: "—" },
    tags: ["office", "wired"],
  }),
  product({
    externalId: "am-mouse-003",
    marketplace: "AMAZON_TR",
    name: "Lift Vertical Ergonomik Kablosuz Mouse",
    brand: "Logitech",
    category: "mouse",
    price: 2450.0,
    rating: 4.7,
    reviewCount: 95,
    inStock: true,
    specs: { dpi: "4.000 DPI", weight: "125 g", battery: "24 ay" },
    tags: ["office", "creative", "wireless"],
  }),

  // --- kulaklık ------------------------------------------------------------
  product({
    externalId: "ty-kulaklik-001",
    marketplace: "TRENDYOL",
    name: "WH-1000XM5 Kablosuz Kulak Üstü Kulaklık",
    brand: "Sony",
    category: "kulaklik",
    price: 12499.0,
    rating: 4.8,
    reviewCount: 8940,
    inStock: true,
    specs: { anc: "Aktif ANC", battery: "30 saat", weight: "250 g" },
    tags: ["music", "office", "overear"],
  }),
  product({
    externalId: "hb-kulaklik-001",
    marketplace: "HEPSIBURADA",
    name: "WH-1000XM5 Kablosuz Kulak Üstü Kulaklık",
    brand: "Sony",
    category: "kulaklik",
    price: 11899.0,
    rating: 4.7,
    reviewCount: 4210,
    inStock: true,
    specs: { anc: "Aktif ANC", battery: "30 saat", weight: "250 g" },
    tags: ["music", "office", "overear"],
  }),
  product({
    externalId: "am-kulaklik-001",
    marketplace: "AMAZON_TR",
    name: "QuietComfort Ultra Kulak Üstü Kulaklık",
    brand: "Bose",
    category: "kulaklik",
    price: 14990.0,
    rating: 4.7,
    reviewCount: 1830,
    inStock: true,
    specs: { anc: "Aktif ANC", battery: "24 saat", weight: "254 g" },
    tags: ["music", "office", "overear"],
  }),
  product({
    externalId: "ty-kulaklik-002",
    marketplace: "TRENDYOL",
    name: "Cloud III Oyuncu Kulaklığı",
    brand: "HyperX",
    category: "kulaklik",
    price: 3299.0,
    rating: 4.6,
    reviewCount: 6120,
    inStock: true,
    specs: { driver: "53 mm", mic: "Ayrılabilir mikrofon", weight: "320 g" },
    tags: ["gaming", "overear"],
  }),
  product({
    externalId: "hb-kulaklik-002",
    marketplace: "HEPSIBURADA",
    name: "Arctis Nova 7 Kablosuz Oyuncu Kulaklığı",
    brand: "SteelSeries",
    category: "kulaklik",
    price: 6790.0,
    rating: 4.5,
    reviewCount: 940,
    inStock: true,
    specs: { driver: "40 mm", battery: "38 saat", weight: "325 g" },
    tags: ["gaming", "overear"],
  }),
  product({
    externalId: "am-kulaklik-002",
    marketplace: "AMAZON_TR",
    name: "Buds3 Pro Kablosuz Kulak İçi Kulaklık",
    brand: "Samsung",
    category: "kulaklik",
    price: 5490.0,
    rating: 4.4,
    reviewCount: 2260,
    inStock: true,
    specs: { anc: "Aktif ANC", battery: "26 saat", weight: "5,4 g" },
    tags: ["music", "office", "inear"],
  }),
  product({
    externalId: "ty-kulaklik-003",
    marketplace: "TRENDYOL",
    name: "Redmi Buds 6 Kablosuz Kulak İçi Kulaklık",
    brand: "Xiaomi",
    category: "kulaklik",
    price: 1099.0,
    rating: 4.3,
    reviewCount: 15300,
    inStock: true,
    specs: { anc: "Aktif ANC", battery: "42 saat", weight: "4,9 g" },
    tags: ["music", "inear"],
  }),
  product({
    externalId: "hb-kulaklik-003",
    marketplace: "HEPSIBURADA",
    name: "Evolve2 40 Kablolu Ofis Kulaklığı",
    brand: "Jabra",
    category: "kulaklik",
    price: 4250.0,
    rating: 4.5,
    reviewCount: 310,
    inStock: true,
    specs: { mic: "Gürültü engelleyici", driver: "40 mm", weight: "175 g" },
    tags: ["office", "overear"],
  }),

  // --- laptop --------------------------------------------------------------
  product({
    externalId: "ty-laptop-001",
    marketplace: "TRENDYOL",
    name: "MacBook Air 13 M3 8GB 256GB",
    brand: "Apple",
    category: "laptop",
    price: 42999.0,
    rating: 4.8,
    reviewCount: 3260,
    inStock: true,
    specs: { cpu: "Apple M3", ram: "8 GB", weight: "1,24 kg" },
    tags: ["office", "creative", "light"],
  }),
  product({
    externalId: "hb-laptop-001",
    marketplace: "HEPSIBURADA",
    name: "MacBook Air 13 M3 8GB 256GB",
    brand: "Apple",
    category: "laptop",
    price: 41750.0,
    rating: 4.8,
    reviewCount: 1890,
    inStock: true,
    specs: { cpu: "Apple M3", ram: "8 GB", weight: "1,24 kg" },
    tags: ["office", "creative", "light"],
  }),
  product({
    externalId: "am-laptop-001",
    marketplace: "AMAZON_TR",
    name: "Nitro V15 RTX 4050 16GB 512GB",
    brand: "Acer",
    category: "laptop",
    price: 32499.0,
    rating: 4.4,
    reviewCount: 1240,
    inStock: true,
    specs: { gpu: "RTX 4050", ram: "16 GB", weight: "2,1 kg" },
    tags: ["gaming", "power"],
  }),
  product({
    externalId: "ty-laptop-002",
    marketplace: "TRENDYOL",
    name: "TUF Gaming A15 RTX 4060 16GB 1TB",
    brand: "Asus",
    category: "laptop",
    price: 44990.0,
    rating: 4.6,
    reviewCount: 2870,
    inStock: true,
    specs: { gpu: "RTX 4060", ram: "16 GB", weight: "2,2 kg" },
    tags: ["gaming", "creative", "power"],
  }),
  product({
    externalId: "hb-laptop-002",
    marketplace: "HEPSIBURADA",
    name: "IdeaPad Slim 3 Ryzen 5 16GB 512GB",
    brand: "Lenovo",
    category: "laptop",
    price: 18999.0,
    rating: 4.3,
    reviewCount: 7420,
    inStock: true,
    specs: { cpu: "Ryzen 5", ram: "16 GB", weight: "1,62 kg" },
    tags: ["office", "light"],
  }),
  product({
    externalId: "am-laptop-002",
    marketplace: "AMAZON_TR",
    name: "Vostro 3520 i5 16GB 512GB",
    brand: "Dell",
    category: "laptop",
    price: 24500.0,
    rating: 4.2,
    reviewCount: 560,
    inStock: true,
    specs: { cpu: "Intel i5", ram: "16 GB", weight: "1,79 kg" },
    tags: ["office", "light"],
  }),
  product({
    externalId: "ty-laptop-003",
    marketplace: "TRENDYOL",
    name: "ThinkPad E14 Gen 5 i7 24GB 1TB",
    brand: "Lenovo",
    category: "laptop",
    price: 38900.0,
    rating: 4.7,
    reviewCount: 210,
    inStock: true,
    specs: { cpu: "Intel i7", ram: "24 GB", weight: "1,41 kg" },
    tags: ["office", "creative", "light"],
  }),

  // --- robot süpürge -------------------------------------------------------
  product({
    externalId: "ty-robot-supurge-001",
    marketplace: "TRENDYOL",
    name: "Robot Vacuum S20 Pro Paspaslı Robot Süpürge",
    brand: "Xiaomi",
    category: "robot-supurge",
    price: 14999.0,
    rating: 4.6,
    reviewCount: 5240,
    inStock: true,
    specs: { suction: "8.000 Pa", mopping: "Paspas var", battery: "180 dk" },
    tags: ["mixed", "carpet", "mopping"],
  }),
  product({
    externalId: "hb-robot-supurge-001",
    marketplace: "HEPSIBURADA",
    name: "Robot Vacuum S20 Pro Paspaslı Robot Süpürge",
    brand: "Xiaomi",
    category: "robot-supurge",
    price: 13750.0,
    rating: 4.5,
    reviewCount: 2110,
    inStock: true,
    specs: { suction: "8.000 Pa", mopping: "Paspas var", battery: "180 dk" },
    tags: ["mixed", "carpet", "mopping"],
  }),
  product({
    externalId: "am-robot-supurge-001",
    marketplace: "AMAZON_TR",
    name: "DEEBOT N20 Pro Plus Robot Süpürge",
    brand: "Ecovacs",
    category: "robot-supurge",
    price: 21990.0,
    rating: 4.4,
    reviewCount: 780,
    inStock: true,
    specs: { suction: "8.000 Pa", mopping: "Paspas var", battery: "260 dk" },
    tags: ["mixed", "hardfloor", "mopping"],
  }),
  product({
    externalId: "ty-robot-supurge-002",
    marketplace: "TRENDYOL",
    name: "Q7 Max+ Robot Süpürge ve Paspas",
    brand: "Roborock",
    category: "robot-supurge",
    price: 27499.0,
    rating: 4.8,
    reviewCount: 1640,
    inStock: true,
    specs: { suction: "5.500 Pa", mopping: "Paspas var", battery: "180 dk" },
    tags: ["carpet", "mixed", "mopping"],
  }),
  product({
    externalId: "hb-robot-supurge-002",
    marketplace: "HEPSIBURADA",
    name: "Mi Robot Vacuum E12 Robot Süpürge",
    brand: "Xiaomi",
    category: "robot-supurge",
    price: 7499.0,
    rating: 4.2,
    reviewCount: 9800,
    inStock: true,
    specs: { suction: "4.000 Pa", mopping: "Paspas var", battery: "110 dk" },
    tags: ["hardfloor", "mixed", "mopping"],
  }),
  product({
    externalId: "am-robot-supurge-002",
    marketplace: "AMAZON_TR",
    name: "AirRobo P20 Robot Süpürge",
    brand: "AirRobo",
    category: "robot-supurge",
    price: 4299.0,
    rating: 3.9,
    reviewCount: 340,
    inStock: true,
    specs: { suction: "2.800 Pa", mopping: "Paspas yok", battery: "100 dk" },
    tags: ["hardfloor", "vacuum"],
  }),
  product({
    externalId: "ty-robot-supurge-003",
    marketplace: "TRENDYOL",
    name: "S8 MaxV Ultra Robot Süpürge",
    brand: "Roborock",
    category: "robot-supurge",
    price: 58900.0,
    rating: 4.9,
    reviewCount: 120,
    inStock: false,
    specs: { suction: "10.000 Pa", mopping: "Paspas var", battery: "180 dk" },
    tags: ["carpet", "mixed", "mopping"],
  }),
];

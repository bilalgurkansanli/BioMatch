import type { CategoryPlan } from "@/lib/chat/plan";

import { afterResponse } from "./after-response";

import { CATALOG, type CatalogProduct } from "./catalog";
import {
  persistToProductCache,
  readSearchCache,
  writeSearchCache,
} from "./cache";
import { matchAkakceFilter, type FilterMatch } from "./akakce-filter";
import { readProfile, writeProfile } from "./category-profile";
import { buildSearchQuery, cacheKey } from "./query";
import {
  dominantCategorySlug,
  fetchAkakceCategory,
  fetchAkakceFilters,
  generalizeSlug,
  isUsableCategorySlug,
} from "./scrapers/akakce";
import { inferTags, matchesCategory } from "./scrapers/parse";
import { safeProductUrl } from "./scrapers/safe-url";
import {
  activeScrapers,
  isScrapingEnabled,
  searchAllMarketplaces,
  type ScrapedProduct,
} from "./scrapers";
import { MIN_RECOMMENDATIONS } from "@/lib/recommendation/score";
import type { Marketplace } from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * Ürün getirme orkestrasyonu
 * ---------------------------------------------------------------------------
 * Sıra:
 *
 *   1. Sorgu önbelleği  — varsa hiç ağa çıkma
 *   2. Canlı scraping   — etkin pazaryerlerinde paralel arama
 *   3. Mock katalog     — hepsi başarısızsa uygulama yine de çalışsın
 *
 * Ardından bütçe ve tercih filtreleri, gerekirse gevşetilerek uygulanır.
 * ---------------------------------------------------------------------------
 */

export interface ProductQuery {
  /** Kategori planı: etiket, arama terimi, anahtar kelimeler, sorular. */
  plan: CategoryPlan;
  budgetMin?: number | null;
  budgetMax?: number | null;
  /** Plan sorularının cevapları: { usage: "gaming", connection: "wireless" } */
  preferences?: Record<string, string>;
  /**
   * Kaç EK arama sayfasının çekileceği. 0 = yalnızca ilk sayfa (varsayılan).
   * Kullanıcı daha fazla ürün istediğinde yükseltilir.
   */
  searchDepth?: number;
  /**
   * Bu çağrının scraping için harcayabileceği süre (ms).
   *
   * Aynı tur içinde ikinci kez çağrıldığında (havuz derinleştirme) verilir:
   * her çağrı kendi tam bütçesini açsaydı bir tur iki bütçe kadar sürerdi ve
   * belgelenen 14 sn'lik sınır sessizce 28 sn olurdu.
   */
  budgetMs?: number;
}

export interface ProductQueryResult {
  products: CatalogProduct[];
  /** Filtrenin gevşetilip gevşetilmediği. */
  relaxed: "none" | "preferences" | "budget";
  /** Verinin nereden geldiği — kullanıcıya şeffaflık için. */
  source: "live" | "cache" | "mock";
  /**
   * Bu turda GERÇEKTEN ürün döndüren pazaryerleri.
   *
   * Kullanıcıya söylenmesi şart: üç mağazaya bakıp "en ucuz bu" demek,
   * bakmadığımız mağazalarda daha ucuzu olmadığını iddia etmek olur.
   * Doğru cümle "baktığım şu mağazalar içinde en ucuzu" — ve hangileri
   * olduğunu bilmeden o cümle kurulamaz.
   */
  marketplaces: Marketplace[];
  /** Başarısız olan pazaryerleri; loglanır, kullanıcıya gösterilmez. */
  failures: { marketplace: Marketplace; error: string }[];
}

/**
 * Tüm ürün aramaları için toplam süre bütçesi.
 *
 * 14 sn. Bu değer bir kez 12'den 6'ya İNDİRİLDİ (doğrudan pazaryeri
 * scraper'ları sağlıklıyken 1,3–2,4 sn'de yanıt veriyordu; 12 sn yalnızca
 * yavaşlatma tuzağına düşünce doluyordu ve her turu boşuna bekletiyordu).
 * Akakçe'ye geçişle birlikte tablo değişti:
 *
 *   soğuk sorgu  ~10,6 sn   (Firecrawl sayfayı kendi tarafında render ediyor)
 *   önbellekli    ~1,1 sn   (Firecrawl `maxAge` isabeti — ölçüm 2026-07-28)
 *
 * 6 sn'de kalsaydı HER YENİ kategori zaman aşımına uğrar, uygulama yedek
 * kaynaklara düşer ve canlı fiyat vaadi yalnızca daha önce sorulmuş
 * kategorilerde tutulurdu.
 *
 * 14 sn'DEN 20 sn'YE ÇIKARILDI. 14 sn, Akakçe'nin iki denemesine (13+5=18 sn)
 * yer bırakmıyordu; ilk deneme 9 sn'de kesiliyor, o da soğuk çekimin 10,6
 * sn'sinin altında kaldığı için yeni kategoriler hep düşüyordu. Sonuç devre
 * kesicinin açılması ve görselleri eksik olan eski scraper'lara geçilmesiydi.
 *
 * Üst sınır rotanın `maxDuration` değeri (30 sn): 20 sn scraping + Claude
 * çağrıları + veritabanı yazımı buraya sığıyor.
 *
 * Bekleme yalnızca İLK sorguda: hem Firecrawl'un hem uygulamanın önbelleği
 * 6 saat, yani aynı kategorinin sonraki her sorgusu ~1 sn.
 */
export const SCRAPE_BUDGET_MS = 20_000;

/**
 * Havuz derinleştirme çağrısına bırakılan en az süre.
 *
 * Kalan bütçe bunun altına düşerse genişletme zaten anlamlı bir sonuç
 * döndüremez; yine de tek bir önbellek okuması için yeterli zaman kalsın.
 */
export const MIN_EXPANSION_BUDGET_MS = 1_500;

/**
 * Çekilecek en fazla EK sayfa sayısı.
 *
 * 2 = toplam 3 sayfa. Ölçüm: "oyuncu kablosuz mouse" için 3 sayfa 111 benzersiz
 * ürün veriyor; bu, 5'er 5'er gösterildiğinde ~20 tur demek — kimsenin bir
 * sohbette geçmeyeceği bir derinlik. Daha fazlası pazaryerine boşuna yük.
 */
export const MAX_SEARCH_DEPTH = 2;

/** Üst bütçeye tanınan tolerans (bkz. conversation.ts — kullanıcıya bildirilir). */
const BUDGET_TOLERANCE = 0.1;

/**
 * Bütçe TABANI: "5.000 TL" diyen kullanıcıya 2.000 TL'lik ürün gösterilmez.
 *
 * Kullanıcı bir rakam söylediğinde çoğunlukla bir TAVAN değil bir HEDEF
 * bildiriyor — "5.000 TL" demek "bu civarda bir şey" demek. Eski davranışta
 * bütçe yalnızca üst sınırdı ve skorlama ucuzu ödüllendirdiği için 5.000 TL
 * diyen kullanıcıya 1.779 TL'lik kulaklık öneriliyordu (gözlemlendi
 * 2026-07-28). Kullanıcının bakış açısından bu, bütçesinin duyulmaması.
 *
 * Taban ORANSAL: %20 aşağısı. 5.000 -> 4.000, 10.000 -> 8.000, 1.000 -> 800.
 *
 * Küçük bütçelerde band genişler. 100 TL'de %20 yalnızca 80–120 TL demek;
 * o aralıkta ürün bulmak zor ve kullanıcı zaten kesin bir rakam kastetmiyor.
 * Eşiğin altında %30 kullanılır: 100 -> 70.
 *
 * Taban ZORUNLU DEĞİL: yeterli aday bırakmıyorsa uygulanmaz (bkz.
 * `fetchProducts`). Az ürün göstermek, bütçeyi duymamaktan iyidir ama hiç
 * ürün göstermemekten kötüdür.
 */
const BUDGET_FLOOR_RATIO = 0.8;
const SMALL_BUDGET_THRESHOLD = 500;
const SMALL_BUDGET_FLOOR_RATIO = 0.7;

function budgetFloor(budgetMax: number | null | undefined): number | null {
  if (typeof budgetMax !== "number" || budgetMax <= 0) return null;

  const ratio =
    budgetMax < SMALL_BUDGET_THRESHOLD
      ? SMALL_BUDGET_FLOOR_RATIO
      : BUDGET_FLOOR_RATIO;

  return budgetMax * ratio;
}

/**
 * Kategori anahtar kelimelerinin geçirmesi gereken en az oran.
 *
 * Altına düşerse anahtar kelimeler güvenilmez sayılır ve süzgeç yok sayılır
 * (bkz. `buildPool` — emniyet subabı). %20 bilinçli olarak düşük: süzgecin
 * gerçekten çalıştığı durumlarda (mouse araması mouse pad getiriyor) eleme
 * oranı bunun çok üstüne çıkmaz; %80'i eleyen bir süzgeç ayıklamıyor,
 * kategoriyi ıskalıyordur.
 */
const MIN_KEYWORD_KEEP_RATIO = 0.2;

// ---------------------------------------------------------------------------
// Normalleştirme
// ---------------------------------------------------------------------------

/**
 * Çekilmiş ham ürünü uygulama genelinde kullanılan tipe çevirir.
 *
 * ADRESİ GÜVENLİ DEĞİLSE `null` DÖNER ve ürün havuza hiç girmez
 * (bkz. `safeProductUrl`). Kontrolün BURADA olması bilinçli: her scraper'a
 * ayrı ayrı konsaydı, yarın eklenecek bir kaynak onu sessizce atlayabilirdi.
 * Burası ise dışarıdan gelen her ürünün geçmek ZORUNDA olduğu tek kapı.
 */
function normalize(
  scraped: ScrapedProduct,
  category: string,
): CatalogProduct | null {
  const productUrl = safeProductUrl(scraped.productUrl, scraped.marketplace);

  if (!productUrl) {
    /**
     * Sessiz düşürme YOK: bu satır ya bir scraper hatasını ya da kaynaktaki
     * beklenmedik bir bağlantıyı gösteriyor. İkisini de logdan görebilmek
     * gerekiyor; ürün sayısının sebepsiz azalması teşhisi en zor arıza türü.
     */
    console.warn(
      `[normalize] Güvenli olmayan ürün adresi düşürüldü ` +
        `(${scraped.marketplace}): ${String(scraped.productUrl).slice(0, 120)}`,
    );
    return null;
  }

  return {
    externalId: scraped.externalId,
    marketplace: scraped.marketplace,
    name: scraped.name,
    brand: scraped.brand,
    category,
    price: scraped.price,
    rating: scraped.rating,
    reviewCount: scraped.reviewCount,
    sellerCount: scraped.sellerCount,
    // Arama sonuçlarında yalnızca satıştaki ürünler listelenir.
    inStock: true,
    /**
     * Fiyatın okunduğu an. Ürün önbelleğe bu damgayla giriyor, yani sonraki
     * isabetlerde de gerçek okuma anını taşımaya devam ediyor
     * (bkz. lib/products/catalog.ts, `fetchedAt`).
     */
    fetchedAt: new Date().toISOString(),
    imageUrl: scraped.imageUrl ?? `/products/${category}.svg`,
    // Doğrulanmış ve normalleştirilmiş hâli; ham değer değil.
    productUrl,
    // Teknik özellikler ürün sayfasında; arama sonucundan güvenilir çıkarılamaz.
    specs: {},
    tags: inferTags(category, scraped.name),
  };
}

// ---------------------------------------------------------------------------
// Filtreler
// ---------------------------------------------------------------------------

function matchesBudget(
  product: CatalogProduct,
  min: number | null | undefined,
  max: number | null | undefined,
): boolean {
  if (typeof min === "number" && product.price < min) return false;
  if (typeof max === "number" && product.price > max * (1 + BUDGET_TOLERANCE)) {
    return false;
  }
  return true;
}

/**
 * Tercih filtresi.
 *
 * Kilit kural: bir ürünün o BOYUTTA hiç etiketi yoksa eşleşme sayılır.
 * Etiketler ürün başlığından çıkarılır ve başlık her özelliği yazmaz —
 * "bilinmiyor" ile "uyuşmuyor" aynı şey değildir. Katı davranmak, canlı
 * veride sonuçların çoğunu haksız yere elerdi.
 */
function matchesPreferences(
  product: CatalogProduct,
  preferences: Record<string, string>,
  plan: CategoryPlan,
): boolean {
  for (const [questionId, wanted] of Object.entries(preferences)) {
    if (!wanted || wanted === "any") continue;

    const question = plan.questions.find((q) => q.id === questionId);
    if (!question) continue;

    const dimensionValues = question.options
      .map((option) => option.value)
      .filter((value) => value !== "any");

    const productValues = product.tags.filter((tag) =>
      dimensionValues.includes(tag),
    );

    // Bu boyutta bilgi yok -> eleme.
    if (productValues.length === 0) continue;

    if (!productValues.includes(wanted)) return false;
  }

  return true;
}

// ---------------------------------------------------------------------------
// Akakçe kategori yolu
// ---------------------------------------------------------------------------

interface CategoryRoute {
  slug: string;
  filter: FilterMatch | null;
}

/**
 * FİYAT BANDI KALDIRILDI (2026-07-30).
 *
 * Bütçe bir dönem Akakçe'ye URL'den de geçiriliyordu
 * (`/mouse.html/1600-2200tl`) ve gerekçesi sağlamdı: banda girmeyen ürün hiç
 * çekilmiyor, gelen 32 ürünün tamamı bütçe içinde oluyordu.
 *
 * Bugün o yol Akakçe'nin robots.txt'inde yasaklı (`Disallow: /*tl$`), yani
 * istek hiç gönderilmiyor. Sonucu SESSİZ bir bozulmaydı: bütçeli her arama
 * kategori sayfasını okuyamıyor, "0 ürün" görüp aramaya geri düşüyor ve
 * kategori filtresinin sağladığı doğruluğu tamamen kaybediyordu — üstelik
 * boşa giden bir çekim bedeliyle (ölçüldü 2026-07-30).
 *
 * Bütçe süzgeci kendi kodumuzda zaten var (bkz. `matchesBudget` ve aşağıdaki
 * bütçe tabanı merdiveni); kaybettiğimiz tek şey havuzun bütçeye önceden
 * daraltılmasıydı.
 */

/**
 * Bu arama kategori sayfasından yapılabilir mi, yapılırsa hangi filtreyle?
 *
 * Kategori sayfası tercih ediliyor çünkü filtre orada Akakçe'nin KENDİ
 * sınıflandırmasına dayanıyor: `/kulaklik/kulak-ici-kulaklik.html` isteyince
 * kulak üstü ürün gelmesi mümkün değil (ölçüldü 2026-07-29: 32/32 doğru).
 * Başlık okumaya dayalı her filtre bundan zayıf ve bu, "ofis klavyesi seçene
 * oyuncu klavyesi gösterme" kuralının en sağlam katmanı.
 *
 * Slug yoksa `null` döner ve akış aramaya düşer — slug o aramanın sonucundan
 * öğrenilir, yani ilk arama bedelini bir kez ödüyoruz.
 */
async function resolveRoute(
  plan: CategoryPlan,
  preferences: Record<string, string>,
): Promise<CategoryRoute | null> {
  const profile = await readProfile(plan.key);
  if (!profile.akakceSlug) return null;

  /**
   * KAYITLI YOL AKLA YATKIN MI?
   *
   * Okurken de doğrulanması şart, çünkü hasar zaten yazılmış durumda: 14
   * kategori profilinin 6'sında yol olarak `tr` ya da `dp` duruyordu — ikisi de
   * Akakçe'ye ait değil, yedek pazaryerlerinin adreslerinden sızmıştı (bkz.
   * scrapers/akakce.ts, `dominantCategorySlug`). Yazma tarafını düzeltmek
   * yalnızca yeni hasarı önler; var olan satırlar sonsuza kadar 404 üretmeye
   * devam ederdi.
   *
   * Kayıt SİLİNİR, yok sayılmaz: bu tur aramaya düşünce doğru yol yeniden
   * öğrenilecek. Yok saymak yeterli olsaydı bile, bozuk satırı bırakmak bir
   * sonraki okuyucuyu aynı tuzağa çağırırdı.
   */
  if (!isUsableCategorySlug(profile.akakceSlug)) {
    console.warn(
      `[route] Kayıtlı Akakçe yolu geçersiz ("${profile.akakceSlug}"), ` +
        `siliniyor: ${plan.key}`,
    );

    afterResponse(() =>
      writeProfile(plan.key, { akakceSlug: null, akakceFilters: null }),
    );

    return null;
  }

  const slug = profile.akakceSlug;

  /**
   * Sözlük yoksa ya da bayatladıysa YENİLEME ARKA PLANA atılır; bu tur
   * filtresiz devam eder.
   *
   * Turun İÇİNDE çekmek denendi ve yanlıştı: kategori sayfası soğukken ~10,6
   * sn sürüyor, tur bütçesi ise 14 sn ve o bütçe zaten ürünleri çekmek için
   * ayrılmış. Sonuç, sözlüğün her seferinde zaman aşımına uğrayıp sessizce boş
   * dönmesiydi — yani filtre hiç devreye girmiyordu (gözlemlendi 2026-07-29).
   *
   * Arka plana alınca iş bir kez ve rahat bir süreyle yapılıyor, 30 gün
   * yaşıyor. Bedeli yalnızca ilk aramanın filtresiz olması; ikinci aramadan
   * itibaren filtre kesin çalışıyor.
   */
  /**
   * BOŞ dizi de "yok" sayılır.
   *
   * Boş dizi truthy olduğu için `!profile.akakceFilters` onu yakalamıyordu:
   * hatalı bir çekimden kalan `[]` kaydı "taze sözlük var" gibi görünüp
   * yenilemeyi sonsuza dek engelliyordu. Filtre bir daha hiç devreye girmezdi
   * ve tek belirtisi sessizlik olurdu (gözlemlendi 2026-07-29).
   */
  const groups = profile.akakceFilters?.length ? profile.akakceFilters : null;

  if (!groups || profile.filtersStale) {
    afterResponse(() => refreshFilters(plan.key, slug));
  }

  const filter = groups ? matchAkakceFilter(plan, preferences, groups) : null;

  return { slug, filter };
}

/**
 * Filtre sözlüğünü yanıt gönderildikten SONRA tazeler.
 *
 * Kendi zaman aşımını kullanır: kullanıcı beklemediği için acele etmesine
 * gerek yok ve bu iş kategori başına 30 günde bir yapılıyor.
 */
async function refreshFilters(key: string, slug: string): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FILTER_FETCH_BUDGET_MS);

  try {
    const groups = await fetchAkakceFilters(slug, controller.signal);
    if (groups.length === 0) return;

    await writeProfile(key, { akakceFilters: groups, filtersFresh: true });
    console.info(`[route] Filtre sözlüğü yenilendi: ${key} (${groups.length} grup)`);
  } catch (cause) {
    /**
     * Başarısızlık SESSİZ GEÇMEZ ama akışı da bozmaz: sözlük yoksa filtre
     * uygulanmıyor, yani en güçlü doğruluk katmanı kapalı kalıyor. Bunu ancak
     * logda görebiliriz.
     */
    console.warn(
      `[route] Filtre sözlüğü yenilenemedi (${key}).`,
      cause instanceof Error ? cause.message : cause,
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Arka plan sözlük çekimine tanınan süre.
 *
 * Tur bütçesinden (14 sn) UZUN olması kasıtlı: kullanıcı beklemiyor ve soğuk
 * kategori sayfası ölçülen en kötü durumda ~13 sn sürüyor.
 */
const FILTER_FETCH_BUDGET_MS = 25_000;

/** Kategori sayfasını çeker; sonucu `searchAllMarketplaces` biçimine uydurur. */
async function fetchCategoryRoute(
  route: CategoryRoute,
  signal: AbortSignal,
  page: number,
): Promise<
  {
    marketplace: Marketplace;
    products: ScrapedProduct[];
    durationMs: number;
    error?: string;
  }[]
> {
  const startedAt = Date.now();

  try {
    const products = await fetchAkakceCategory(
      route.slug,
      route.filter?.urlForm ?? null,
      signal,
      page,
    );

    return [
      { marketplace: "AKAKCE", products, durationMs: Date.now() - startedAt },
    ];
  } catch (cause) {
    return [
      {
        marketplace: "AKAKCE",
        products: [],
        durationMs: Date.now() - startedAt,
        error: cause instanceof Error ? cause.message : String(cause),
      },
    ];
  }
}

// ---------------------------------------------------------------------------
// Havuz oluşturma
// ---------------------------------------------------------------------------

/**
 * Kategoriye ait aday ürün havuzunu döndürür: önbellek -> canlı -> mock.
 */
async function buildPool(
  plan: CategoryPlan,
  preferences: Record<string, string>,
  searchDepth: number,
  budgetMs: number,
): Promise<
  Pick<ProductQueryResult, "products" | "source" | "failures" | "marketplaces">
> {
  /**
   * Etkin kaynakların HEPSİ sade sorgu istiyorsa tercihler sorguya eklenmez.
   *
   * "Hepsi" şartı bilinçli: karışık bir kümede sade sorgu, pazaryeri
   * scraper'larının ilk eleme katmanını kaybettirirdi. Pratikte küme zaten tek
   * tip oluyor (bkz. `activeScrapers`), ama yedeğe düşüldüğünde doğru davranış
   * kendiliğinden geri gelsin.
   */
  const plainQuery = activeScrapers().every(
    (scraper) => scraper.queryStyle === "plain",
  );

  const searchQuery = buildSearchQuery(plan, preferences, plainQuery);

  /**
   * Çekilecek sayfalar. Sayfalama, havuzu derinleştirmenin ölçülmüş en etkili
   * yolu: "oyuncu kablosuz mouse" için 3 sayfa 111 benzersiz ürün veriyor ve
   * sayfalar arası çakışma yalnızca 3. Karşılaştırma için aynı ürünü farklı
   * kelimelerle aramak ("gaming mouse") neredeyse hiç yeni sonuç getirmedi —
   * pazaryeri arama motoru eşanlamlıları zaten aynı kümeye indiriyor.
   */
  const pages = Array.from({ length: searchDepth + 1 }, (_, index) => index + 1);

  /**
   * Mock katalog yalnızca küratörlü dört kategoriyi kapsar. Kullanıcı başka
   * bir ürün aradıysa yedek havuz boştur — bu doğru davranış: uydurma ürün
   * göstermektense "bulamadım" demek gerekir.
   */
  const mockPool = CATALOG.filter((product) => product.category === plan.key);

  if (!isScrapingEnabled()) {
    return {
      products: mockPool,
      source: "mock",
      failures: [],
      marketplaces: [...new Set(mockPool.map((product) => product.marketplace))],
    };
  }

  /**
   * Zaman bütçesi TÜM sorgular için ortaktır — genişletme, sohbeti bekletme
   * sınırını değiştirmez. Bütçe biterse elde kalan sorguların sonucuyla
   * devam edilir; yarım havuz, boş havuzdan iyidir.
   *
   * Pratikte pahalı olmamasının sebebi: genişletme turunda birincil sorgu
   * zaten önbellekte olur, yalnızca yeni ifade ağa çıkar.
   */
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), budgetMs);

  /**
   * Kategori yolu yalnızca Akakçe tek başınayken kullanılabilir: bu yol
   * `searchAllMarketplaces`'i tamamen atlıyor, yani başka bir kaynak etkinken
   * onu sessizce devre dışı bırakırdı.
   */
  const route = plainQuery ? await resolveRoute(plan, preferences) : null;

  if (route) {
    console.info(
      `[route] Akakçe kategorisi "${route.slug}"` +
        (route.filter
          ? ` + filtre "${route.filter.urlForm}" (${route.filter.group}: ${route.filter.label})`
          : " (filtresiz)"),
    );
  }

  const products: CatalogProduct[] = [];
  const failures: ProductQueryResult["failures"] = [];
  let liveQueries = 0;
  /**
   * Bu turda bozuk yol kaydı silindi mi?
   *
   * Öğrenme bloğunu açması için gerekiyor: kayıt silindiği anda elimizde zaten
   * doğru yolu taşıyan taze bir Akakçe arama sonucu var. Bunu kullanmazsak
   * kategori bir tur daha yolsuz kalır ve kullanıcı filtresiz bir liste görür.
   */
  let routeCleared = false;

  try {
    for (const page of pages) {
      /**
       * Anahtar rotayı DA içermeli: filtreli ve filtresiz sonuç kümeleri
       * farklı. Aynı anahtarı paylaşsalardı "kulak içi" seçen kullanıcı,
       * filtresiz turdan kalmış önbelleği okuyup kulak üstü ürün görürdü.
       */
      const key = cacheKey(
        plan.key,
        route ? `cat:${route.slug}/${route.filter?.urlForm ?? ""}` : searchQuery,
        page,
      );

      const cached = await readSearchCache(key);
      if (cached) {
        products.push(...cached);
        continue;
      }

      let results = route
        ? await fetchCategoryRoute(route, controller.signal, page)
        : await searchAllMarketplaces(searchQuery, controller.signal, page);

      /**
       * Kategori yolu boş döndüyse ARAMAYA geri düşülür.
       *
       * Yol iki tahmine dayanıyor: slug'ın doğru olduğu (ürün URL'lerinden
       * çıkarıldı, sonra genelleştirildi) ve o adresin var olduğu. İkisi de
       * yanılabilir — genelleştirilmiş yol Akakçe'de bulunmayabilir ve 404
       * döner. Yedek olmasaydı kullanıcı, var olmayan bir adres yüzünden "ürün
       * bulunamadı" görürdü; hata bizim tahminimizde ama fatura onun.
       *
       * Yalnızca ilk sayfada denenir: sonraki sayfalar zaten ek derinlik,
       * onlar için ikinci bir tur açmak bütçeyi yakar.
       */
      if (route && page === 1 && results.every((r) => r.products.length === 0)) {
        console.warn(
          `[route] Kategori yolu sonuç vermedi (${route.slug}), aramaya dönülüyor.`,
        );

        /**
         * Sayfa YOKSA (404) yol kaydı silinir.
         *
         * Aksi hâlde her arama aynı var olmayan adrese gidip aynı bedeli
         * ödüyor: bir Firecrawl çağrısı, tekrar denemesi ve saniyeler.
         * Ölçülen sonuç buydu — `mouse` kategorisi her turda 404 alıyor,
         * bütçenin bir kısmı yanıyor, üst üste birkaç turda devre kesici
         * açılıyor ve uygulama görselleri eksik yedek scraper'lara düşüyordu.
         *
         * Yalnızca 404'te siliniyor, "sonuç boş" durumunda DEĞİL: geçici bir
         * çekim arızası ya da fiyat bandına ürün girmemesi de boş liste
         * üretebiliyor ve bunlar sağlam bir yolu silmek için sebep değil.
         */
        const notFound = results.some((result) => result.error?.includes("404"));

        if (notFound) {
          console.warn(
            `[route] "${route.slug}" adresi Akakçe'de yok; kayıt siliniyor ` +
              `ve yol yeniden öğrenilecek.`,
          );

          afterResponse(() =>
            writeProfile(plan.key, { akakceSlug: null, akakceFilters: null }),
          );

          routeCleared = true;
        }

        results = await searchAllMarketplaces(searchQuery, controller.signal, page);
      }

      for (const result of results) {
        console.info(
          `[scrape] ${result.marketplace} q="${searchQuery}" s${page} ` +
            `${result.products.length} ürün ${result.durationMs}ms` +
            (result.error ? ` hata="${result.error}"` : ""),
        );

        if (result.error) {
          failures.push({
            marketplace: result.marketplace,
            error: result.error,
          });
        }
      }

      const scrapedAll = results.flatMap((result) => result.products);

      /**
       * Kategori yolunu ÖĞREN: arama sonucundaki ürün URL'lerinin ilk parçası
       * Akakçe'nin kategori yolu ("/klavye/en-ucuz-...").
       *
       * Fazladan istek yok — zaten yaptığımız aramanın çıktısından okunuyor.
       * Bir sonraki arama artık kategori sayfasına gidebilir ve filtre
       * uygulayabilir.
       */
      if ((!route || routeCleared) && scrapedAll.length > 0) {
        const dominant = dominantCategorySlug(scrapedAll);

        if (dominant) {
          const slug = generalizeSlug(dominant, plan.searchTerm);

          /**
           * Genelleştirme SONRASI da doğrulanır: `generalizeSlug` yolu
           * kısaltabiliyor ve kısalttığı şey kullanıcının arama terimi.
           * "TR" ya da "PS" gibi iki harfli bir terim, buradan geçerse
           * kategoriyi yeniden zehirlerdi.
           */
          if (isUsableCategorySlug(slug)) {
            console.info(
              `[route] Kategori yolu öğrenildi: ${plan.key} -> ${slug}` +
                (slug === dominant ? "" : ` (çoğunluk "${dominant}" genelleştirildi)`),
            );
            afterResponse(() => writeProfile(plan.key, { akakceSlug: slug }));
          } else {
            console.warn(
              `[route] Öğrenilen yol geçersiz göründü ("${slug}"), yazılmadı.`,
            );
          }
        }
      }

      // Arama motoru alakasız ürün getirebilir (mouse pad, kılıf, çanta).
      const strict = scrapedAll.filter((scraped) =>
        matchesCategory(plan.keywords, scraped.name),
      );

      /**
       * EMNİYET SUBABI: anahtar kelimeler havuzun neredeyse tamamını eliyorsa
       * onlara güvenilmez.
       *
       * Anahtar kelimeler LLM üretimi ve her koşuda değişiyor. Bir koşuda
       * `["gözlük", "deniz", "yüzme"]` gelirken diğerinde `["deniz gözlüğü",
       * "yüzme", "dalış"]` geliyor; ikincisi çok kelimeli olduğu için 32
       * üründen 31'ini eliyor ve kullanıcı tek ürün görüyor (gözlemlendi
       * 2026-07-28). Prompt'u düzeltmek yardımcı olur ama garanti değildir —
       * modelin her seferinde uyacağını varsaymak, hatayı tekrar davet etmek.
       *
       * Subap açıldığında yalnızca aksesuar tuzakları elenir; asıl alaka
       * kararını seçim katmanı zaten veriyor (bkz. lib/chat/select.ts).
       */
      const keywordsUsable =
        scrapedAll.length === 0 ||
        strict.length >= scrapedAll.length * MIN_KEYWORD_KEEP_RATIO;

      const kept = keywordsUsable
        ? strict
        : scrapedAll.filter((scraped) => matchesCategory([], scraped.name));

      /**
       * `filter(Boolean)` DEĞİL tip korumalı süzgeç: adresi güvenli olmayan
       * ürünler `null` dönüyor ve havuza girmemeleri gerekiyor.
       */
      const fresh = kept
        .map((scraped) => normalize(scraped, plan.key))
        .filter((product): product is CatalogProduct => product !== null);

      /**
       * Süzgecin ne kadar elediği AYRICA loglanır. Yukarıdaki satır kaynağın
       * kaç ürün döndürdüğünü söylüyor, bu satır elimizde kaç tanesinin
       * kaldığını — ikisi arasındaki fark sessizce kaybolduğunda "kaynak az
       * ürün verdi" ile "anahtar kelimelerimiz yanlış" ayırt edilemiyor.
       */
      if (scrapedAll.length !== fresh.length || !keywordsUsable) {
        console.info(
          `[scrape] kategori süzgeci: ${scrapedAll.length} -> ${fresh.length}` +
            (keywordsUsable ? "" : " (SUBAP AÇILDI — anahtar kelimeler elendi)") +
            ` (anahtar kelimeler: ${plan.keywords.join(", ") || "yok"})`,
        );
      }

      if (fresh.length === 0) continue;

      liveQueries += 1;
      products.push(...fresh);

      writeSearchCache(key, fresh);

      // Kalıcı kayıt yanıtı bekletmemeli; yanıt gönderildikten sonra çalışır.
      afterResponse(() => persistToProductCache(fresh));
    }
  } catch (cause) {
    console.error("[scrape] Beklenmeyen hata.", cause);
  } finally {
    clearTimeout(timer);
  }

  /**
   * CANLI ÇEKİM BAŞARISIZSA MOCK'A DÜŞÜLMEZ.
   *
   * Eskiden düşülüyordu ve sonucu kötüydü: kullanıcıya uydurma ürünler GERÇEK
   * tavsiye gibi sunuluyordu — sahte fiyat, sahte puan ("4,6 — 9,3 B yorum"),
   * yanlış pazaryeri adı ve tıklanabilir "İncele" bağlantısı. Akakçe puan
   * döndürmüyor bile; ekrandaki puanlar hiçbir yerde var olmayan sayılardı
   * (gözlemlendi 2026-07-29).
   *
   * Boş dönmek doğru davranış: çağıran taraf zaten "kaynaklara ulaşılamadı"
   * mesajını üretebiliyor (bkz. app/api/chat/route.ts, `sourcesFailed`).
   * "Şu an ulaşamadım" demek, uydurma bir listeden sonsuz kez iyidir.
   *
   * Mock katalog YALNIZCA scraping bilerek kapatıldığında kullanılıyor
   * (yukarıdaki `isScrapingEnabled` dalı) — o bir geliştirme tercihi, arıza
   * değil.
   */
  if (products.length === 0) {
    return { products: [], source: "live", failures, marketplaces: [] };
  }

  return {
    products,
    source: liveQueries > 0 ? "live" : "cache",
    failures,
    // Ürün DÖNDÜREN pazaryerleri; hata verenler listeye girmez.
    marketplaces: [...new Set(products.map((product) => product.marketplace))],
  };
}

// ---------------------------------------------------------------------------
// Giriş noktası
// ---------------------------------------------------------------------------

/**
 * Sorguya uyan ürünleri getirir.
 *
 * Filtre gevşetme: katı filtre hiç sonuç bırakmazsa önce tercihler, sonra
 * bütçe gevşetilir. Boş liste dönmektense "tam uyan yok, en yakınları bunlar"
 * demek daha faydalıdır.
 */
export async function fetchProducts(
  query: ProductQuery,
): Promise<ProductQueryResult> {
  const preferences = query.preferences ?? {};
  const pool = await buildPool(
    query.plan,
    preferences,
    query.searchDepth ?? 0,
    query.budgetMs ?? SCRAPE_BUDGET_MS,
  );

  const available = pool.products.filter((product) => product.inStock);

  const strict = available.filter(
    (product) =>
      matchesBudget(product, query.budgetMin, query.budgetMax) &&
      matchesPreferences(product, preferences, query.plan),
  );

  /**
   * Bütçe tabanı EN ÖNCE denenir, ama yeterli aday bırakırsa uygulanır.
   *
   * Kullanıcı zaten bir alt sınır söylediyse (`budgetMin`) ona dokunulmaz —
   * onun verdiği sayı bizim tahminimizden iyidir.
   */
  const floor = query.budgetMin === null ? budgetFloor(query.budgetMax) : null;

  /**
   * Dardan genişe basamaklar. İlk basamak en sadık, son basamak en toleranslı.
   */
  const ladder: { products: CatalogProduct[]; relaxed: ProductQueryResult["relaxed"] }[] = [
    {
      products: floor === null ? [] : strict.filter((p) => p.price >= floor),
      relaxed: "none",
    },
    { products: strict, relaxed: "none" },
    // 1. gevşetme: tercihleri yok say, bütçeye sadık kal.
    {
      products: available.filter((product) =>
        matchesBudget(product, query.budgetMin, query.budgetMax),
      ),
      relaxed: "preferences",
    },
    // 2. gevşetme: bütçeyi de yok say.
    { products: available, relaxed: "budget" },
  ];

  /**
   * İlk YETERLİ basamak seçilir, ilk DOLU basamak değil.
   *
   * Eskiden `strict.length > 0` görülür görülmez dönülüyordu; elde 2 ürün
   * varken merdivenin geri kalanı hiç denenmiyor ve kullanıcı, havuzda daha
   * fazlası dururken 2 ürünlük liste görüyordu (gözlemlendi 2026-07-29).
   * Oysa vaat `MIN_RECOMMENDATIONS` (3) — "en az üç" demek, "iki de olur"
   * demek değil.
   */
  const enough = ladder.find(
    (step) => step.products.length >= MIN_RECOMMENDATIONS,
  );
  if (enough) return { ...pool, ...enough };

  /**
   * Hiçbir basamak üçe ulaşmıyorsa havuzda gerçekten o kadar ürün YOK. Bu
   * durumda en GENİŞ dolu basamak verilir — uydurma ürünle tamamlanmaz.
   *
   * Gevşetme kullanıcıya bildiriliyor (bkz. `recommendationMessage`): bütçe
   * dışına çıkıldıysa bunu söylemek şart, sessizce yapmak kullanıcının
   * bütçesini duymamak olur.
   */
  const widest = [...ladder].reverse().find((step) => step.products.length > 0);

  return widest
    ? { ...pool, ...widest }
    : { ...pool, products: [], relaxed: "none" };
}

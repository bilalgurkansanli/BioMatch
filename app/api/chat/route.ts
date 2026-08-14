import { NextResponse } from "next/server";
import { z } from "zod";

import {
  answeredQuestionMessage,
  applyRefinement,
  applyUnderstanding,
  categoryPrompt,
  cheaperThreshold,
  disallowedMessage,
  foreignLanguageMessage,
  isResetRequest,
  aboutMessage,
  messageQuotaExhaustedMessage,
  offTopicMessage,
  pendingQuestion,
  productFilters,
  questionMessage,
  quotaExhaustedMessage,
  recommendationMessage,
  resetState,
  skipsShownProducts,
  stageFor,
  type ConversationState,
  type Refinement,
} from "@/lib/chat/conversation";
import { answerProductQuestion } from "@/lib/chat/answer";
import { HISTORY_TURNS } from "@/lib/chat/history";
import { buildCategoryPlan, type CategoryPlan } from "@/lib/chat/plan";
import {
  inferAnswers,
  inferredNote,
  type InferredAnswer,
} from "@/lib/chat/prefill";
import { toCategoryKey } from "@/lib/chat/safety";
import {
  consumeQuota,
  isExhausted,
  quotaIdentity,
  readQuota,
  refundQuota,
} from "@/lib/chat/quota";
import { selectProducts } from "@/lib/chat/select";
import { getChatStore } from "@/lib/chat/session-store";
import { streamChatTurn } from "@/lib/chat/stream";
import { ABOUT_GRANT, limitsFor, messageLimitsFor } from "@/lib/chat/tier";
import { getCurrentUser, tierForUser } from "@/lib/supabase/server";
import {
  isAboutAssistant,
  toPriorityMode,
  understand,
} from "@/lib/chat/understand";
import {
  MAX_SEARCH_DEPTH,
  MIN_EXPANSION_BUDGET_MS,
  SCRAPE_BUDGET_MS,
  fetchProducts,
} from "@/lib/products/fetch";
import type { CatalogProduct } from "@/lib/products/catalog";
import { contradictsAnswers } from "@/lib/products/query";
import {
  MAX_RECOMMENDATIONS,
  MIN_RECOMMENDATIONS,
  recommendationId,
  scoreProducts,
  toRecommendations,
  type ScoredProduct,
} from "@/lib/recommendation/score";
import type { ChatMessage, ChatResponseBody } from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * POST /api/chat — sohbet orkestrasyon katmanı
 * ---------------------------------------------------------------------------
 * Tek bir turun akışı:
 *
 *   0. Hız sınırı
 *   1. Girdiyi doğrula (zod)
 *   2. Oturumu yükle veya oluştur
 *   3. Bekleyen soruyu tespit et
 *   4. Mesajı anla (Claude veya kural tabanlı)
 *   5. Niyet alışveriş değilse kibarca reddet
 *   6. Yeni ürün adı geldiyse kategori planı üret (sorular dahil)
 *   7. Duruma uygula; aşamaya göre soru sor ya da ürünleri getir ve skorla
 *   8. Durumu ve mesajları kalıcılaştır
 *
 * İş mantığının tamamı lib/ altındaki saf fonksiyonlarda; bu dosya onları
 * sıraya dizer ve HTTP ile konuşur.
 *
 * ---------------------------------------------------------------------------
 * YANIT İKİ BİÇİMDE DÖNER
 * ---------------------------------------------------------------------------
 * 1. HIZLI RETLER düz JSON ve GERÇEK durum koduyla: hız sınırı (429), bozuk
 *    gövde ve uzun mesaj (400). Bunlar turun 0. ve 1. adımında, milisaniyeler
 *    içinde karara bağlanıyor; akış açmanın kazandıracağı bir şey yok. Üstelik
 *    akış açıldığı anda durum kodu 200'e çakılıyor (durum satırı ilk baytla
 *    birlikte gidiyor), yani bu retler doğru kodlarını kaybederdi.
 *
 * 2. GERİ KALAN HER ŞEY akış olarak (NDJSON, bkz. lib/chat/stream.ts). Kota
 *    kapısının ürettiği yanıtlar da buradan geçiyor; onlar da 200 döndüğü için
 *    kaybedilen bir durum kodu yok ve istemcide tek bir okuma yolu kalıyor.
 *
 * Aşama bildirimi (`emit`) SADECE gerçekten uzun süren işlerin önünde
 * çağrılıyor. Her satır arasına bir bildirim koymak, kullanıcıya ilerleme
 * değil gürültü göstermek olurdu.
 * ---------------------------------------------------------------------------
 */

/** Node.js çalışma zamanı gerekli: Prisma ve pg sürücüsü Edge'de çalışmaz. */
export const runtime = "nodejs";

/**
 * Fonksiyonun üst süre sınırı (sn).
 *
 * Açıkça yazılması şart: `SCRAPE_BUDGET_MS` 20 sn ve buna Claude çağrıları
 * (anlama + plan + seçim) ile veritabanı yazımı ekleniyor. Barındırma
 * platformlarının varsayılan sınırı (Vercel'de 10 sn) bunun ALTINDA kalır ve
 * bizim kendi bütçemiz dolmadan fonksiyon kesilir — kullanıcı yanıt yerine 504
 * görür.
 *
 * PAY DAR: 20 sn scraping + ~3 üç LLM turu, en kötü durumda sınıra yaklaşıyor.
 * `SCRAPE_BUDGET_MS` yükseltilecekse bu sabit de birlikte yükseltilmeli;
 * ikisinin ayrışması, yalnızca yavaş isteklerde ortaya çıkan ve yerelde hiç
 * görünmeyen bir 504 kaynağı olur.
 *
 * 30'dan 45'e ÇIKARILDI ve sebebi artık ÖLÇÜLEBİLİR: her LLM çağrısının kendi
 * süre sınırı var (bkz. lib/chat/models.ts). En kötü tur bunların toplamı:
 *
 *   anlama 10 sn + scraping 20 sn + seçim 8 sn + veritabanı ≈ 38 sn
 *
 * Tipik tur bunun çok altında (Haiku çağrıları 1-3 sn). Ama 30 sn'de kalsaydık
 * o en kötü durum kullanıcıya yanıt yerine 504 gösterirdi — üstelik her katman
 * kendi yedeğine düşüp aslında gösterilecek bir cevap üretmişken.
 *
 * İki savunma farklı işler yapıyor: tekil sınır TAKILAN bir çağrıyı yedek yola
 * çevirir, buradaki sınır ise turun tamamının üst çerçevesidir.
 *
 * 45 seçildi çünkü Vercel'in ücretsiz katmanında üst sınır 60 sn; oraya kadar
 * dayanmak, bir arıza durumunda kullanıcıyı 60 sn boyunca bekletmek olurdu.
 */
export const maxDuration = 45;

/**
 * Şema KATMANA göre kuruluyor, sabit değil.
 *
 * Mesaj uzunluğu katmanın sınırı (bkz. lib/chat/tier.ts). Bu kontrolün
 * sunucuda olması şart: arayüzdeki `maxLength` yalnızca dürüst tarayıcıyı
 * bağlar, `curl` ile atılan isteği değil.
 *
 * `trim()` uzunluk ölçümünden ÖNCE çalışıyor; baştaki boşluklarla sınırı
 * doldurmak işe yaramıyor.
 */
function requestSchema(maxChars: number) {
  return z.object({
    sessionId: z.string().min(1).nullable(),
    message: z.string().trim().min(1).max(maxChars),
    temporary: z.boolean().optional(),
  });
}

// ---------------------------------------------------------------------------
// Hız sınırı
// ---------------------------------------------------------------------------

/**
 * IP başına kayan pencere sınırı.
 *
 * Her tur bir LLM çağrısı ve olası bir scraping turu tetikliyor; sınırsız
 * istek hem maliyet hem de pazaryerlerine yük demek. Bellek içi olduğu için
 * tek örnekte çalışır — çok örnekli üretimde Redis'e taşınmalı.
 */
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;

const globalForRate = globalThis as unknown as {
  biomatchRate?: Map<string, number[]>;
};

const rateBuckets = globalForRate.biomatchRate ?? new Map<string, number[]>();
if (process.env.NODE_ENV !== "production") globalForRate.biomatchRate = rateBuckets;

/**
 * ---------------------------------------------------------------------------
 * İstemci kimliği — kotanın ve hız sınırının DAYANDIĞI değer
 * ---------------------------------------------------------------------------
 * Bu fonksiyon bir dönem zincirin İLK öğesini alıyordu ve bu, misafir kotasını
 * da hız sınırını da tamamen etkisiz kılıyordu (doğrulandı 2026-07-29: sahte
 * `X-Forwarded-For` ile her istek taze bir ömürlük hak alıyordu).
 *
 * Sebep, `X-Forwarded-For`un nasıl çalıştığı: her vekil, isteği ALDIĞI adresi
 * zincirin SONUNA ekler. Yani istemci `X-Forwarded-For: 1.2.3.4` gönderirse
 * vekil bunu `1.2.3.4, <gerçek IP>` hâline getirir. Zincirin BAŞI istemcinin
 * yazdığı şey, SONU vekilin doğruladığı şeydir. İlkini almak, kimliği doğrudan
 * saldırgana sormak demekti.
 *
 * Son öğeyi almak her iki vekil davranışında da doğru:
 *   - Başlığı ÜZERİNE YAZAN vekilde (Vercel) tek değer vardır, sonu da odur.
 *   - Başlığa EKLEYEN vekilde son değer, vekilin gördüğü TCP eşidir.
 *
 * `x-real-ip` yalnızca yedek: onu da vekil yazıyor ama zincir kadar standart
 * değil ve tek başına güvenilecek kadar yaygın değil.
 *
 * YEREL GELİŞTİRMEDE hiçbir vekil yok, dolayısıyla başlık yine sahte olabilir.
 * Bu kabul edilebilir: kota zaten `ENFORCE_FREE_QUOTA` ile kapatılabiliyor ve
 * geliştirme makinesinde korunacak bir maliyet yok.
 */
function clientKey(request: Request): string {
  const chain = request.headers.get("x-forwarded-for");

  if (chain) {
    const hops = chain
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);

    // Zincirin SONU — güvenilen vekilin eklediği değer, istemcinin yazdığı değil.
    const nearest = hops.at(-1);
    if (nearest) return nearest;
  }

  return request.headers.get("x-real-ip")?.trim() || "local";
}

/** İstek sınır içindeyse true döner ve isteği kaydeder. */
function allowRequest(key: string, limit: number): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(key) ?? []).filter(
    (timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS,
  );

  if (recent.length >= limit) {
    rateBuckets.set(key, recent);
    return false;
  }

  recent.push(now);
  rateBuckets.set(key, recent);

  // Harita sınırsız büyümesin: eski anahtarları ara sıra temizle.
  if (rateBuckets.size > 5000) {
    for (const [bucketKey, stamps] of rateBuckets) {
      if (stamps.every((t) => now - t >= RATE_LIMIT_WINDOW_MS)) {
        rateBuckets.delete(bucketKey);
      }
    }
  }

  return true;
}

// ---------------------------------------------------------------------------

/**
 * Kullanıcının dışladığı markayı taşıyan ürünleri eler.
 *
 * Marka alanı yerine başlıkta da aranır: `extractBrand` bilinen bir marka
 * bulamazsa başlığın ilk kelimesini marka sayıyor, bu yüzden satıcı adıyla
 * başlayan listelemelerde gerçek marka yalnızca başlıkta kalabiliyor.
 */
function hasExcludedBrand(
  product: CatalogProduct,
  excludedBrands: string[],
): boolean {
  if (excludedBrands.length === 0) return false;

  const haystack = `${product.brand ?? ""} ${product.name}`.toLocaleLowerCase(
    "tr-TR",
  );
  return excludedBrands.some((brand) => haystack.includes(brand));
}

/**
 * Cevaplanmış soruları seçim katmanının okuyabileceği satırlara çevirir.
 *
 * Ham `{ usage: "kids" }` yerine "Kullanım alanı? → Çocuk" veriliyor: değer
 * anahtarları modele hiçbir şey anlatmıyor, kullanıcının gördüğü metin ise
 * sorunun bağlamını da taşıyor.
 */
function preferenceLines(
  plan: CategoryPlan,
  answers: Record<string, string>,
): string[] {
  const lines: string[] = [];

  for (const question of plan.questions) {
    const value = answers[question.id];
    if (!value) continue;

    const option = question.options.find((entry) => entry.value === value);
    if (!option) continue;

    lines.push(`${question.prompt} → ${option.label}`);
  }

  return lines;
}

/**
 * Bu turda kaç ürün gösterilebileceğinin alt/üst sınırı.
 *
 * Kullanıcı açıkça sayı söylediyse aralık tek bir değere iner — istediği kadar
 * ürün görür, ne eksik ne fazla. Söylemediyse otomatik aralık geçerlidir ve
 * aradaki sayıya kaliteye bakarak seçim katmanı karar verir.
 */
function countRange(requested: number | null | undefined): {
  min: number;
  max: number;
} {
  if (typeof requested === "number" && requested >= 1) {
    return { min: requested, max: requested };
  }

  return { min: MIN_RECOMMENDATIONS, max: MAX_RECOMMENDATIONS };
}

/**
 * Skorlanmış listeyi seçim katmanının verdiği sıraya dizer.
 *
 * Seçim boşsa ya da hiçbir kimlik tutmuyorsa liste OLDUĞU GİBİ döner — seçim
 * katmanı bir iyileştirmedir, onsuz da gösterilecek bir sıralama var.
 */
function orderBySelection(
  scored: ScoredProduct[],
  ids: string[],
): ScoredProduct[] {
  if (ids.length === 0) return scored;

  const byId = new Map(
    scored.map((entry) => [recommendationId(entry.product), entry]),
  );

  const picked = ids
    .map((id) => byId.get(id))
    .filter((entry): entry is ScoredProduct => entry !== undefined);

  return picked.length > 0 ? picked : scored;
}

/**
 * Gösterim geçmişinin üst sınırı.
 *
 * Uzun bir oturumda her tur 3-6 kimlik ekliyor; sınırsız bırakmak JSONB satırını
 * şişirir. En yeniler tutulur — eski turlardaki ürünlerin tekrar çıkması,
 * geçmişin sonsuza dek büyümesinden daha kabul edilebilir.
 */
const MAX_SHOWN_HISTORY = 100;

function assistantMessage(
  content: string,
  extras: Pick<ChatMessage, "recommendations" | "quickReplies"> = {},
): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role: "ASSISTANT",
    content,
    createdAt: new Date().toISOString(),
    ...extras,
  };
}

export async function POST(request: Request): Promise<Response> {
  // --- 0. Hız sınırı --------------------------------------------------------
  if (!allowRequest(clientKey(request), RATE_LIMIT_MAX)) {
    return NextResponse.json(
      { error: "Çok fazla istek gönderdin. Bir dakika sonra tekrar dener misin?" },
      { status: 429, headers: { "retry-after": "60" } },
    );
  }

  /**
   * --- Katman ---------------------------------------------------------------
   * Oturum SUNUCUDA doğrulanır (`getUser()`, `getSession()` değil): çerezdeki
   * veriye bakıp "üye" demek, istemcinin kendi sınırını yükseltmesine izin
   * vermek olurdu.
   *
   * Bir Supabase turu (~100-200 ms) maliyeti var; turun geri kalanının yanında
   * ihmal edilebilir ve sınırın tek doğru kaynağı bu.
   */
  const user = await getCurrentUser();
  const tier = tierForUser(user);
  const limits = limitsFor(tier);

  // --- 1. Girdi doğrulama ---------------------------------------------------
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  const parsed = requestSchema(limits.maxMessageChars).safeParse(payload);
  if (!parsed.success) {
    /**
     * Uzunluk hatası AYRI bir mesaj alıyor. "Geçersiz istek." demek, sınırı
     * arayüzden değil de yapıştırarak aşan kullanıcıya hiçbir şey anlatmıyor;
     * neyi kısaltacağını bilemez.
     */
    const tooLong =
      typeof (payload as { message?: unknown })?.message === "string" &&
      (payload as { message: string }).message.trim().length >
        limits.maxMessageChars;

    if (tooLong) {
      return NextResponse.json(
        {
          error:
            `Mesajın çok uzun. Tek mesajda en fazla ` +
            `${limits.maxMessageChars} karakter yazabilirsin.`,
        },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: "Geçersiz istek.", issues: z.treeifyError(parsed.error) },
      { status: 400 },
    );
  }

  const { sessionId, message, temporary } = parsed.data;
  const store = getChatStore();

  return streamChatTurn(async (emit) => {
    /**
     * İLK OLAY HEMEN GİDİYOR.
     *
     * İki iş yapıyor: göstergenin başlangıç aşamasını sunucudan söylüyor ve
     * başlıkları erken boşaltıyor. İkincisi teşhisi zor bir sorunu kapatıyor —
     * bazı vekiller ilk baytı görene kadar yanıtı tamponluyor ve akış, ilk
     * gerçek bildirim gelene kadar (birkaç saniye) hiç başlamıyormuş gibi
     * görünüyor.
     */
    emit("thinking");

    // --- 2. Oturumu yükle veya oluştur -------------------------------------
    // Bilinmeyen bir sessionId geldiğinde hata vermek yerine yeni oturum
    // açıyoruz: sohbetin kopması, kimliğin kaybolmasından kötü bir deneyim.
    /**
     * `temporary` YALNIZCA oturum kurulurken geçerli. Var olan bir sohbeti
     * sonradan geçiciye çevirmek, kullanıcının geçmişinde gördüğü bir satırı
     * sessizce kaybettirmek olurdu.
     */
    const loaded = sessionId ? await store.load(sessionId) : null;
    let state: ConversationState =
      loaded ?? (await store.create(temporary === true));

    const wasReset = isResetRequest(message);
    let reply: ChatMessage | null = null;

    /**
     * Bu mesajdan ÖNCE tavsiye verilmiş miydi?
     *
     * NLU'ya bağlam olarak gider: bu bilgi olmadan "Başka seçenek var mı?"
     * bağlamsız görünüp konu dışı sayılıyor ve sohbet kesiliyordu.
     *
     * Değer şimdi alınmalı — `applyUnderstanding` kategori değiştiğinde
     * gösterim geçmişini temizliyor.
     */
    const hadRecommendation = state.shownIds.length > 0;
    let refinement: Refinement = "none";
    /** İlk mesajdan çıkarılan cevaplar — yanıtta kullanıcıya bildirilir. */
    let inferred: InferredAnswer[] = [];
    /** Kota bu turda bittiyse arayüz bunu bildirir. */
    let quotaExhausted = false;

    /**
     * Kimlik üyede hesap, misafirde IP — her iki durumda da tuzlanmış özet
     * (bkz. lib/chat/quota.ts).
     */
    const quotaId = quotaIdentity({
      userId: user?.id ?? null,
      clientKey: clientKey(request),
    });

    /** Bu turun BAŞINDAKİ durum; harcama olursa `quotaNow` güncellenir. */
    let quotaNow = await readQuota(quotaId, limits);

    /**
     * ERKEN KAPI — hakkı bitmiş kullanıcı LLM'e hiç ulaşmaz.
     *
     * İki ayrı durumu birden kapatıyor:
     *
     *   plan === null      → aktif araması yok; bu mesaj ancak YENİ bir arama
     *                        başlatıyor olabilir.
     *   shownIds.length>0  → ürün listesini zaten gördü; işi bitti. Misafirin
     *                        "listeyi görecek kadar" hakkını bitiren yer burası.
     *
     * Arada kalan durum bilerek AÇIK: hakkını harcayıp planı kurulmuş ama
     * henüz ürün görmemiş kullanıcı soruları cevaplayıp listesini alabilmeli.
     * Kapatılsaydı misafir ilk mesajından sonra kilitlenir ve karşılığında
     * hiçbir şey görmezdi — hak, hiç kullanılmadan yanardı.
     */
    if (
      isExhausted(quotaNow) &&
      (state.plan === null || state.shownIds.length > 0)
    ) {
      /**
       * KAPIDA TEK İSTİSNA — "BioMatch nedir?" bir kez cevaplanır.
       *
       * Hakkı bitmiş kullanıcıya, uygulamanın ne olduğunu sorduğunda "hakkınız
       * bitti" demek onu iki kez geri çevirmek oluyordu: ne ürün görüyor ne de
       * neyi kaçırdığını öğreniyor. Giriş yapmaya ikna olması için önce ne
       * olduğunu bilmesi gerekiyor.
       *
       * ÜÇ şey bu istisnayı güvenli tutuyor:
       *
       *   1. Sınıflandırma KURALLA yapılıyor, modele sorulmuyor. Kapının
       *      varlık sebebi hakkı bitmiş kullanıcının LLM maliyeti üretmemesi;
       *      burada `understand()` çağırmak o sebebi ortadan kaldırırdı.
       *   2. Cevap sabit bir şablon (`aboutMessage`), model üretimi değil.
       *   3. Hak BİR KEZ veriliyor ve ayrı bir sayaçta tutuluyor. Sayaç
       *      kimliğe bağlı, oturuma değil — yeni sohbet açmak hakkı
       *      tazelemiyor.
       */
      if (isAboutAssistant(message)) {
        const grantId = quotaIdentity({
          userId: user?.id ?? null,
          clientKey: clientKey(request),
          scope: "about",
        });

        /**
         * ÖNCE OKU, sonra harca.
         *
         * Doğrudan `consumeQuota` çağırmak da doğru cevabı veriyordu ama sayacı
         * reddedilen isteklerde de artırıyordu: kilitli kullanıcı "sen kimsin"
         * yazmayı sürdürerek her mesajda bir veritabanı yazması ürettirebilirdi.
         * Okuma tarafında böyle bir kapı yok.
         *
         * Aradaki yarış kabul edildi: iki eşzamanlı istek ikisi de 0 okuyup iki
         * kez cevap alabilir. Bedeli sabit bir şablon metni; karşılığında sonsuz
         * yazma kapanıyor.
         */
        const granted = await readQuota(grantId, ABOUT_GRANT);
        const grant = granted.allowed
          ? await consumeQuota(grantId, ABOUT_GRANT)
          : granted;

        if (grant.allowed) {
          const { content, quickReplies } = aboutMessage(tier);

          return {
            sessionId: state.id,
            stage: stageFor(state),
            message: assistantMessage(content, { quickReplies }),
            quotaExhausted: true,
            /**
             * `locked` YİNE true: arama hakkı geri gelmedi, yalnızca bu soru
             * cevaplandı. False deseydik arayüz girdiyi açar ve kullanıcı
             * yazabildiği hâlde her mesajda duvara toslardı.
             */
            locked: true,
          } satisfies ChatResponseBody;
        }
      }

      const { content, quickReplies } = quotaExhaustedMessage(
        tier,
        quotaNow.limit,
      );

      return {
        sessionId: state.id,
        stage: stageFor(state),
        message: assistantMessage(content, { quickReplies }),
        quotaExhausted: true,
        locked: true,
      } satisfies ChatResponseBody;
    }

    /**
     * --- MESAJ KAPISI --------------------------------------------------------
     *
     * Arama kapısının KAPATAMADIĞI deliği kapatıyor. O kapı yalnızca iki uçta
     * duruyor: aktif araması olmayan kullanıcı ve ürün listesini görmüş
     * kullanıcı. Aradaki durum — planı kurulmuş ama henüz ürün görmemiş —
     * bilerek açık bırakılmıştı ki kullanıcı sorularını cevaplayıp listesini
     * alabilsin.
     *
     * Ölçüldü (2026-07-30): o aralıkta kullanıcı SINIRSIZ mesaj yazabiliyor.
     * Tek hakkını harcamış bir misafir "DPI ne demek" sorusunu arka arkaya
     * sordu, dördüne de cevap geldi, hiçbir sayaç kıpırdamadı. Her tur iki LLM
     * çağrısı; yani arama kotası dolduktan sonra da maliyet üretmenin açık
     * kapısıydı.
     *
     * SIRA ÖNEMLİ — bu kapı aramanınkinden SONRA:
     * İki hakkı da bitmiş kullanıcı, "yeni arama yapamazsın ama giriş yaparsan
     * yapabilirsin" mesajını görmeli; daha bilgilendirici ve çıkış yolu
     * gösteren o. Mesaj duvarı yalnızca hâlâ arama hakkı olup mesaj yağdıran
     * kullanıcıya çıkıyor — yani asıl hedefine.
     *
     * ÖNCE OKU, sonra harca: doğrudan harcasaydık kilitli kullanıcı her
     * mesajında bir veritabanı yazması ürettirebilirdi (aynı gerekçe kimlik
     * sorusu muafiyetinde de var). Okuma tarafında böyle bir kapı yok.
     */
    const messageQuotaId = quotaIdentity({
      userId: user?.id ?? null,
      clientKey: clientKey(request),
      scope: "message",
    });

    const messageLimits = messageLimitsFor(tier);
    const messageQuota = await readQuota(messageQuotaId, messageLimits);

    if (isExhausted(messageQuota)) {
      const { content, quickReplies } = messageQuotaExhaustedMessage(
        tier,
        messageQuota.limit,
      );

      return {
        sessionId: state.id,
        stage: stageFor(state),
        message: assistantMessage(content, { quickReplies }),
        quotaExhausted: true,
        locked: true,
      } satisfies ChatResponseBody;
    }

    /**
     * Hak BURADA harcanır — turun sonunda değil.
     *
     * Sebep: harcamayı sona bırakmak, pahalı işi (LLM çağrıları, scraping)
     * ÖNCE yapıp sayacı sonra artırmak demek. Tur ortasında düşen bir istek
     * maliyeti çıkarır ama sayaca yansımaz; art arda gönderilen istekler de
     * hepsi birden geçer. Sayaç, korumak istediği harcamanın önünde durmalı.
     */
    await consumeQuota(messageQuotaId, messageLimits);

    if (wasReset) {
      state = resetState(state);
    } else {
      // --- 3-4. Anla ------------------------------------------------------
      const asked = pendingQuestion(state);

      /**
       * Son birkaç tur anlama katmanına BAĞLAM olarak gider.
       *
       * Durum nesnesi (kategori, bütçe, cevaplar) sohbetin SONUCUNU taşıyor
       * ama SÖZLERİNİ taşımıyor. "Peki bunun daha ucuzu var mı", "onu değil
       * diğerini", "hayır öyle demedim" gibi cümleler tam olarak o sözlere
       * atıf yapıyor ve durumdan çözülemiyor (bkz. lib/chat/history.ts).
       *
       * Yalnızca VAR OLAN bir oturumda okunuyor: yeni açılan oturumun geçmişi
       * zaten boş, sorgu boşuna gider.
       *
       * Kota kapısının ARDINDA: hakkı bitmiş kullanıcı için sorgu hiç
       * çalışmıyor.
       */
      const history = loaded ? await store.recent(state.id, HISTORY_TURNS) : [];

      const understanding = await understand(
        message,
        asked,
        hadRecommendation,
        history,
      );

      // --- 5. Alışveriş dışı niyetler --------------------------------------
      // Durum DEĞİŞTİRİLMEZ: konu dışı bir mesaj sohbetin ilerleyişini bozmamalı.

      /**
       * DİL KAPISI — niyetten ÖNCE.
       *
       * Türkçe olmayan bir mesaj hiç işlenmez: kategori çıkarılmaz, plan
       * kurulmaz, cevap kaydedilmez, kota harcanmaz. Sıranın en başta olması
       * şart, çünkü mesajın niyeti geçerli olabilir ("wireless mouse under
       * 1500 TL" bir alışveriş talebidir) ve intent dalına düşerse işlenir.
       *
       * Durum da değişmez: kullanıcı Türkçe yazmaya dönünce kaldığı yerden
       * devam etsin, arada gelen yabancı mesaj akışı bozmasın.
       */
      if (understanding.isForeignLanguage) {
        const { content, quickReplies } = foreignLanguageMessage();
        reply = assistantMessage(content, { quickReplies });
      } else if (understanding.intent === "about") {
        /**
         * Kimlik sorusu da durumu değiştirmez ama konu dışı DEĞİLDİR:
         * kullanıcı asistanın ne olduğunu sorduğunda cevabını alır.
         */
        const { content, quickReplies } = aboutMessage(tier);
        reply = assistantMessage(content, { quickReplies });
      } else if (understanding.intent === "off_topic") {
        const { content, quickReplies } = offTopicMessage();
        reply = assistantMessage(content, { quickReplies });
      } else if (understanding.intent === "disallowed") {
        const { content, quickReplies } = disallowedMessage();
        reply = assistantMessage(content, { quickReplies });
      } else {
        // --- 6. Yeni ürün adı geldiyse plan üret ---------------------------
        let newPlan: CategoryPlan | null = null;
        /**
         * Plan, kullanıcının itirazı üzerine YENİDEN kuruldu mu?
         *
         * Kategori anahtarı değişmediği için `applyUnderstanding` bunu kendi
         * başına anlayamıyor; oysa yeni sorularla birlikte eski cevaplar
         * geçersiz ve sayaç sıfırlanmalı.
         */
        let planCorrected = false;

        /**
         * Kullanıcı bekleyen bir soruya GEÇERLİ cevap verdiyse kategori
         * değişikliği yok sayılır.
         *
         * Aksi halde şu döngü oluşuyordu: "Lens türü?" sorusuna
         * "Numaralı (görüş problemi varsa)" cevabı verilince model bundan
         * "lens" kategorisini çıkarıyor, sistem kategoriyi değiştiriyor,
         * yeni sorular üretiliyor ve sohbet deniz gözlüğünden kamera
         * lensine savruluyordu.
         *
         * Kategori değiştirmek isteyen kullanıcının mesajı zaten geçerli bir
         * seçenek olmaz ("aslında kulaklık bakıyorum"), o yüzden kaçış yolu
         * kapanmıyor.
         */
        const answeringPendingQuestion = asked !== null && understanding.answer !== null;

        /**
         * Liste değiştirme isteği yeni bir ürün talebi DEĞİLDİR.
         * `understand` bunu zaten null'lıyor; buradaki kontrol niyeti
         * orkestrasyon katmanında da görünür kılıyor.
         */
        if (
          understanding.categoryLabel &&
          !answeringPendingQuestion &&
          understanding.refinement === "none"
        ) {
          const incomingKey = toCategoryKey(understanding.categoryLabel);

          /**
           * DÜZELTME: kategori aynı ama kullanıcı soruları reddediyor.
           *
           * Kullanıcı bekleyen soruya cevap vermek yerine ürününü YENİDEN
           * TARİF ediyorsa, söylemek istediği şey "bu sorular ürünüme uymuyor"
           * olur. Eskiden bu durumda hiçbir şey yapılmıyordu — kategori
           * anahtarı aynı çıktığı için plan yenilenmiyor ve aynı soru
           * tekrarlanıyordu (gözlemlendi 2026-07-30, "yatay bisiklet").
           *
           * Kota HARCANMAZ: aynı aramanın devamı ve hata bizim. Planı yanlış
           * kurduğumuz için kullanıcıdan hak kesmek olurdu.
           */
          const planRejected =
            asked !== null &&
            understanding.answer === null &&
            incomingKey === state.productCategory &&
            state.plan !== null;

          if (planRejected) {
            const result = await buildCategoryPlan(understanding.categoryLabel, {
              context: message,
              /**
               * Önbellek ATLANIYOR ve üzerine yazılıyor. Atlanmasaydı düzeltme
               * hiçbir işe yaramazdı: önbellek LLM'den önce okunuyor, yani
               * kötü plan geri gelirdi. Üzerine yazılması ayrıca aynı hatayı
               * yaşayacak DİĞER kullanıcıları da kurtarıyor.
               */
              ignoreCache: true,
            });

            if (result.plan) {
              newPlan = result.plan;
              planCorrected = true;
            }
          }

          // Aynı kategoriyse planı yeniden üretmeye gerek yok.
          if (!planRejected && incomingKey && incomingKey !== state.productCategory) {
            /**
             * GEÇ KAPI: mevcut aramasına devam eden kullanıcı erken kapıdan
             * geçmişti; burada YENİ bir arama başlatmak istiyor. Hakkı yoksa
             * mevcut sohbeti bozmadan reddedilir.
             */
            if (isExhausted(quotaNow)) {
              const { content, quickReplies } = quotaExhaustedMessage(
                tier,
                quotaNow.limit,
              );
              reply = assistantMessage(content, { quickReplies });
              quotaExhausted = true;
            } else {
              const result = await buildCategoryPlan(understanding.categoryLabel);

              if (result.disallowed) {
                const { content, quickReplies } = disallowedMessage();
                reply = assistantMessage(content, { quickReplies });
              } else {
                newPlan = result.plan;

                /**
                 * Hak burada harcanır: plan gerçekten kuruldu, yani yeni bir
                 * ürün araması başladı. Reddedilen ya da üretilemeyen
                 * aramalar kullanıcının hakkını yemez.
                 */
                if (newPlan) quotaNow = await consumeQuota(quotaId, limits);
              }
            }
          }
        }

        if (!reply) {
          // --- 7. Duruma uygula ------------------------------------------
          state = applyUnderstanding(
            state,
            understanding,
            asked,
            newPlan,
            planCorrected,
          );

          /**
           * Kullanıcı cevapları zaten söylediyse o soruları sorma.
           *
           * "Kablosuz oyuncu mouse istiyorum" diyen birine "kablosuz mu
           * kablolu mu?" diye sormak onu duymamak demek. Çıkarım kural
           * tabanlı ve LLM'e gitmiyor (bkz. lib/chat/prefill.ts).
           *
           * SIRALAMA ÖNEMLİ: `applyUnderstanding` kategori değiştiğinde
           * tercihleri temizliyor. Çıkarım ondan ÖNCE uygulansaydı, tam da
           * ilk mesajda — yani en çok işe yarayacağı anda — silinirdi.
           *
           * Yalnızca YENİ plan kurulduğunda çalışır: sonraki turlarda
           * kullanıcı zaten sorulara cevap veriyor, mesajını yeniden taramak
           * verdiği cevabı ezebilirdi.
           */
          if (newPlan) {
            inferred = inferAnswers(newPlan, message);

            if (inferred.length > 0) {
              console.info(
                `[prefill] ${inferred.length} cevap çıkarıldı: ` +
                  inferred.map((entry) => `${entry.questionId}=${entry.value}`).join(", "),
              );

              state = {
                ...state,
                preferences: {
                  ...state.preferences,
                  ...Object.fromEntries(
                    inferred.map((entry) => [entry.questionId, entry.value]),
                  ),
                },
              };
            }
          }

          refinement = understanding.refinement;
          state = applyRefinement(state, refinement, understanding.excludeBrand);

          /**
           * Kullanıcı seçim yapmak yerine SORU sorduysa önce ona cevap ver.
           *
           * Durum ilerlemez: `understanding.answer` bu durumda null olduğu
           * için `applyUnderstanding` hiçbir tercih kaydetmedi. Yanıtın
           * sonunda bekleyen soru yeniden sorulur, böylece kullanıcı akışın
           * neresinde olduğunu kaybetmez.
           */
          if (understanding.question) {
            const text = await answerProductQuestion(
              understanding.question,
              state.plan,
              pendingQuestion(state),
              /**
               * Ekrandaki liste soruya bağlam olarak gider. Bu olmadan
               * "bu 4'ünden hangisini önerirsin?" sorusuna cevap verilemiyordu
               * — model neyin arasından seçeceğini bilmiyordu.
               */
              state.lastRecommendations ?? [],
              state.preferences.priority ?? null,
              /**
               * Soru cümleleri en çok atıf taşıyan cümleler: "peki bu neden
               * pahalı", "onun farkı ne". Geçmiş olmadan bunlara verilecek
               * cevap yoktu.
               */
              history,
            );

            const { content, quickReplies } = answeredQuestionMessage(
              text,
              state,
              pendingQuestion(state),
            );

            reply = assistantMessage(content, { quickReplies });
          }
        }
      }
    }

    const stage = stageFor(state);

    // --- Yanıtı üret (reddedilmediyse) --------------------------------------
    if (!reply) {
      if (stage === "PRODUCT_TYPE") {
        // Sıfırlama isteğinde "anlayamadım" demek yanlış olur.
        const { content, quickReplies } = categoryPrompt(!wasReset);
        reply = assistantMessage(content, { quickReplies });
      } else if (stage === "PRIORITIES") {
        const question = pendingQuestion(state);
        const { content, quickReplies } = question
          ? questionMessage(state, question)
          : categoryPrompt(false);

        reply = assistantMessage(content, { quickReplies });
      } else {
        // --- Tavsiye aşaması: getir -> skorla -> en iyi N ------------------
        // stageFor bu dalda planın dolu olduğunu garanti eder.
        const plan = state.plan!;

        const alreadyShown = new Set(state.shownIds);

        /** Havuzu verilen derinlikte kurar, filtreler ve sıralar. */
        const buildList = async (searchDepth: number, budgetMs: number) => {
          const { products, relaxed, marketplaces, failures } = await fetchProducts({
            plan,
            budgetMin: state.budgetMin,
            budgetMax: state.budgetMax,
            preferences: productFilters(state),
            searchDepth,
            budgetMs,
          });

          /**
           * Marka dışlaması `fetchProducts`'ın İÇİNDE değil, DIŞINDA uygulanır.
           *
           * Sebep: fetchProducts sonuç bulamazsa filtreleri kademeli gevşetiyor.
           * Marka dışlaması oraya konsaydı, "Logitech olmasın" diyen kullanıcıya
           * sonuç azaldığında yeniden Logitech gösterilirdi. Kullanıcının açık
           * bir "hayır"ı gevşetilecek bir tercih değildir.
           */
          /**
           * "Daha ucuzları göster" isteğinde fiyat tavanı da burada uygulanır —
           * yine `fetchProducts`'ın DIŞINDA, aynı sebeple: içeride olsaydı
           * sonuç azaldığında gevşetilir ve kullanıcı "daha ucuz" isteğine
           * karşılık daha pahalı ürünler görürdü.
           */
          const priceCeiling =
            refinement === "cheaper" ? cheaperThreshold(state) : null;

          /**
           * Kullanıcının cevabıyla AÇIKÇA çelişen ürünler burada elenir —
           * yine `fetchProducts`'ın dışında.
           *
           * Sebep marka dışlamasıyla aynı: fetchProducts sonuç bulamazsa
           * tercihleri gevşetiyor. "Kulak üstü" diyen kullanıcıya, aday
           * azaldığında kulak içi kulaklık göstermek onu duymamaktır.
           * Kullanıcının açık bir seçimi gevşetilecek bir tercih değildir.
           */
          const answers = productFilters(state);

          const candidates = products.filter(
            (product) =>
              !hasExcludedBrand(product, state.excludedBrands) &&
              (priceCeiling === null || product.price < priceCeiling) &&
              !contradictsAnswers(product.name, plan, answers),
          );

          const scored = scoreProducts(
            candidates,
            toPriorityMode(state.preferences.priority),
            state.budgetMax,
          );

          console.info(
            `[pool] havuz=${products.length} marka süzgeci sonrası=${candidates.length} ` +
              `skorlama sonrası=${scored.length} (gevşetme: ${relaxed})`,
          );

          /**
           * "Başkalarını göster" isteğinde daha önce gösterilenler elenir.
           * Bu eleme olmadan aynı sorgu aynı önbelleği okuyup aynı skorları
           * üretiyor ve kullanıcı beğenmediğini söylediği listeyi tekrar
           * görüyordu.
           */
          const eligible = skipsShownProducts(refinement)
            ? scored.filter(
                (entry) => !alreadyShown.has(recommendationId(entry.product)),
              )
            : scored;

          return { eligible, relaxed, marketplaces, failures };
        };

        let searchDepth = state.searchDepth;

        /**
         * TURUN EN UZUN BEKLEMESİ BURADA BAŞLIYOR.
         *
         * Havuz derinleştirme (aşağıda) ikinci bir bildirim ALMIYOR: yaptığı
         * şey aynı işin devamı, yani ekrandaki aşama zaten doğru. "Aramayı
         * genişletiyorum" gibi bir satır kullanıcıya bir karar vermesi için
         * gereken hiçbir şeyi söylemez, yalnızca beklemenin uzadığını
         * hatırlatır.
         */
        emit("searching");

        const startedAt = Date.now();
        let list = await buildList(searchDepth, SCRAPE_BUDGET_MS);

        /**
         * Havuz inceldi ve henüz çekilmemiş bir arama sayfası var: bir kademe
         * derinleş.
         *
         * Neden baştan üç sayfa çekilmiyor: ölçüm (2026-07-28) üç ardışık
         * sorgunun host aralığıyla birlikte 10,2 sn sürdüğünü gösterdi — 14
         * sn'lik bütçenin neredeyse tamamı, üstelik gelen ürünlerin çoğu ilk
         * turda hiç gösterilmeden. İlk tavsiye hızlı kalmalı.
         *
         * Genişletme İKİNCİ bir bütçe açmaz; ilk çağrının harcadığı süre
         * düşülür. Aksi halde belgelenen 14 sn'lik sınır sessizce 28 sn olurdu.
         *
         * Tek kademe artırılır: kullanıcıyı bir turda iki ek sayfa kadar
         * bekletmemek için. Havuz yine yetmezse sonraki tur bir kademe daha açar.
         */
        const remainingBudget = SCRAPE_BUDGET_MS - (Date.now() - startedAt);

        if (
          list.eligible.length < MAX_RECOMMENDATIONS &&
          searchDepth < MAX_SEARCH_DEPTH &&
          remainingBudget >= MIN_EXPANSION_BUDGET_MS
        ) {
          searchDepth += 1;
          list = await buildList(searchDepth, remainingBudget);
        }

        /**
         * Seçim katmanı: tercihleri havuz ÜZERİNDE uygular.
         *
         * Akakçe'ye sorgu sade gittiği için (bkz. `queryStyle`) arama kutusu
         * artık eleme yapmıyor. "Çocuk için" cevabı buraya kadar taşınıyor ve
         * eleme burada oluyor. Başarısız olursa skor sırası aynen kullanılır.
         */
        emit("comparing");

        const selection = await selectProducts({
          categoryLabel: plan.label,
          preferences: preferenceLines(plan, state.preferences),
          budgetMin: state.budgetMin,
          budgetMax: state.budgetMax,
          candidates: list.eligible.map((entry) => ({
            id: recommendationId(entry.product),
            name: entry.product.name,
            brand: entry.product.brand,
            price: entry.product.price,
            sellerCount: entry.product.sellerCount,
          })),
          ...countRange(state.requestedCount),
        });

        console.info(
          `[select] ${selection.source} — ${list.eligible.length} adaydan ` +
            `${selection.ids.length} seçildi.`,
        );

        /**
         * Gösterim sınırı seçim katmanının KARARIDIR, sabit değil.
         *
         * `selection.ids.length` zaten aralığa sıkıştırılmış hâlde geliyor;
         * burada tekrar bir üst sınır uygulamak modelin "bu üçü yeterince
         * iyi" kararını ya da kullanıcının açık isteğini ezerdi.
         */
        const recommendations = toRecommendations(
          orderBySelection(list.eligible, selection.ids),
          selection.ids.length || countRange(state.requestedCount).max,
          selection.reasons,
        );

        /**
         * "Hiç ürün dönmedi VE tek bir kaynak bile başarılı olmadı" — yani
         * boşluğun sebebi kullanıcının kriterleri değil, arıza.
         *
         * İki şart da gerekli: hata alan ama başka bir kaynağın sonuç
         * döndürdüğü tur, kullanıcı için başarılı bir turdur.
         */
        const sourcesFailed =
          list.marketplaces.length === 0 && list.failures.length > 0;

        /**
         * --- ARIZADA HAK İADE EDİLİR ---------------------------------------
         *
         * Hak, plan kurulurken harcanmıştı (yukarıda) ama kullanıcı karşılığında
         * HİÇBİR ŞEY görmedi. Arıza bizim tarafımızda; bedelini ona ödetmek
         * yanlış — hele misafirde, çünkü onun hakkı ömürlük ve bir daha
         * yenilenmiyor (bkz. lib/chat/tier.ts).
         *
         * ÜÇ ŞART DA GEREKLİ:
         *   sourcesFailed          → boşluğun sebebi arıza; kriter değil.
         *   recommendations boş    → gerçekten hiçbir şey gösterilmedi.
         *   !hadRecommendation     → bu arama için daha önce de bir şey
         *                            görmemişti.
         *
         * Üçüncüsü olmasa "başkalarını göster" turunda arıza çıktığında hak
         * iade edilirdi — oysa kullanıcı ilk listeyi çoktan görmüş, yani
         * karşılığını almıştı. O tur zaten hak harcamıyor; iade etmek ona
         * bedava bir arama vermek olurdu.
         *
         * `quotaNow` güncelleniyor: turun sonundaki `locked` hesabı bu değeri
         * okuyor. Güncellenmeseydi hak geri verilmiş ama arayüz kullanıcıyı
         * yine de kilitli göstermiş olurdu.
         */
        if (sourcesFailed && recommendations.length === 0 && !hadRecommendation) {
          quotaNow = await refundQuota(quotaId, limits);

          console.warn(
            `[quota] Kaynak arızası nedeniyle arama hakkı iade edildi ` +
              `(${list.failures.length} kaynak hatası). Kalan: ` +
              `${quotaNow.limit - quotaNow.used}/${quotaNow.limit}`,
          );
        }

        const { content, quickReplies } = recommendationMessage(
          state,
          recommendations,
          list.relaxed,
          refinement,
          list.marketplaces,
          selection.source,
          sourcesFailed,
        );

        // Bir sonraki "başkalarını göster" yenisini bulabilsin.
        state = {
          ...state,
          shownIds: [
            ...state.shownIds,
            ...recommendations.map((product) => product.id),
          ].slice(-MAX_SHOWN_HISTORY),
          // Açılan derinlik korunur; sonraki turlar geniş havuzla devam eder.
          searchDepth,
          /**
           * Liste bir sonraki turda SORU BAĞLAMI olarak kullanılacak:
           * "hangisini önerirsin", "2 numara neden daha pahalı".
           */
          /**
           * BOŞ liste kaydı EZMEZ.
           *
           * `lastRecommendations` "kullanıcının en son GÖRDÜĞÜ liste" demek;
           * sonuçsuz bir tur onun ne gördüğünü değiştirmez. Ezilmesine izin
           * verildiğinde şu oluyordu: "daha ucuzları göster" sonuç bulamıyor,
           * kayıt boşalıyor, kullanıcı isteği tekrarladığında fiyat tavanı
           * hesaplanamıyor ve bu kez daha PAHALI ürünler geliyordu.
           */
          lastRecommendations:
            recommendations.length > 0
              ? recommendations.map((product) => ({
                  id: product.id,
                  rank: product.rank,
                  name: product.name,
                  brand: product.brand,
                  price: product.price,
                  sellerCount: product.sellerCount,
                  fpScore: product.fpScore,
                }))
              : (state.lastRecommendations ?? []),
        };

        reply = assistantMessage(content, { recommendations, quickReplies });
      }
    }

    /**
     * ÇIKARIM SESSİZ KALMAZ.
     *
     * Atlanan her soru kullanıcıya söylenir. Sessizce atlanan bir soru, yanlış
     * çıkarıldığında kullanıcının fark etmesinin hiçbir yolu olmadığı bir hata
     * olurdu: liste daralır, sebebi görünmez. Söylendiğinde ise "hayır, kablolu
     * olsun" deyip düzeltebiliyor.
     *
     * Yanıtın BAŞINA konuyor ve tek yerde yapılıyor — bu turda üretilen cevap
     * ister bir soru ister doğrudan ürün listesi olsun (kullanıcı bütçesini de
     * söylediyse hiç soru kalmayabiliyor), not her ikisinde de görünsün.
     */
    const note = inferredNote(inferred);

    if (note && reply) {
      reply = { ...reply, content: `${note}\n\n${reply.content}` };
    }

    // --- 8. Kalıcılaştır ----------------------------------------------------
    // Kayıt başarısız olsa bile kullanıcıya yanıt dönmeli.
    try {
      await store.persist({
        state,
        stage,
        userMessage: message,
        assistantMessage: reply,
      });
    } catch (cause) {
      console.error("[api/chat] Oturum kaydedilemedi.", cause);
    }

    /**
     * Sıradaki mesaj kesin reddedilecek mi?
     *
     * Erken kapının şartıyla AYNI ifade — arayüz o kapıya çarpmadan önce
     * yazma alanını kapatabilsin diye önceden söyleniyor. Kullanıcının mesajı
     * yazıp gönderip "hakkın doldu" duvarına toslaması, baştan kapalı bir
     * kutudan daha kötü bir deneyim.
     *
     * `quotaNow` bu turda harcama olduysa GÜNCEL değeri taşıyor: misafir tek
     * hakkını bu turda kullandıysa kilit aynı yanıtta gider.
     */
    const locked =
      isExhausted(quotaNow) && (state.plan === null || state.shownIds.length > 0);

    /**
     * Arama hakkının güncel durumu arayüze bildiriliyor.
     *
     * İKİ ŞART: sayaç gerçekten ölçülüyor olmalı (`enforced`) ve sınır SONLU
     * olmalı. İkincisi yönetici katmanı için: orada `limit` `Infinity` ve
     * JSON'a `null` olarak geçerdi — arayüzde "0 / null" gibi bir şey çıkardı.
     */
    const quotaBilgisi =
      quotaNow.enforced && Number.isFinite(quotaNow.limit)
        ? {
            quota: {
              used: quotaNow.used,
              limit: quotaNow.limit,
              window: limits.window,
            },
          }
        : {};

    const body: ChatResponseBody = {
      sessionId: state.id,
      stage,
      message: reply,
      // Yalnızca sorun varsa alan doldurulur; arayüz buna göre uyarı gösterir.
      ...(quotaExhausted ? { quotaExhausted: true } : {}),
      ...(locked ? { locked: true } : {}),
      ...quotaBilgisi,
    };

    /**
     * Gövde akışın SON olayı olarak gidiyor.
     *
     * Kalıcılaştırmadan (8. adım) sonra: sıra bilerek korundu. Kaydı yanıttan
     * sonraya almak turu birkaç yüz milisaniye kısaltırdı ama kullanıcı
     * listeyi gördüğü hâlde sohbetin geçmişte olmadığı bir aralık açardı —
     * "az önceki sohbetim nerede" sorusunun kaynağı tam olarak böyle bir
     * aralık olur.
     */
    return body;
  });
}

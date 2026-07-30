import type { Prisma } from "@/generated/prisma/client";
import type {
  ChatMessage,
  ConversationStage,
  RecommendedProduct,
} from "@/types/chat";

import type { ConversationState, ShownProduct } from "./conversation";
import type { ChatTurn } from "./history";
import type { CategoryPlan } from "./plan";

/**
 * ---------------------------------------------------------------------------
 * Sohbet oturumu saklama katmanı
 * ---------------------------------------------------------------------------
 * İki uygulaması vardır ve seçim `DATABASE_URL`'in varlığına göre yapılır:
 *
 *   * Prisma  — üretim yolu. Oturum ve mesajlar Supabase'e yazılır.
 *   * Bellek  — YALNIZCA GELİŞTİRME. Veritabanı henüz kurulmamışken uygulamanın
 *               uçtan uca çalışabilmesi için. Süreç yeniden başlayınca silinir
 *               ve serverless ortamda örnekler arasında paylaşılmaz.
 *
 * Bu ayrım sayesinde `/api/chat` rotası hangi saklama biriminin kullanıldığını
 * bilmek zorunda kalmıyor.
 * ---------------------------------------------------------------------------
 */

export interface PersistInput {
  state: ConversationState;
  stage: ConversationStage;
  /** Kullanıcının bu turda gönderdiği ham metin. */
  userMessage: string;
  /** Asistanın ürettiği yanıt (öneriler dahil). */
  assistantMessage: ChatMessage;
}

/** Geçmiş listesinde gösterilen özet. */
export interface SessionSummary {
  id: string;
  title: string;
  /** ISO 8601 — listede sıralama ve "3 gün önce" gibi metinler için. */
  updatedAt: string;
  /** Listenin başına sabitlenmiş mi? */
  isPinned: boolean;
  /**
   * Şu an paylaşıma açık mı?
   *
   * ANAHTARIN KENDİSİ DEĞİL, yalnızca varlığı taşınıyor. Menü "Paylaş" mı
   * yoksa "Paylaşımı kaldır" mı göstereceğini bilmek için bu kadarına
   * ihtiyaç duyuyor; anahtarı listeye koymak, her geçmiş isteğinde bütün
   * paylaşım bağlantılarını tarayıcıya göndermek olurdu.
   */
  isShared: boolean;
}

/** Bir oturumun yeniden açılması için gereken her şey. */
export interface SessionTranscript {
  stage: ConversationStage;
  messages: ChatMessage[];
}

export interface ChatStore {
  /**
   * @param isTemporary Oturum kullanıcının geçmiş listesinde görünmesin.
   *                    Satır yine de yazılır — "gizli", "kaydedilmiyor"
   *                    demek değil (bkz. prisma/schema.prisma, `isTemporary`).
   */
  create(isTemporary?: boolean): Promise<ConversationState>;
  load(sessionId: string): Promise<ConversationState | null>;
  persist(input: PersistInput): Promise<void>;
  /**
   * Verilen kimliklerin özetleri, en yeni önce.
   *
   * Kimlikler İSTEMCİDEN gelir (tarayıcıdaki `localStorage` listesi). Sunucu
   * "bu kullanıcının oturumları" diye bir sorgu yapamaz çünkü oturumlar
   * anonim — `userId` boş. Kimliği bilmeyen içeriği de göremez; UUIDv7
   * tahmin edilebilir değil.
   */
  summaries(ids: string[]): Promise<SessionSummary[]>;
  /** Oturumun mesaj dökümü; bulunamazsa null. */
  transcript(sessionId: string): Promise<SessionTranscript | null>;
  /**
   * SON `limit` konuşma turu, eskiden yeniye.
   *
   * `transcript` ile aynı işi yapmıyor: orası arayüz için TÜM mesajları,
   * ürün listeleri ve hızlı yanıtlarla birlikte döndürüyor. Burası anlama
   * katmanına gidecek DAR bir dilim — yalnızca rol ve metin, yalnızca son
   * birkaç tur (bkz. lib/chat/history.ts).
   *
   * Ayrı bir yöntem olmasının sebebi maliyet: her mesajda bütün sohbeti
   * veritabanından çekip bellekte kırpmak, uzun sohbetlerde her turda
   * büyüyen bir sorgu demek.
   *
   * YETKİLENDİRME ARAMAZ. Çağıran taraf oturumu zaten `load` ile açmış
   * durumda; bu yöntem yalnızca o oturumun metnini geri okuyor.
   */
  recent(sessionId: string, limit: number): Promise<ChatTurn[]>;

  /**
   * Başlığı elle değiştirir.
   *
   * `title` kolonu ilk mesajdan türetilen başlıkla AYNI yere yazar
   * (bkz. `deriveTitle`). Ayrı bir "kullanıcı başlığı" kolonu açılmadı:
   * kullanıcı bir kez ad verdiyse artık başlık odur ve otomatik türetme
   * zaten yalnızca alan boşken çalışıyor.
   */
  rename(sessionId: string, title: string): Promise<boolean>;
  /** Listenin başına sabitler / sabitlemeyi kaldırır. */
  setPinned(sessionId: string, isPinned: boolean): Promise<boolean>;
  /** Oturumu ve mesajlarını kalıcı olarak siler. */
  remove(sessionId: string): Promise<boolean>;

  /**
   * Paylaşım bağlantısı üretir; zaten varsa MEVCUDUNU döndürür.
   *
   * Her çağrıda yeni anahtar üretilseydi, kullanıcı "Paylaş"a ikinci kez
   * basınca daha önce gönderdiği bağlantı sessizce ölürdü.
   */
  share(sessionId: string): Promise<string | null>;
  /** Paylaşımı geri alır; bağlantı ölür, sohbet durur. */
  unshare(sessionId: string): Promise<boolean>;
  /**
   * Paylaşım anahtarıyla salt okunur döküm.
   *
   * `transcript`ten AYRI: orası oturum kimliğiyle çalışıyor ve hesaba bağlı
   * sohbetlerde sahiplik arıyor. Burada sahiplik ARANMAZ — anlamı zaten
   * "sahibi bunu herkese açtı". Anahtarın kendisi tek yetkilendirme.
   */
  transcriptByShareToken(token: string): Promise<SharedTranscript | null>;
}

/** Paylaşılan sohbetin herkese açık hâli. */
export interface SharedTranscript {
  title: string;
  messages: ChatMessage[];
  updatedAt: string;
}

/** Yeni oturum için boş başlangıç durumu. */
function emptyState(id: string): ConversationState {
  return {
    id,
    productCategory: null,
    plan: null,
    budgetMin: null,
    budgetMax: null,
    preferences: {},
    shownIds: [],
    excludedBrands: [],
    searchDepth: 0,
    requestedCount: null,
    lastRecommendations: [],
  };
}

/** İlk kullanıcı mesajından kısa bir oturum başlığı üretir. */
function deriveTitle(message: string): string {
  const trimmed = message.trim().replaceAll(/\s+/g, " ");
  return trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed;
}

/**
 * `preferences` JSONB kolonunun saklama şekli.
 *
 * Plan (kategoriye özel sorular) da buraya konur: `ChatSession` şemasına yeni
 * bir kolon eklemek migration gerektirirdi, oysa bu alan zaten şemasız JSONB.
 */
interface StoredPreferences {
  answers: Record<string, string>;
  plan: CategoryPlan | null;
  /** Gösterilmiş ürün kimlikleri — "başkalarını göster" bunlara bakar. */
  shownIds: string[];
  /** Dışlanan markalar. */
  excludedBrands: string[];
  /** Kaç alternatif arama ifadesinin açıldığı. */
  searchDepth: number;
  /**
   * Kullanıcının açıkça istediği ürün sayısı; istemediyse null.
   *
   * Burada saklanması ŞART: bu bir beyaz liste, listede olmayan alan her
   * turda sessizce düşer. "1 tane yeter" diyen kullanıcı bir sonraki
   * mesajında yine altı ürün görüyordu.
   */
  requestedCount: number | null;
  /**
   * Son gösterilen ürünler — "hangisini önerirsin" sorusunun bağlamı.
   * Burada saklanmazsa sayfa yenilendiğinde soru cevapsız kalır.
   */
  lastRecommendations: ShownProduct[];
  /**
   * Bekleyen sorunun üst üste kaç turdur cevapsız kaldığı.
   *
   * Burada saklanması ŞART: durum her istekte veritabanından yeniden kuruluyor.
   * Bellekte tutulsaydı sayaç her mesajda sıfırlanır ve "iki denemede atla"
   * kuralı hiçbir zaman tetiklenmezdi (bkz. lib/chat/conversation.ts,
   * MAX_ANSWER_MISSES).
   */
  missedAnswers: number;
}

/** JSONB'den okunan ürün listesini doğrular; bozuk satırlar atılır. */
function toShownProducts(value: unknown): ShownProduct[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];

    const record = entry as Record<string, unknown>;
    const { id, name, rank, price } = record;

    if (typeof id !== "string" || typeof name !== "string") return [];
    if (typeof rank !== "number" || typeof price !== "number") return [];

    return [
      {
        id,
        name,
        rank,
        price,
        brand: typeof record.brand === "string" ? record.brand : null,
        sellerCount:
          typeof record.sellerCount === "number" ? record.sellerCount : undefined,
        fpScore: typeof record.fpScore === "number" ? record.fpScore : 0,
      },
    ];
  });
}

/** Yalnızca string değerleri geçirir. */
function toStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => typeof entry === "string")
      .map(([key, entry]) => [key, entry as string]),
  );
}

/** Yalnızca string öğeleri geçiren dizi çözücü. */
function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
}

/**
 * JSONB'den okunan değeri güvenle çözer.
 *
 * Eski satırlar düz sözlük biçiminde ({ usage: "gaming" }); yeni satırlar
 * { answers, plan } biçiminde. İkisi de desteklenir — eski oturumlar
 * bozulmadan çalışmaya devam eder.
 */
function toStoredPreferences(value: unknown): StoredPreferences {
  const empty: StoredPreferences = {
    answers: {},
    plan: null,
    shownIds: [],
    excludedBrands: [],
    searchDepth: 0,
    requestedCount: null,
    lastRecommendations: [],
    missedAnswers: 0,
  };

  if (!value || typeof value !== "object" || Array.isArray(value)) return empty;

  const record = value as Record<string, unknown>;

  // Yeni biçim. `shownIds`, `excludedBrands` ve `searchDepth` sonradan
  // eklendi; onlardan önce yazılmış satırlarda yoklar ve varsayılana düşerler.
  if ("answers" in record) {
    return {
      answers: toStringRecord(record.answers),
      plan: isCategoryPlan(record.plan) ? record.plan : null,
      shownIds: toStringArray(record.shownIds),
      excludedBrands: toStringArray(record.excludedBrands),
      searchDepth:
        typeof record.searchDepth === "number" && record.searchDepth >= 0
          ? record.searchDepth
          : 0,
      requestedCount:
        typeof record.requestedCount === "number" && record.requestedCount >= 1
          ? record.requestedCount
          : null,
      lastRecommendations: toShownProducts(record.lastRecommendations),
      missedAnswers:
        typeof record.missedAnswers === "number" && record.missedAnswers >= 0
          ? record.missedAnswers
          : 0,
    };
  }

  // Eski biçim: düz sözlük, plan yok
  return { ...empty, answers: toStringRecord(record) };
}

/** Plan nesnesinin beklenen şekli taşıdığını doğrular. */
function isCategoryPlan(value: unknown): value is CategoryPlan {
  if (!value || typeof value !== "object") return false;

  const plan = value as Partial<CategoryPlan>;
  return (
    typeof plan.key === "string" &&
    typeof plan.label === "string" &&
    typeof plan.searchTerm === "string" &&
    Array.isArray(plan.keywords) &&
    Array.isArray(plan.questions)
  );
}

/** Prisma `Decimal` veya null değerini sayıya çevirir. */
function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

// ---------------------------------------------------------------------------
// Bellek tabanlı uygulama (geliştirme)
// ---------------------------------------------------------------------------

/**
 * HMR sırasında modül yeniden değerlendirildiğinde oturumların kaybolmaması
 * için harita `globalThis` üzerinde tutulur.
 */
const globalForStore = globalThis as unknown as {
  biomatchTranscripts?: Map<string, MemoryTranscript>;
  biomatchSessions?: Map<string, ConversationState>;
  biomatchShareTokens?: Map<string, string>;
};

const memorySessions =
  globalForStore.biomatchSessions ?? new Map<string, ConversationState>();

if (process.env.NODE_ENV !== "production") {
  globalForStore.biomatchSessions = memorySessions;
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `mem-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Paylaşım anahtarı — bağlantının TEK yetkilendirmesi.
 *
 * 32 rastgele bayt, URL'de güvenli alfabeyle. Uzunluğu abartılı değil: bu
 * anahtar kaba kuvvetle denenebilecek tek şey ve arkasında bir kullanıcının
 * bütün sohbeti duruyor. UUID de yeterli olurdu ama UUIDv7 zaman damgası
 * taşıyor; paylaşım anahtarının ne zaman üretildiğini sızdırmasına gerek yok.
 */
function createShareToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);

  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

/** Veritabanı satırını arayüzün beklediği mesaja çevirir. */
function toChatMessage(message: {
  id: string;
  role: ChatMessage["role"];
  content: string;
  metadata: unknown;
  createdAt: Date;
}): ChatMessage {
  const metadata = (message.metadata ?? {}) as {
    recommendations?: RecommendedProduct[];
  };

  return {
    id: message.id,
    role: message.role,
    content: message.content,
    createdAt: message.createdAt.toISOString(),
    ...(metadata.recommendations?.length
      ? { recommendations: metadata.recommendations }
      : {}),
  };
}

/**
 * `SYSTEM` mesajları kullanıcıya gösterilmez (bkz. types/chat.ts).
 *
 * Ayrı bir yardımcı: hem geçmiş dökümü hem paylaşılan döküm aynı kuralı
 * uygulamak zorunda. Paylaşımda unutulsaydı, kullanıcıya hiç gösterilmemiş
 * sistem metinleri bağlantıyı açan YABANCIYA görünürdü.
 */
function visibleMessages<T extends { role: ChatMessage["role"] }>(rows: T[]): T[] {
  return rows.filter((message) => message.role !== "SYSTEM");
}

/**
 * Mesaj satırlarını anlama katmanının beklediği dar tura çevirir.
 *
 * `SYSTEM` burada da düşüyor: kullanıcıya gösterilmeyen metin, kullanıcının
 * ne demek istediğini çözmeye de yaramaz.
 */
function toTurns(
  rows: { role: ChatMessage["role"]; content: string }[],
): ChatTurn[] {
  return rows.flatMap((row) =>
    row.role === "SYSTEM" ? [] : [{ role: row.role, content: row.content }],
  );
}

/**
 * Bellek modunda mesaj dökümü. Geçmiş kenar çubuğunun veritabanısız
 * geliştirmede de çalışması için tutulur; süreç kapanınca kaybolur.
 */
interface MemoryTranscript extends SessionTranscript {
  title: string;
  updatedAt: string;
  isPinned: boolean;
}

const memoryTranscripts =
  globalForStore.biomatchTranscripts ?? new Map<string, MemoryTranscript>();

if (process.env.NODE_ENV !== "production") {
  globalForStore.biomatchTranscripts = memoryTranscripts;
}

/** Bellek modunda paylaşım anahtarı -> oturum kimliği. */
const memoryShareTokens =
  globalForStore.biomatchShareTokens ?? new Map<string, string>();

if (process.env.NODE_ENV !== "production") {
  globalForStore.biomatchShareTokens = memoryShareTokens;
}

const memoryStore: ChatStore = {
  /**
   * Bellek deposunda `isTemporary` YOK SAYILIR: bu depo yalnızca veritabanısız
   * geliştirme içindir ve zaten hiçbir liste sorgusu çalıştırmıyor.
   */
  async create() {
    const state = emptyState(createId());
    memorySessions.set(state.id, state);
    return state;
  },

  async load(sessionId) {
    return memorySessions.get(sessionId) ?? null;
  },

  async persist({ state, stage, userMessage, assistantMessage }) {
    memorySessions.set(state.id, state);

    const existing = memoryTranscripts.get(state.id);

    memoryTranscripts.set(state.id, {
      stage,
      /**
       * Var olan başlık KORUNUR. Kullanıcı sohbeti yeniden adlandırdıysa
       * (bkz. `rename`) o ad buraya yazılmış oluyor; her turda yeniden
       * türetseydik kullanıcının verdiği ad bir sonraki mesajda silinirdi.
       */
      title: existing?.title ?? deriveTitle(userMessage),
      isPinned: existing?.isPinned ?? false,
      updatedAt: new Date().toISOString(),
      messages: [
        ...(existing?.messages ?? []),
        {
          id: createId(),
          role: "USER",
          content: userMessage,
          createdAt: new Date().toISOString(),
        },
        assistantMessage,
      ],
    });
  },

  async summaries(ids) {
    return ids
      .map((id) => {
        const entry = memoryTranscripts.get(id);
        return entry
          ? {
              id,
              title: entry.title,
              updatedAt: entry.updatedAt,
              isPinned: entry.isPinned,
              isShared: [...memoryShareTokens.values()].includes(id),
            }
          : null;
      })
      .filter((entry): entry is SessionSummary => entry !== null)
      /**
       * Sabitlenmişler önce, sonra en yeni. İki ölçüt tek karşılaştırmada:
       * önce sabitleme farkına bakılıyor, eşitse tarihe düşülüyor.
       */
      .sort(
        (a, b) =>
          Number(b.isPinned) - Number(a.isPinned) ||
          b.updatedAt.localeCompare(a.updatedAt),
      );
  },

  async rename(sessionId, title) {
    const entry = memoryTranscripts.get(sessionId);
    if (!entry) return false;

    memoryTranscripts.set(sessionId, { ...entry, title });
    return true;
  },

  async setPinned(sessionId, isPinned) {
    const entry = memoryTranscripts.get(sessionId);
    if (!entry) return false;

    /**
     * `updatedAt` DOKUNULMAZ. Sabitleme bir sohbet hareketi değil bir
     * düzenleme tercihi; tarihi tazeleseydi sabitlemeyi kaldıran kullanıcı
     * sohbetini listenin en üstünde bulurdu.
     */
    memoryTranscripts.set(sessionId, { ...entry, isPinned });
    return true;
  },

  async remove(sessionId) {
    const vardi = memoryTranscripts.delete(sessionId);
    memorySessions.delete(sessionId);
    return vardi;
  },

  /**
   * Bellek modunda paylaşım anahtarları ayrı bir haritada.
   *
   * Bu depo yalnızca veritabanısız geliştirme için; süreç kapanınca bağlantılar
   * da ölüyor. Yine de uygulanıyor, çünkü eksik bırakılsaydı `DATABASE_URL`
   * olmadan çalışan geliştirici paylaşım akışını hiç deneyemezdi.
   */
  async share(sessionId) {
    if (!memoryTranscripts.has(sessionId)) return null;

    for (const [token, id] of memoryShareTokens) {
      if (id === sessionId) return token;
    }

    const token = createShareToken();
    memoryShareTokens.set(token, sessionId);
    return token;
  },

  async unshare(sessionId) {
    for (const [token, id] of memoryShareTokens) {
      if (id === sessionId) {
        memoryShareTokens.delete(token);
        return true;
      }
    }
    return false;
  },

  async transcriptByShareToken(token) {
    const sessionId = memoryShareTokens.get(token);
    if (!sessionId) return null;

    const entry = memoryTranscripts.get(sessionId);
    if (!entry) return null;

    return {
      title: entry.title ?? "Adsız sohbet",
      updatedAt: entry.updatedAt,
      messages: visibleMessages(entry.messages),
    };
  },

  async transcript(sessionId) {
    const entry = memoryTranscripts.get(sessionId);
    if (!entry) return null;

    return { stage: entry.stage, messages: entry.messages };
  },

  async recent(sessionId, limit) {
    const entry = memoryTranscripts.get(sessionId);
    if (!entry) return [];

    // Bellek deposunda mesajlar zaten kronolojik; son `limit` tanesi yeter.
    return toTurns(entry.messages.slice(-limit));
  },
};

// ---------------------------------------------------------------------------
// Prisma tabanlı uygulama (üretim)
// ---------------------------------------------------------------------------

/**
 * Bu oturum üzerinde DEĞİŞİKLİK yapılabilir mi?
 *
 * `transcript` içindeki okuma kuralının aynısı, tek yerde:
 *   • Oturum bir hesaba bağlıysa YALNIZCA o hesap.
 *   • Sahipsizse (anonim dönemden kalma) kimliği bilen herkes — kimlik UUIDv7
 *     ve tahmin edilemez, zaten okuma yetkisi de aynı kurala dayanıyor.
 *
 * Prisma `postgres` rolüyle bağlanıyor ve RLS'i BAYPAS EDİYOR (bkz.
 * prisma/sql/002_rls_policies.sql); yetkilendirmenin burada yapılması bu
 * yüzden şart, veritabanı bunu bizim yerimize reddetmiyor.
 */
async function canMutateSession(sessionId: string): Promise<boolean> {
  const { prisma } = await import("@/lib/prisma");
  const { getCurrentUser } = await import("@/lib/supabase/server");

  const session = await prisma.chatSession.findUnique({
    where: { id: sessionId },
    select: { userId: true },
  });

  if (!session) return false;
  if (session.userId === null) return true;

  const user = await getCurrentUser();
  return user?.id === session.userId;
}

const prismaStore: ChatStore = {
  async create(isTemporary = false) {
    const { prisma } = await import("@/lib/prisma");
    const { getCurrentUser } = await import("@/lib/supabase/server");

    /**
     * Giriş yapılmışsa oturum baştan kullanıcıya bağlanır; yapılmamışsa
     * `userId` boş kalır ve sohbet anonim devam eder. Giriş İSTEĞE BAĞLI
     * olduğu için ikisi de normal durum.
     */
    const user = await getCurrentUser();

    const session = await prisma.chatSession.create({
      data: { stage: "GREETING", userId: user?.id ?? null, isTemporary },
      select: { id: true },
    });

    return emptyState(session.id);
  },

  async load(sessionId) {
    const { prisma } = await import("@/lib/prisma");
    const { getCurrentUser } = await import("@/lib/supabase/server");

    const session = await prisma.chatSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        userId: true,
        productCategory: true,
        budgetMin: true,
        budgetMax: true,
        preferences: true,
      },
    });

    /**
     * SAHİPLENME (claim): giriş yapmış kullanıcı, sahipsiz bir oturuma devam
     * ediyorsa oturum ona bağlanır.
     *
     * Bu yol, girişten ÖNCE başlamış sohbetlerin girişten sonra kaybolmamasını
     * sağlıyor — kullanıcı için görünmez, ama olmadığında "giriş yaptım,
     * sohbetim gitti" demek olurdu.
     *
     * Yalnızca `userId` BOŞ olanlar devralınır. Başkasına ait bir oturumu
     * sahiplenmek, kimliği ele geçiren birine o sohbeti kalıcı olarak
     * vermek olurdu.
     */
    if (session && session.userId === null) {
      const user = await getCurrentUser();

      if (user) {
        await prisma.chatSession
          .update({
            where: { id: sessionId, userId: null },
            data: { userId: user.id },
          })
          .catch((cause: unknown) => {
            // Devralma başarısız olsa da sohbet çalışmalı.
            console.warn("[session] Oturum sahiplenilemedi.", cause);
          });
      }
    }

    if (!session) return null;

    const stored = toStoredPreferences(session.preferences);

    return {
      id: session.id,
      productCategory: session.productCategory,
      plan: stored.plan,
      budgetMin: toNumber(session.budgetMin),
      budgetMax: toNumber(session.budgetMax),
      preferences: stored.answers,
      shownIds: stored.shownIds,
      excludedBrands: stored.excludedBrands,
      searchDepth: stored.searchDepth,
      requestedCount: stored.requestedCount,
      lastRecommendations: stored.lastRecommendations,
      missedAnswers: stored.missedAnswers,
    };
  },

  async persist({ state, stage, userMessage, assistantMessage }) {
    const { prisma } = await import("@/lib/prisma");

    const existing = await prisma.chatSession.findUnique({
      where: { id: state.id },
      select: { title: true },
    });

    /**
     * Oturum güncellemesi ve iki mesaj tek işlemde yazılır: yarıda kalan bir
     * yazma, durumu geçmişle tutarsız bırakırdı.
     */
    await prisma.$transaction([
      prisma.chatSession.update({
        where: { id: state.id },
        data: {
          stage,
          productCategory: state.productCategory,
          budgetMin: state.budgetMin,
          budgetMax: state.budgetMax,
          // Plan da JSONB'ye yazılır; oturum yeniden yüklendiğinde sorular
          // kaybolmasın (yoksa her yenilemede LLM'e tekrar gitmek gerekirdi).
          preferences: {
            answers: state.preferences,
            plan: state.plan,
            shownIds: state.shownIds,
            excludedBrands: state.excludedBrands,
            searchDepth: state.searchDepth,
            requestedCount: state.requestedCount ?? null,
            lastRecommendations: state.lastRecommendations ?? [],
            missedAnswers: state.missedAnswers ?? 0,
          } as unknown as Prisma.InputJsonValue,
          title: existing?.title ?? deriveTitle(userMessage),
        },
      }),
      prisma.message.create({
        data: {
          sessionId: state.id,
          role: "USER",
          content: userMessage,
        },
      }),
      prisma.message.create({
        data: {
          sessionId: state.id,
          role: "ASSISTANT",
          content: assistantMessage.content,
          // Öneri seti ve hızlı yanıtlar mesajla birlikte dondurulur.
          // Cast gerekli: Prisma'nın `InputJsonValue` tipi indeks imzası olmayan
          // arayüzleri (RecommendedProduct) kabul etmiyor, ama JSON'a serileşiyorlar.
          metadata: {
            recommendations: assistantMessage.recommendations ?? [],
            quickReplies: assistantMessage.quickReplies ?? [],
          } as unknown as Prisma.InputJsonValue,
        },
      }),
    ]);
  },

  async summaries(ids) {
    const { prisma } = await import("@/lib/prisma");
    const { getCurrentUser } = await import("@/lib/supabase/server");

    const user = await getCurrentUser();

    /**
     * Giriş yapılmışsa liste KULLANICIDAN gelir, tarayıcıdan değil.
     *
     * Girişin tek somut faydası bu: geçmiş artık cihaza değil hesaba bağlı.
     * `localStorage` listesi anonim kullanıcılar için yedek yol olarak kalıyor.
     *
     * Giriş yapmış kullanıcının anonim dönemdeki sohbetleri de listeye girer
     * (`id: { in: ids }`) — giriş yaptığı an geçmişi kaybolmasın. Bir sonraki
     * mesajla o oturumlar zaten hesaba devrediliyor (bkz. `load`).
     */
    const where = user
      ? {
          OR: [
            { userId: user.id },
            // Anonim dönemden kalan, henüz devralınmamış oturumlar.
            ...(ids.length > 0 ? [{ id: { in: ids }, userId: null }] : []),
          ],
        }
      : /**
         * Giriş YOKSA yalnızca SAHİPSİZ oturumlar listelenir.
         *
         * Bir sohbet bir hesaba bağlandıktan sonra artık o hesabın verisidir;
         * kimliği elinde tutan ama çıkış yapmış birine göstermek, hesabın
         * içeriğini hesap dışına sızdırmak olurdu.
         */
        { id: { in: ids }, userId: null };

    if (!user && ids.length === 0) return [];

    const sessions = await prisma.chatSession.findMany({
      /**
       * Geçici sohbetler listeden DÜŞER. Satır ve mesajları veritabanında
       * duruyor; yalnızca kullanıcının geçmişinde görünmüyor
       * (bkz. prisma/schema.prisma, `isTemporary`).
       */
      where: { ...where, isTemporary: false },
      /**
       * `shareToken` seçiliyor ama DIŞARI VERİLMİYOR: aşağıda boolean'a
       * çevriliyor. Anahtarın kendisini listeye koymak, her geçmiş isteğinde
       * bütün paylaşım bağlantılarını tarayıcıya göndermek olurdu.
       */
      select: {
        id: true,
        title: true,
        updatedAt: true,
        isPinned: true,
        shareToken: true,
      },
      /**
       * Sabitlenmişler önce, sonra en yeni. Sıralama VERİTABANINDA yapılıyor,
       * `take: 50`'den sonra istemcide değil: 50 satır kesildikten sonra
       * sıralasaydık, sabitlenmiş ama eski bir sohbet ilk 50'ye giremediği
       * için listeden tamamen düşerdi — sabitlemenin tam tersi.
       */
      orderBy: [{ isPinned: "desc" }, { updatedAt: "desc" }],
      // Liste zaten bu kadarını gösteriyor; sınırsız sorgu gereksiz yük.
      take: 50,
    });

    return sessions.map((session) => ({
      id: session.id,
      // Başlık ilk mesajdan türetiliyor; henüz mesaj yoksa boş olabilir.
      title: session.title ?? "Adsız sohbet",
      updatedAt: session.updatedAt.toISOString(),
      isPinned: session.isPinned,
      isShared: session.shareToken !== null,
    }));
  },

  /**
   * Aşağıdaki İKİ YÖNTEM DE `prisma.update` DEĞİL ham SQL kullanıyor ve sebebi
   * tek: `updatedAt` kolonu şemada `@updatedAt` işaretli, yani Prisma her
   * `update()` çağrısında onu "şimdi"ye çekiyor.
   *
   * Geçmiş listesi `updatedAt`'e göre sıralı. Yeniden adlandırma ya da
   * sabitleme bir SOHBET HAREKETİ değil, bir düzenleme; tarihi tazeleseydi
   * kullanıcı adını değiştirdiği eski bir sohbeti listenin en üstünde bulur,
   * sabitlemeyi kaldırdığı sohbet de aşağı ineceğine yukarı zıplardı.
   *
   * Etiketli şablon kullanıldığı için değerler parametre olarak gidiyor;
   * SQL enjeksiyonu yüzeyi yok. `::uuid` şart — kolon uuid, parametre metin.
   */
  async rename(sessionId, title) {
    if (!(await canMutateSession(sessionId))) return false;

    const { prisma } = await import("@/lib/prisma");
    await prisma.$executeRaw`
      UPDATE public.chat_sessions SET title = ${title} WHERE id = ${sessionId}::uuid
    `;
    return true;
  },

  async setPinned(sessionId, isPinned) {
    if (!(await canMutateSession(sessionId))) return false;

    const { prisma } = await import("@/lib/prisma");
    await prisma.$executeRaw`
      UPDATE public.chat_sessions SET is_pinned = ${isPinned} WHERE id = ${sessionId}::uuid
    `;
    return true;
  },

  async remove(sessionId) {
    if (!(await canMutateSession(sessionId))) return false;

    const { prisma } = await import("@/lib/prisma");
    /**
     * Mesajlar YABANCI ANAHTARLA siliniyor (ON DELETE CASCADE, bkz.
     * prisma/sql/000_schema.sql). Ayrıca `deleteMany` çağırmak hem gereksiz
     * hem de iki ayrı işlem olurdu — arada hata olsa sahipsiz mesajlar kalırdı.
     */
    await prisma.chatSession.delete({ where: { id: sessionId } });
    return true;
  },

  async share(sessionId) {
    if (!(await canMutateSession(sessionId))) return null;

    const { prisma } = await import("@/lib/prisma");

    const existing = await prisma.chatSession.findUnique({
      where: { id: sessionId },
      select: { shareToken: true },
    });

    // Zaten paylaşılmışsa aynı anahtar döner; daha önce gönderilen bağlantı yaşasın.
    if (existing?.shareToken) return existing.shareToken;

    const token = createShareToken();

    /**
     * `updatedAt` bilerek TAZELENMİYOR — `rename`/`setPinned` ile aynı gerekçe:
     * paylaşmak bir sohbet hareketi değil, bir düzenleme. Tazeleseydik eski bir
     * sohbeti paylaşmak onu listenin en üstüne fırlatırdı.
     */
    await prisma.$executeRaw`
      UPDATE public.chat_sessions SET share_token = ${token} WHERE id = ${sessionId}::uuid
    `;
    return token;
  },

  async unshare(sessionId) {
    if (!(await canMutateSession(sessionId))) return false;

    const { prisma } = await import("@/lib/prisma");
    await prisma.$executeRaw`
      UPDATE public.chat_sessions SET share_token = NULL WHERE id = ${sessionId}::uuid
    `;
    return true;
  },

  async transcriptByShareToken(token) {
    const { prisma } = await import("@/lib/prisma");

    /**
     * SAHİPLİK ARANMIYOR ve bu kasıtlı: anahtarın varlığı zaten "sahibi bunu
     * herkese açtı" demek. Yetkilendirme anahtarın kendisi.
     *
     * Buna karşılık dönen alanlar DAR: yalnızca başlık, mesajlar ve tarih.
     * Oturum kimliği, kullanıcı kimliği, bütçe ve tercih verisi DIŞARIDA —
     * paylaşılan şey sohbetin okunabilir hâli, sohbetin kendisi değil. Kimliği
     * de sızdırsaydık bağlantıyı alan kişi sohbete YAZABİLİRDİ
     * (bkz. `canMutateSession`, sahipsiz oturumlarda kimliği bilen herkes
     * değiştirebiliyor).
     */
    const session = await prisma.chatSession.findUnique({
      where: { shareToken: token },
      select: {
        title: true,
        updatedAt: true,
        messages: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            role: true,
            content: true,
            metadata: true,
            createdAt: true,
          },
        },
      },
    });

    if (!session) return null;

    return {
      title: session.title ?? "Adsız sohbet",
      updatedAt: session.updatedAt.toISOString(),
      messages: visibleMessages(session.messages).map(toChatMessage),
    };
  },

  async transcript(sessionId) {
    const { prisma } = await import("@/lib/prisma");
    const { getCurrentUser } = await import("@/lib/supabase/server");

    const session = await prisma.chatSession.findUnique({
      where: { id: sessionId },
      select: {
        userId: true,
        stage: true,
        messages: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            role: true,
            content: true,
            metadata: true,
            createdAt: true,
          },
        },
      },
    });

    if (!session) return null;

    /**
     * Bir hesaba bağlı sohbet YALNIZCA o hesaba açılır.
     *
     * Kimliğin tahmin edilemez olması sahipsiz sohbetler için yeterli bir
     * koruma, ama hesap devreye girdiği anda yetersiz kalıyor: kimlik bir kez
     * paylaşıldığında (kopyalanan URL, eski bir cihaz) hesabın içeriği hesap
     * dışına sızardı.
     */
    if (session.userId !== null) {
      const user = await getCurrentUser();
      if (user?.id !== session.userId) return null;
    }

    const visible = visibleMessages(session.messages);
    const messages: ChatMessage[] = visible.map(toChatMessage);

    /**
     * Hızlı yanıtlar YALNIZCA son mesaja eklenir.
     *
     * Geçmişteki her soruya ait butonları yeniden çizmek, kullanıcıyı
     * sohbetin ortasına cevap vermeye davet ederdi — oysa o soru çoktan
     * cevaplanmış. Son mesajınkiler ise hâlâ geçerli: konuşma orada kaldı.
     */
    const lastMetadata = (visible.at(-1)?.metadata ?? {}) as {
      quickReplies?: string[];
    };

    const last = messages.at(-1);
    if (last && lastMetadata.quickReplies?.length) {
      last.quickReplies = lastMetadata.quickReplies;
    }

    return { stage: session.stage, messages };
  },

  async recent(sessionId, limit) {
    const { prisma } = await import("@/lib/prisma");

    /**
     * Sıralama İKİ ANAHTARLI ve bu şart: `createdAt` varsayılanı `now()`,
     * PostgreSQL'de ise `now()` İŞLEMİN BAŞLADIĞI andır. Kullanıcı ve asistan
     * mesajları tek bir `$transaction` içinde yazıldığı için ikisinin damgası
     * BİREBİR AYNI oluyor ve tek anahtarla sıralandığında turun hangisiyle
     * başladığı belirsiz kalıyor. Sohbeti ters sırada okumak, atıfları
     * çözmeye çalışan modeli düpedüz yanıltır.
     *
     * `id` bu belirsizliği kaldırıyor: UUIDv7 zaman damgası taşır ve aynı
     * milisaniyede bile artan sırada üretilir.
     */
    const rows = await prisma.message.findMany({
      where: { sessionId, role: { not: "SYSTEM" } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: { role: true, content: true },
    });

    // Sorgu en yeniden geriye gidiyor; model sohbeti kronolojik okumalı.
    return toTurns(rows.reverse());
  },
};

// ---------------------------------------------------------------------------
// Seçim
// ---------------------------------------------------------------------------

/**
 * Ortama göre uygun saklama birimini döndürür.
 *
 * `DATABASE_URL` yoksa uygulama çökmek yerine bellek moduna düşer; böylece
 * Supabase bağlantısı kurulmadan da sohbet uçtan uca denenebilir.
 */
export function getChatStore(): ChatStore {
  if (process.env.DATABASE_URL) return prismaStore;

  if (process.env.NODE_ENV === "production") {
    console.warn(
      "[session-store] DATABASE_URL tanımlı değil — oturumlar bellekte tutuluyor. " +
        "Üretimde bu veri kaybına yol açar.",
    );
  }

  return memoryStore;
}

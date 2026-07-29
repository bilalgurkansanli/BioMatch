import type { Prisma } from "@/generated/prisma/client";
import type {
  ChatMessage,
  ConversationStage,
  RecommendedProduct,
} from "@/types/chat";

import type { ConversationState, ShownProduct } from "./conversation";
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
 * Bellek modunda mesaj dökümü. Geçmiş kenar çubuğunun veritabanısız
 * geliştirmede de çalışması için tutulur; süreç kapanınca kaybolur.
 */
interface MemoryTranscript extends SessionTranscript {
  title: string;
  updatedAt: string;
}

const memoryTranscripts =
  globalForStore.biomatchTranscripts ?? new Map<string, MemoryTranscript>();

if (process.env.NODE_ENV !== "production") {
  globalForStore.biomatchTranscripts = memoryTranscripts;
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
      title: existing?.title ?? deriveTitle(userMessage),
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
        return entry ? { id, title: entry.title, updatedAt: entry.updatedAt } : null;
      })
      .filter((entry): entry is SessionSummary => entry !== null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async transcript(sessionId) {
    const entry = memoryTranscripts.get(sessionId);
    return entry ? { stage: entry.stage, messages: entry.messages } : null;
  },
};

// ---------------------------------------------------------------------------
// Prisma tabanlı uygulama (üretim)
// ---------------------------------------------------------------------------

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
      select: { id: true, title: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      // Liste zaten bu kadarını gösteriyor; sınırsız sorgu gereksiz yük.
      take: 50,
    });

    return sessions.map((session) => ({
      id: session.id,
      // Başlık ilk mesajdan türetiliyor; henüz mesaj yoksa boş olabilir.
      title: session.title ?? "Adsız sohbet",
      updatedAt: session.updatedAt.toISOString(),
    }));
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

    /**
     * `SYSTEM` mesajları kullanıcıya gösterilmez (bkz. types/chat.ts);
     * geçmiş yeniden çizilirken de gösterilmemeli.
     */
    const visible = session.messages.filter((message) => message.role !== "SYSTEM");

    const messages: ChatMessage[] = visible.map((message) => {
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
    });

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

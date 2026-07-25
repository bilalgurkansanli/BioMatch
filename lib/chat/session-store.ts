import type { Prisma } from "@/generated/prisma/client";
import type { ChatMessage, ConversationStage } from "@/types/chat";

import type { ConversationState } from "./conversation";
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

export interface ChatStore {
  create(): Promise<ConversationState>;
  load(sessionId: string): Promise<ConversationState | null>;
  persist(input: PersistInput): Promise<void>;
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

/**
 * JSONB'den okunan değeri güvenle çözer.
 *
 * Eski satırlar düz sözlük biçiminde ({ usage: "gaming" }); yeni satırlar
 * { answers, plan } biçiminde. İkisi de desteklenir — eski oturumlar
 * bozulmadan çalışmaya devam eder.
 */
function toStoredPreferences(value: unknown): StoredPreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { answers: {}, plan: null };
  }

  const record = value as Record<string, unknown>;

  // Yeni biçim
  if ("answers" in record) {
    return {
      answers: toStringRecord(record.answers),
      plan: isCategoryPlan(record.plan) ? record.plan : null,
    };
  }

  // Eski biçim: düz sözlük, plan yok
  return { answers: toStringRecord(record), plan: null };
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

const memoryStore: ChatStore = {
  async create() {
    const state = emptyState(createId());
    memorySessions.set(state.id, state);
    return state;
  },

  async load(sessionId) {
    return memorySessions.get(sessionId) ?? null;
  },

  async persist({ state }) {
    // Mesaj geçmişi bellek modunda saklanmaz; istemci zaten kendi listesini tutar.
    memorySessions.set(state.id, state);
  },
};

// ---------------------------------------------------------------------------
// Prisma tabanlı uygulama (üretim)
// ---------------------------------------------------------------------------

const prismaStore: ChatStore = {
  async create() {
    const { prisma } = await import("@/lib/prisma");

    const session = await prisma.chatSession.create({
      // userId bilerek boş: anonim sohbet desteklenir, kullanıcı giriş
      // yaptığında oturum kendisine bağlanabilir (bkz. prisma/schema.prisma).
      data: { stage: "GREETING" },
      select: { id: true },
    });

    return emptyState(session.id);
  },

  async load(sessionId) {
    const { prisma } = await import("@/lib/prisma");

    const session = await prisma.chatSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        productCategory: true,
        budgetMin: true,
        budgetMax: true,
        preferences: true,
      },
    });

    if (!session) return null;

    const stored = toStoredPreferences(session.preferences);

    return {
      id: session.id,
      productCategory: session.productCategory,
      plan: stored.plan,
      budgetMin: toNumber(session.budgetMin),
      budgetMax: toNumber(session.budgetMax),
      preferences: stored.answers,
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

import { NextResponse } from "next/server";
import { z } from "zod";

import {
  applyRefinement,
  applyUnderstanding,
  categoryPrompt,
  disallowedMessage,
  isResetRequest,
  offTopicMessage,
  pendingQuestion,
  productFilters,
  questionMessage,
  recommendationMessage,
  resetState,
  stageFor,
  type ConversationState,
} from "@/lib/chat/conversation";
import { buildCategoryPlan, type CategoryPlan } from "@/lib/chat/plan";
import { toCategoryKey } from "@/lib/chat/safety";
import { getChatStore } from "@/lib/chat/session-store";
import { toPriorityMode, understand } from "@/lib/chat/understand";
import { fetchProducts } from "@/lib/products/fetch";
import { scoreProducts, toRecommendations } from "@/lib/recommendation/score";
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
 * ---------------------------------------------------------------------------
 */

/** Node.js çalışma zamanı gerekli: Prisma ve pg sürücüsü Edge'de çalışmaz. */
export const runtime = "nodejs";

const RequestSchema = z.object({
  sessionId: z.string().min(1).nullable(),
  message: z.string().trim().min(1).max(2000),
});

/** Döndürülecek en fazla ürün sayısı. */
const RECOMMENDATION_LIMIT = 3;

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

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();

  return request.headers.get("x-real-ip") ?? "local";
}

/** İstek sınır içindeyse true döner ve isteği kaydeder. */
function allowRequest(key: string): boolean {
  const now = Date.now();
  const recent = (rateBuckets.get(key) ?? []).filter(
    (timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS,
  );

  if (recent.length >= RATE_LIMIT_MAX) {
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
  if (!allowRequest(clientKey(request))) {
    return NextResponse.json(
      { error: "Çok fazla istek gönderdin. Bir dakika sonra tekrar dener misin?" },
      { status: 429, headers: { "retry-after": "60" } },
    );
  }

  // --- 1. Girdi doğrulama ---------------------------------------------------
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Geçersiz istek.", issues: z.treeifyError(parsed.error) },
      { status: 400 },
    );
  }

  const { sessionId, message } = parsed.data;
  const store = getChatStore();

  try {
    // --- 2. Oturumu yükle veya oluştur -------------------------------------
    // Bilinmeyen bir sessionId geldiğinde hata vermek yerine yeni oturum
    // açıyoruz: sohbetin kopması, kimliğin kaybolmasından kötü bir deneyim.
    let state: ConversationState =
      (sessionId ? await store.load(sessionId) : null) ?? (await store.create());

    const wasReset = isResetRequest(message);
    let reply: ChatMessage | null = null;

    if (wasReset) {
      state = resetState(state);
    } else {
      // --- 3-4. Anla ------------------------------------------------------
      const asked = pendingQuestion(state);
      const understanding = await understand(message, asked);

      // --- 5. Alışveriş dışı niyetler --------------------------------------
      // Durum DEĞİŞTİRİLMEZ: konu dışı bir mesaj sohbetin ilerleyişini bozmamalı.
      if (understanding.intent === "off_topic") {
        const { content, quickReplies } = offTopicMessage();
        reply = assistantMessage(content, { quickReplies });
      } else if (understanding.intent === "disallowed") {
        const { content, quickReplies } = disallowedMessage();
        reply = assistantMessage(content, { quickReplies });
      } else {
        // --- 6. Yeni ürün adı geldiyse plan üret ---------------------------
        let newPlan: CategoryPlan | null = null;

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

        if (understanding.categoryLabel && !answeringPendingQuestion) {
          const incomingKey = toCategoryKey(understanding.categoryLabel);

          // Aynı kategoriyse planı yeniden üretmeye gerek yok.
          if (incomingKey && incomingKey !== state.productCategory) {
            const result = await buildCategoryPlan(understanding.categoryLabel);

            if (result.disallowed) {
              const { content, quickReplies } = disallowedMessage();
              reply = assistantMessage(content, { quickReplies });
            } else {
              newPlan = result.plan;
            }
          }
        }

        if (!reply) {
          // --- 7. Duruma uygula ------------------------------------------
          state = applyUnderstanding(state, understanding, asked, newPlan);

          const refined = applyRefinement(state, message);
          if (refined) state = refined;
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
        // --- Tavsiye aşaması: getir -> skorla -> ilk 3 --------------------
        // stageFor bu dalda planın dolu olduğunu garanti eder.
        const plan = state.plan!;

        const { products, relaxed } = await fetchProducts({
          plan,
          budgetMin: state.budgetMin,
          budgetMax: state.budgetMax,
          preferences: productFilters(state),
        });

        const scored = scoreProducts(
          products,
          toPriorityMode(state.preferences.priority),
        );
        const recommendations = toRecommendations(scored, RECOMMENDATION_LIMIT);

        const { content, quickReplies } = recommendationMessage(
          state,
          recommendations,
          relaxed,
        );

        reply = assistantMessage(content, { recommendations, quickReplies });
      }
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

    const body: ChatResponseBody = {
      sessionId: state.id,
      stage,
      message: reply,
    };

    return NextResponse.json(body);
  } catch (cause) {
    console.error("[api/chat] Beklenmeyen hata.", cause);

    return NextResponse.json(
      { error: "Asistan şu an yanıt veremiyor. Lütfen tekrar deneyin." },
      { status: 500 },
    );
  }
}

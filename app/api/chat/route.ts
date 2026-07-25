import { NextResponse } from "next/server";
import { z } from "zod";

import {
  applyRefinement,
  applyUnderstanding,
  categoryPrompt,
  isResetRequest,
  pendingQuestion,
  productFilters,
  questionMessage,
  recommendationMessage,
  resetState,
  stageFor,
  type ConversationState,
} from "@/lib/chat/conversation";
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
 *   1. Girdiyi doğrula (zod)
 *   2. Oturumu yükle veya oluştur
 *   3. Bekleyen soruyu tespit et
 *   4. Mesajı anla (Claude veya kural tabanlı) ve duruma uygula
 *   5. Yeni aşamaya göre ya bir soru sor ya da ürünleri getirip skorla
 *   6. Durumu ve mesajları kalıcılaştır
 *   7. Yanıtı döndür
 *
 * İş mantığının tamamı lib/ altındaki saf fonksiyonlarda; bu dosya yalnızca
 * onları sıraya dizer ve HTTP ile konuşur.
 * ---------------------------------------------------------------------------
 */

/** Node.js çalışma zamanı gerekli: Prisma ve pg sürücüsü Edge'de çalışmaz. */
export const runtime = "nodejs";

/** İstek gövdesi şeması — `ChatRequestBody` tipinin çalışma zamanı karşılığı. */
const RequestSchema = z.object({
  sessionId: z.string().min(1).nullable(),
  message: z.string().trim().min(1).max(2000),
});

/** Döndürülecek en fazla ürün sayısı. */
const RECOMMENDATION_LIMIT = 3;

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
  // --- 1. Girdi doğrulama ---------------------------------------------------
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Geçersiz JSON gövdesi." },
      { status: 400 },
    );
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
    // açıyoruz: kullanıcı için sohbetin kopması, kimliğin kaybolmasından
    // daha kötü bir deneyim.
    let state: ConversationState =
      (sessionId ? await store.load(sessionId) : null) ?? (await store.create());

    // --- 3-4. Anla ve duruma uygula ----------------------------------------
    const wasReset = isResetRequest(message);

    if (wasReset) {
      state = resetState(state);
    } else {
      const asked = pendingQuestion(state);
      const understanding = await understand(message, asked);
      state = applyUnderstanding(state, understanding, asked);

      // Tavsiye sonrası iyileştirme istekleri ("daha ucuzları göster") bekleyen
      // bir soruya cevap olmadığı için ayrıca ele alınır.
      const refined = applyRefinement(state, message);
      if (refined) state = refined;
    }

    const stage = stageFor(state);

    // --- 5. Yanıtı üret ----------------------------------------------------
    let reply: ChatMessage;

    if (stage === "PRODUCT_TYPE") {
      // Sıfırlama isteğinde "anlayamadım" demek yanlış olur.
      const { content, quickReplies } = categoryPrompt(!wasReset);
      reply = assistantMessage(content, { quickReplies });
    } else if (stage === "PRIORITIES") {
      const question = pendingQuestion(state);
      // stageFor zaten bekleyen soru olduğunu garanti ediyor; tip daraltması için.
      const { content, quickReplies } = question
        ? questionMessage(state, question)
        : categoryPrompt(false);

      reply = assistantMessage(content, { quickReplies });
    } else {
      // --- Tavsiye aşaması: getir -> skorla -> ilk 3 --------------------------
      const { products, relaxed } = await fetchProducts({
        category: state.productCategory!,
        budgetMin: state.budgetMin,
        budgetMax: state.budgetMax,
        // Yalnızca ürün etiketiyle eşleşebilecek cevaplar; "priority"/"budget"
        // gibi akış değerleri filtreye girmemeli.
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

    // --- 6. Kalıcılaştır ----------------------------------------------------
    // Kayıt başarısız olsa bile kullanıcıya yanıt dönmeli: sohbet, telemetriden
    // daha önceliklidir.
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

    // --- 7. Yanıt -----------------------------------------------------------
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

import { NextResponse } from "next/server";

import { getChatStore } from "@/lib/chat/session-store";
import type { ChatMessage, ConversationStage } from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * GET /api/sessions/{id} — bir oturumun dökümü
 * ---------------------------------------------------------------------------
 * Kenar çubuğundan eski bir sohbete tıklandığında çağrılır. Mesajların yanında
 * `stage` de döner: kullanıcı sohbete kaldığı yerden devam edebilmeli, arayüz
 * de adım göstergesini doğru çizebilmeli.
 * ---------------------------------------------------------------------------
 */

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SessionTranscriptResponse {
  stage: ConversationStage;
  messages: ChatMessage[];
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;

  if (!UUID.test(id)) {
    return NextResponse.json({ error: "Geçersiz oturum." }, { status: 400 });
  }

  try {
    const store = await getChatStore();
    const transcript = await store.transcript(id);

    if (!transcript) {
      return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 404 });
    }

    return NextResponse.json(transcript satisfies SessionTranscriptResponse);
  } catch (cause) {
    console.error("[sessions] Döküm okunamadı.", cause);
    return NextResponse.json({ error: "Oturum açılamadı." }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";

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
  /** Konuşulan ürün kategorisinin adı; belirlenmemişse yok. */
  title?: string;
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

/**
 * Başlığın azami uzunluğu.
 *
 * Kenar çubuğu zaten kırpıyor, ama sınır SUNUCUDA da olmalı: arayüzün
 * `maxLength`'i yalnızca bir kolaylık, isteği elle kuran biri onu görmez.
 * 80, otomatik türetilen başlığın sınırının (60) biraz üstünde — kullanıcı
 * kendi verdiği adda biraz daha serbest olsun.
 */
const MAX_TITLE_LENGTH = 80;

/**
 * En az bir alan gerekli; ikisi birden de gelebilir.
 *
 * `.strict()` DEĞİL ama alanlar beyaz listede: tanınmayan anahtarlar sessizce
 * düşer ve hiçbir şey yapmaz. Boş gövde `refine` ile reddediliyor — sessizce
 * 200 dönüp hiçbir şey yapmamak, çağıranı yanıltır.
 */
const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(MAX_TITLE_LENGTH).optional(),
    isPinned: z.boolean().optional(),
  })
  .refine(
    (body) => body.title !== undefined || body.isPinned !== undefined,
    "Değiştirilecek bir alan gönderilmedi.",
  );

/**
 * PATCH /api/sessions/{id} — yeniden adlandır ve/veya sabitle.
 *
 * Yetki depo katmanında (bkz. lib/chat/session-store.ts, `canMutateSession`):
 * bir hesaba bağlı sohbete yalnızca o hesap dokunabilir. Yetki yoksa 404
 * dönülüyor, 403 değil — "bu kimlik var ama senin değil" demek, elinde kimlik
 * olan birine o sohbetin varlığını doğrulamak olurdu.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;

  if (!UUID.test(id)) {
    return NextResponse.json({ error: "Geçersiz oturum." }, { status: 400 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Başlık 1-80 karakter olmalı." },
      { status: 400 },
    );
  }

  try {
    const store = await getChatStore();
    const { title, isPinned } = parsed.data;

    /**
     * İki alan İKİ AYRI çağrı. Tek bir `update` yerine böyle olmasının sebebi
     * depo arayüzünün dar kalması: `rename` ve `setPinned` ayrı ayrı da
     * çağrılabilen, tek iş yapan yöntemler.
     */
    if (title !== undefined) {
      const ok = await store.rename(id, title);
      if (!ok) {
        return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 404 });
      }
    }

    if (isPinned !== undefined) {
      const ok = await store.setPinned(id, isPinned);
      if (!ok) {
        return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 404 });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (cause) {
    console.error("[sessions] Güncellenemedi.", cause);
    return NextResponse.json({ error: "Sohbet güncellenemedi." }, { status: 500 });
  }
}

/**
 * DELETE /api/sessions/{id} — sohbeti ve mesajlarını kalıcı olarak siler.
 *
 * GERİ ALINAMAZ; arayüz bu yüzden önce onay soruyor (bkz. ChatSidebar).
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;

  if (!UUID.test(id)) {
    return NextResponse.json({ error: "Geçersiz oturum." }, { status: 400 });
  }

  try {
    const store = await getChatStore();
    const ok = await store.remove(id);

    if (!ok) {
      return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (cause) {
    console.error("[sessions] Silinemedi.", cause);
    return NextResponse.json({ error: "Sohbet silinemedi." }, { status: 500 });
  }
}

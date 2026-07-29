import { NextResponse } from "next/server";

import { getChatStore } from "@/lib/chat/session-store";

/**
 * ---------------------------------------------------------------------------
 * /api/sessions/{id}/share — paylaşım bağlantısını aç / kapat
 * ---------------------------------------------------------------------------
 * POST   -> anahtar üretir (varsa mevcudunu döndürür) ve tam URL'i verir
 * DELETE -> anahtarı siler; daha önce gönderilmiş bağlantılar ölür
 *
 * YETKİ depo katmanında (`canMutateSession`): sohbeti yalnızca sahibi
 * paylaşabilir. Yetkisizde 404 dönülüyor, 403 değil — "bu kimlik var ama senin
 * değil" demek, elinde kimlik olan birine o sohbetin varlığını doğrulamak
 * olurdu (aynı gerekçe PATCH/DELETE için de geçerli).
 *
 * URL sunucuda kuruluyor, istemcide değil: `window.location.origin` kullanmak
 * kullanıcının adres çubuğundaki hâle güvenmek demek ve önizleme dağıtımlarında
 * yanlış alan adı üretirdi.
 * ---------------------------------------------------------------------------
 */

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Paylaşılan bağlantının mutlak adresi.
 *
 * `NEXT_PUBLIC_SITE_URL` tanımlıysa o kullanılır; değilse isteğin kendi
 * kaynağına düşülür. İkinci yol vekil arkasında yanlış olabilir, o yüzden
 * üretimde değişken tanımlanmalı — ama tanımlı değil diye özelliği tamamen
 * kapatmak, çalışabilecek bir şeyi çalıştırmamak olurdu.
 */
function shareUrl(request: Request, token: string): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const origin = configured || new URL(request.url).origin;

  return `${origin.replace(/\/$/, "")}/s/${token}`;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;

  if (!UUID.test(id)) {
    return NextResponse.json({ error: "Geçersiz oturum." }, { status: 400 });
  }

  try {
    const store = await getChatStore();
    const token = await store.share(id);

    if (!token) {
      return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 404 });
    }

    return NextResponse.json({ url: shareUrl(request, token) });
  } catch (cause) {
    console.error("[share] Bağlantı üretilemedi.", cause);
    return NextResponse.json(
      { error: "Paylaşım bağlantısı oluşturulamadı." },
      { status: 500 },
    );
  }
}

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
    const ok = await store.unshare(id);

    if (!ok) {
      return NextResponse.json({ error: "Oturum bulunamadı." }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (cause) {
    console.error("[share] Bağlantı iptal edilemedi.", cause);
    return NextResponse.json(
      { error: "Paylaşım kaldırılamadı." },
      { status: 500 },
    );
  }
}

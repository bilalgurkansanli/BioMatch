import { NextResponse } from "next/server";

import { getChatStore, type SessionSummary } from "@/lib/chat/session-store";

/**
 * ---------------------------------------------------------------------------
 * GET /api/sessions?ids=a,b,c — geçmiş listesi
 * ---------------------------------------------------------------------------
 * Kimlikler İSTEMCİDEN gelir. Sunucu "bu kullanıcının oturumları" diye bir
 * sorgu yapamaz: oturumlar anonim, `userId` boş. Tarayıcı kendi açtığı
 * oturumların kimliklerini `localStorage`'da tutar ve burada özetlerini ister.
 *
 * GÜVENLİK: kimliği bilen içeriği görebilir. Bu, mevcut `POST /api/chat`
 * davranışıyla aynı seviye — orada da oturum kimliğiyle sohbete devam
 * edilebiliyor. Kimlikler UUIDv7; tahmin edilemez.
 *
 * Giriş özelliği eklendiğinde bu rota `userId` üzerinden sorgulamaya
 * çevrilmeli; o zaman istemcinin liste tutmasına gerek kalmaz.
 * ---------------------------------------------------------------------------
 */

export const runtime = "nodejs";

/**
 * Tek istekte sorulabilecek en fazla oturum.
 *
 * Sınır olmadan istemci binlerce kimlik gönderip ağır bir `IN (...)` sorgusu
 * yaptırabilirdi. Kenar çubuğu zaten bu kadarını göstermiyor.
 */
const MAX_IDS = 50;

/** UUID biçiminde olmayan girdiler sorguya hiç girmez. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SessionListResponse {
  sessions: SessionSummary[];
}

export async function GET(request: Request): Promise<Response> {
  const raw = new URL(request.url).searchParams.get("ids") ?? "";

  const ids = raw
    .split(",")
    .map((id) => id.trim())
    .filter((id) => UUID.test(id))
    .slice(0, MAX_IDS);

  if (ids.length === 0) {
    return NextResponse.json({ sessions: [] } satisfies SessionListResponse);
  }

  try {
    const store = await getChatStore();
    const sessions = await store.summaries(ids);

    return NextResponse.json({ sessions } satisfies SessionListResponse);
  } catch (cause) {
    console.error("[sessions] Liste okunamadı.", cause);

    /**
     * Geçmiş okunamazsa BOŞ liste döner, hata değil: kenar çubuğu ikincil bir
     * özellik, sohbetin kendisini engellememeli.
     */
    return NextResponse.json({ sessions: [] } satisfies SessionListResponse);
  }
}

import { NextResponse } from "next/server";

import { getChatStore, type SessionSummary } from "@/lib/chat/session-store";

/**
 * ---------------------------------------------------------------------------
 * GET /api/sessions?ids=a,b,c — geçmiş listesi
 * ---------------------------------------------------------------------------
 * Liste GİRİŞ YAPMIŞ kullanıcının oturumlarıdır ve sorgu `userId` üzerinden
 * yapılır (bkz. lib/chat/session-store.ts, `summaries`). Yani geçmiş cihaza
 * değil hesaba bağlı: başka bilgisayardan giren aynı sohbetleri görür.
 *
 * `ids` yine de kabul ediliyor ama artık ikincil: kullanıcının giriş yapmadan
 * ÖNCE açtığı, henüz hesabına devredilmemiş oturumları listeye katmak için.
 * Boş gelmesi bir hata değil — giriş yapmış kullanıcının listesi onsuz da dolu.
 *
 * GÜVENLİK: `ids` ile gelen oturumlardan yalnızca SAHİPSİZ olanlar döner. Bir
 * sohbet bir hesaba bağlandıktan sonra o hesabın verisidir; kimliği elinde
 * tutan ama o hesaba giriş yapmamış birine gösterilmez.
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

  /**
   * BOŞ `ids` ile de devam edilir.
   *
   * Eskiden burada erken dönülüyordu; o hâliyle giriş yapmış bir kullanıcının
   * başka cihazdaki geçmişi asla görünmüyordu — tarayıcıda kimlik yoksa sorgu
   * hiç çalışmıyordu. Sahipsiz oturum + girişsiz kullanıcı durumunda boş liste
   * dönmeyi depo katmanı zaten hallediyor.
   */
  try {
    const store = await getChatStore();
    const sessions = await store.summaries(ids);

    return NextResponse.json({ sessions } satisfies SessionListResponse);
  } catch (cause) {
    console.error("[sessions] Liste okunamadı.", cause);

    /**
     * HATA, BOŞ LİSTE DEĞİL.
     *
     * Burası bir dönem `{ sessions: [] }` dönüyordu ve gerekçesi makuldü:
     * kenar çubuğu ikincil bir özellik, sohbetin kendisini engellememeli. Ama
     * bedeli ağır çıktı — "hiç sohbetin yok" ile "sohbetlerin okunamadı" aynı
     * ekrana dönüşüyordu (gözlemlendi 2026-07-29: veritabanında `is_pinned`
     * kolonu eksikken kullanıcı 17 sohbetinin SİLİNDİĞİNİ sandı; kayıp yoktu,
     * sorgu patlıyordu).
     *
     * Veri kaybı sanılan bir arıza, arıza sanılan bir veri kaybından çok daha
     * pahalıya mal olur. Sohbet akışı yine engellenmiyor: bu uç nokta yalnızca
     * kenar çubuğunu besliyor, `/api/chat` bundan bağımsız çalışıyor.
     */
    return NextResponse.json(
      { error: "Sohbet geçmişi şu anda okunamıyor." },
      { status: 503 },
    );
  }
}

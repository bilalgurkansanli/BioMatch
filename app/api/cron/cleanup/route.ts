import { NextResponse } from "next/server";

import { purgeExpired } from "@/lib/chat/purge";

/**
 * ---------------------------------------------------------------------------
 * GET /api/cron/cleanup — günlük bakım
 * ---------------------------------------------------------------------------
 * Vercel Cron tarafından günde bir çağrılır (bkz. vercel.json). Yaptığı iş
 * `purgeExpired` içinde anlatılıyor: eski sohbetleri ve süresi geçmiş ürün
 * önbelleğini siler, bu arada Supabase projesini uyanık tutar.
 *
 * GÜVENLİK: Vercel Cron istekleri `Authorization: Bearer $CRON_SECRET`
 * başlığıyla gelir. `CRON_SECRET` tanımlıysa başlık DOĞRULANIR — aksi hâlde
 * bu adres herkese açık bir "veritabanını temizle" düğmesi olurdu.
 *
 * `CRON_SECRET` tanımlı değilse rota çalışmayı REDDEDER. Sessizce açık
 * bırakmak, yapılandırma unutulduğunda fark edilmeyen bir açık demek olurdu.
 * ---------------------------------------------------------------------------
 */

export const runtime = "nodejs";

/** Silme sorguları büyük tablolarda uzun sürebilir. */
export const maxDuration = 60;

export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;

  if (!secret) {
    console.error("[cron] CRON_SECRET tanımlı değil; temizlik çalıştırılmadı.");
    return NextResponse.json({ error: "Yapılandırılmadı." }, { status: 503 });
  }

  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Yetkisiz." }, { status: 401 });
  }

  try {
    const result = await purgeExpired();

    console.info(
      `[cron] Temizlik: ${result.sessions} sohbet, ` +
        `${result.products} önbellek satırı silindi.`,
    );

    return NextResponse.json(result);
  } catch (cause) {
    console.error("[cron] Temizlik başarısız.", cause);
    return NextResponse.json({ error: "Temizlik başarısız." }, { status: 500 });
  }
}

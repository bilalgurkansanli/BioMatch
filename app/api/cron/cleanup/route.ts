import { NextResponse } from "next/server";

import { purgeExpired } from "@/lib/chat/purge";

/**
 * ---------------------------------------------------------------------------
 * GET /api/cron/cleanup — düzenli bakım
 * ---------------------------------------------------------------------------
 * Vercel Cron tarafından çağrılır (bkz. vercel.json). Yaptığı iş `purgeExpired`
 * içinde anlatılıyor: eski sohbetleri ve süresi geçmiş ürün önbelleğini siler,
 * bu arada Supabase projesini uyanık tutar.
 *
 * ---------------------------------------------------------------------------
 * ZAMANLAMA: `0 3 * / 5 * *` — ve seçilme gerekçesi
 * ---------------------------------------------------------------------------
 * (Yukarıdaki ifade boşluksuz yazılır; buradaki boşluklar yalnızca blok
 * yorumunun erken kapanmaması için.)
 *
 * Ayın 1, 6, 11, 16, 21, 26 ve 31'inde saat 03:00'te çalışır. Aralarda EN FAZLA
 * 5 gün var ve bu şart: Supabase ücretsiz projeyi 7 gün hareketsiz kalırsa
 * duraklatıyor. Duraklamış bir veritabanı, sohbetin ilk isteğinde zaman aşımı
 * demek.
 *
 * Altı günlük aralık (`* / 6`) DENENMEDİ VE KULLANILMADI, çünkü ay sonunda
 * tuzağı var: 25'inden sonraki çalışma bir sonraki ayın 1'ine düşüyor ve 31
 * günlük aylarda arayı tam 7 güne çıkarıyor — yani tam eşiğe değiyor.
 *
 * BU AÇIKLAMA NEDEN BURADA, `vercel.json` İÇİNDE DEĞİL: bir dönem orada bir
 * `comment` alanı olarak duruyordu ve Vercel dağıtımı REDDETTİ — `crons`
 * şeması fazladan alan kabul etmiyor ("should NOT have additional property").
 * JSON da yorum taşıyamadığı için gerekçenin tek durabileceği yer, o zamanlamayı
 * uygulayan kodun yanı.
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

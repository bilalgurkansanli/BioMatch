import { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * ---------------------------------------------------------------------------
 * GET /auth/callback — Google dönüşü
 * ---------------------------------------------------------------------------
 * Supabase, Google'dan dönen kullanıcıyı buraya `?code=` ile gönderir. Kod
 * burada oturum çerezine çevrilir.
 * ---------------------------------------------------------------------------
 */

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  const { searchParams, origin } = new URL(request.url);

  const code = searchParams.get("code");

  /**
   * `next` parametresi AÇIK YÖNLENDİRME açığıdır: dışarıdan gelen tam bir URL
   * kabul edilirse saldırgan kullanıcıyı giriş sonrası kendi sitesine
   * yollayabilir. Yalnızca `/` ile başlayan ve `//` ile başlamayan göreli
   * yollar kabul edilir.
   */
  /**
   * Varsayılan hedef `/` DEĞİL `/sohbet`. Google'dan yeni dönmüş bir kullanıcı
   * girişi sohbet için yaptı; onu ana sayfadaki tanıtım metnine bırakmak,
   * tamamladığı işin karşılığını vermemek olurdu.
   */
  const requested = searchParams.get("next") ?? "/sohbet";
  const next =
    requested.startsWith("/") && !requested.startsWith("//") ? requested : "/";

  if (!code) {
    return NextResponse.redirect(`${origin}${next}?auth=eksik_kod`);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      // Hata mesajı kullanıcıya YANSITILMAZ; sağlayıcı detayı sızdırabilir.
      console.warn("[auth] Kod oturuma çevrilemedi.", error.message);
      return NextResponse.redirect(`${origin}${next}?auth=hata`);
    }

    return NextResponse.redirect(`${origin}${next}`);
  } catch (cause) {
    console.error("[auth] Callback başarısız.", cause);
    return NextResponse.redirect(`${origin}${next}?auth=hata`);
  }
}

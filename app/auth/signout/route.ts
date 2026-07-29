import { NextResponse } from "next/server";

import { SIGNED_OUT_PARAM } from "@/lib/auth/signed-out";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * ---------------------------------------------------------------------------
 * POST /auth/signout — çıkış
 * ---------------------------------------------------------------------------
 * POST, GET değil: çıkış durum değiştiren bir işlem. GET olsaydı sayfadaki
 * herhangi bir `<img src="/auth/signout">` kullanıcıyı oturumdan atardı.
 * ---------------------------------------------------------------------------
 */

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const { origin } = new URL(request.url);

  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  } catch (cause) {
    console.warn("[auth] Çıkış sırasında hata.", cause);
  }

  return NextResponse.redirect(`${origin}/?${SIGNED_OUT_PARAM}=1`, {
    status: 303,
  });
}

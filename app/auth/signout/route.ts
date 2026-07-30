import { NextResponse } from "next/server";

import { GUEST_COOKIE } from "@/lib/auth/gate";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * ---------------------------------------------------------------------------
 * POST /auth/signout — çıkış
 * ---------------------------------------------------------------------------
 * POST, GET değil: çıkış durum değiştiren bir işlem. GET olsaydı sayfadaki
 * herhangi bir `<img src="/auth/signout">` kullanıcıyı oturumdan atardı.
 *
 * ÇIKIŞTAN SONRA GİRİŞ EKRANINA gidilir, sohbete değil. Çıkan kullanıcı artık
 * misafirdir ve misafirin ne kadar hakkı olduğunu anlatan tek yer o ekran.
 *
 * "Misafir olarak devam et" işareti de SİLİNİYOR ve bu iş artık SUNUCUDA
 * yapılıyor. Eskiden çıkış adrese bir parametre ekleyip işaretin silinmesini
 * tarayıcıdaki bir efekte bırakıyordu; o efekt çalışmazsa (ya da kullanıcı
 * araya başka bir gezinme sıkıştırırsa) çıkış, kullanıcıyı doğrudan misafir
 * sohbetine düşürüyordu. Çerezi burada silmek o boşluğu kapatıyor.
 *
 * ONAY ÇEREZİ SİLİNMEZ: politikaları okuyup onaylamış olmak, hesaptan çıkmakla
 * geçersizleşen bir şey değil (bkz. lib/auth/gate.ts).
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

  const response = NextResponse.redirect(`${origin}/login`, { status: 303 });

  /**
   * `Max-Age=0` ile silme: yalnızca değeri boşaltmak yetmezdi, çerez varlığını
   * sürdürür ve kapı onu "1 değil" diye okusa bile tarayıcıda gereksiz bir kayıt
   * kalırdı.
   */
  response.cookies.set(GUEST_COOKIE, "", { path: "/", maxAge: 0 });

  return response;
}

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * ---------------------------------------------------------------------------
 * Oturum tazeleme
 * ---------------------------------------------------------------------------
 * Supabase erişim jetonu kısa ömürlüdür. Middleware her istekte onu yeniler ve
 * yenilenen çerezi yanıta yazar — Server Component'ler çerez yazamadığı için
 * bu iş buraya ait.
 *
 * Middleware HİÇBİR sayfayı korumaz. Giriş bilinçli olarak İSTEĞE BAĞLI:
 * sohbet anonim çalışır, giriş yalnızca geçmişi cihazlar arası taşır. Kapıya
 * kilit koymak, ürünün kendini kanıtlamadan üyelik istemesi olurdu.
 * ---------------------------------------------------------------------------
 */

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Auth yapılandırılmamışsa middleware hiçbir şey yapmaz.
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }

        response = NextResponse.next({ request });

        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Bu çağrı jetonu tazeler; dönen değer burada kullanılmaz.
  await supabase.auth.getUser();

  return response;
}

export const config = {
  /**
   * Statik varlıklar ve görsel optimizasyonu dışarıda: her PNG için oturum
   * tazelemek gereksiz gecikme ve gereksiz Supabase isteği demek.
   */
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

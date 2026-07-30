import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { GUEST_COOKIE, POLICY_COOKIE, canEnter } from "@/lib/auth/gate";

/**
 * ---------------------------------------------------------------------------
 * Oturum tazeleme ve giriş kapısı
 * ---------------------------------------------------------------------------
 * İki iş yapıyor:
 *
 * 1. OTURUM TAZELEME. Supabase erişim jetonu kısa ömürlüdür; her istekte
 *    yenilenip çerezi yanıta yazılıyor — Server Component'ler çerez yazamadığı
 *    için bu iş buraya ait.
 *
 * 2. GİRİŞ KAPISI. Politikalar onaylanmadan sohbete girilemiyor ve giriş
 *    ekranının artık kendi adresi var: `/login`.
 *
 * ---------------------------------------------------------------------------
 * KAPI NEDEN SUNUCUDA
 * ---------------------------------------------------------------------------
 * Giriş ekranı eskiden bir rota değildi: `/` içinde koşullu çizilen bir
 * bileşendi ve kararı tarayıcı veriyordu. Adresi olmadığı için ne
 * paylaşılabiliyor ne de doğrudan açılabiliyordu.
 *
 * Karar sunucuya taşındığında tercih de çereze taşınmak zorunda kaldı
 * (bkz. lib/auth/gate.ts): sunucu `localStorage`'ı göremez, göremediği için
 * önce sohbeti çizer, sonra giriş ekranı üstüne kapanırdı.
 *
 * ---------------------------------------------------------------------------
 * KAPININ KAPSAMI DAR: yalnızca `/` ve `/c/{id}`
 * ---------------------------------------------------------------------------
 * Liste DIŞLAMAYLA değil KAPSAMAYLA kuruldu. "Şunlar hariç her şeyi kapat"
 * demek, yarın eklenecek bir rotanın sessizce kapının arkasında kalması demek;
 * bu yön yanlış tarafa hata yapar.
 *
 * Kapının dışında kalanlar ve sebepleri:
 *   /login   — kapının kendisi.
 *   /embed   — üçüncü taraf sitelerde iframe içinde çalışıyor. Orada giriş
 *              ekranı göstermek, kullanıcıya hangi siteye giriş yaptığını
 *              bilmeden tıklatmak olurdu (bkz. app/embed/page.tsx).
 *   /s/{...} — paylaşılan sohbetin herkese açık görünümü. Bağlantıyı alan
 *              kişiden onay istemek, ona ait olmayan bir veri için onay
 *              toplamak olurdu.
 *   /api, /auth, /demo, statikler — sayfa değil.
 *
 * ---------------------------------------------------------------------------
 * ARIZADA KAPI AÇILIR — AMA "OTURUM YOK" ARIZA DEĞİLDİR
 * ---------------------------------------------------------------------------
 * Ağ arızasında kullanıcı GEÇİRİLİR. Bu bir güvenlik sınırı değil, bir onay
 * adımı; gerçek kapı sunucudaki kota ve oturum doğrulaması (bkz.
 * app/api/chat/route.ts). Ters kurulsaydı Supabase'de yaşanan geçici bir arıza,
 * giriş yapmış kullanıcıların tamamını giriş ekranına kilitlerdi.
 *
 * DİKKAT — bu ilk yazılışında kapıyı TAMAMEN ETKİSİZ kılan bir hataya yol açtı
 * (yakalandı 2026-07-30, doğrulanırken): `getUser()` anonim ziyaretçide de HATA
 * döndürüyor ("AuthSessionMissingError"). "Hata varsa geçir" kuralı bu yüzden
 * herkesi geçiriyordu — onayı bir kez vermiş kullanıcı bir daha hiç giriş
 * ekranı görmüyordu ve misafir/ziyaret ayrımı hiç çalışmıyordu.
 *
 * Ayrım artık HATANIN TÜRÜNE göre: yalnızca ağ katmanından gelen, yeniden
 * denenebilir hatalar arıza sayılıyor. "Oturum yok" ve "oturum geçersiz"
 * arıza değil, cevabın kendisi.
 * ---------------------------------------------------------------------------
 */

/** Kapının arkasındaki adresler. */
function isGatedPath(pathname: string): boolean {
  return pathname === "/" || pathname.startsWith("/c/");
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  /**
   * Auth yapılandırılmamışsa oturum diye bir şey yok — ama KAPI YİNE ÇALIŞIR.
   * Politikalar, giriş yapılıp yapılmamasından bağımsız olarak geçerli:
   * misafir de sohbet yazıyor ve o metin de işleniyor.
   */
  let signedIn = false;

  if (url && key) {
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

    // Bu çağrı jetonu da tazeler; dönüşü kapı kararında kullanılıyor.
    const { data, error } = await supabase.auth.getUser();

    /**
     * Yalnızca AĞ hatası arıza sayılır. Supabase, oturumu olmayan ziyaretçide de
     * hata döndürüyor (`AuthSessionMissingError`) ve onu arıza saymak kapıyı
     * tamamen etkisiz kılıyordu — yukarıdaki nota bakın.
     */
    signedIn =
      data.user !== null || error?.name === "AuthRetryableFetchError";
  }

  const entered = canEnter({
    signedIn,
    policy: request.cookies.get(POLICY_COOKIE)?.value,
    guest: request.cookies.get(GUEST_COOKIE)?.value,
  });

  const { pathname } = request.nextUrl;

  if (isGatedPath(pathname) && !entered) {
    return redirectTo("/login", request, response);
  }

  /**
   * Kapıyı geçmiş kullanıcı giriş ekranında ne işi olsun: `/login` adresini
   * elle yazan ya da geri tuşuyla dönen kullanıcı sohbete geri gönderilir.
   */
  if (pathname === "/login" && entered) {
    return redirectTo("/", request, response);
  }

  return response;
}

/**
 * Yönlendirir ama TAZELENEN OTURUM ÇEREZLERİNİ KAYBETMEZ.
 *
 * Yeni bir `NextResponse` kurmak, yukarıda `setAll` tarafından yazılmış
 * çerezleri çöpe atar: jeton tazelenmiş ama tarayıcıya hiç ulaşmamış olur ve
 * kullanıcı bir sonraki istekte oturumsuz görünür. Kapı, tam da girmesine izin
 * vereceği kullanıcıyı dışarıda bırakırdı.
 */
function redirectTo(
  pathname: string,
  request: NextRequest,
  carrying: NextResponse,
): NextResponse {
  const target = new URL(pathname, request.url);
  const redirect = NextResponse.redirect(target);

  for (const cookie of carrying.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }

  return redirect;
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

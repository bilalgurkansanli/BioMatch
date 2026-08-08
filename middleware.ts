import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { GUEST_COOKIE, POLICY_COOKIE, canEnter } from "@/lib/auth/gate";

/**
 * ---------------------------------------------------------------------------
 * Oturum tazeleme ve giriş kapısı
 * ---------------------------------------------------------------------------
 * Üç iş yapıyor:
 *
 * 0. GELİŞTİRME ADRESLERİNİ ÜRETİMDE KAPATMA. Bileşen vitrinleri ve gömme
 *    örneği yalnızca geliştirmede açık (bkz. `isDevOnlyPath`). En başta
 *    duruyor: kapatılmış bir adres için oturum tazelemenin karşılığı yok.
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

/**
 * Kapının arkasındaki adresler.
 *
 * `/` ARTIK LİSTEDE DEĞİL. Eskiden oradaydı ve dışarıya kapalı bir ana sayfa
 * iki yerden birden geri tepti: Google OAuth doğrulaması ana sayfanın
 * uygulamayı anlatmasını istiyor, arama motoru da dizine alabileceği tek
 * sayfayı bir giriş duvarı olarak görüyordu. Doğrulayıcının gördüğü şey 15
 * baytlık boş bir yönlendirme gövdesiydi (ölçüldü 2026-08-09).
 *
 * Sohbet `/sohbet` adresine taşındı ve kapı onunla birlikte taşındı. Ana sayfa
 * artık herkese açık bir tanıtım sayfası; onay hâlâ şart ama yalnızca sohbete
 * girerken isteniyor — yani kullanıcı neyi onayladığını görmeden onaylamıyor.
 */
function isGatedPath(pathname: string): boolean {
  return pathname === "/sohbet" || pathname.startsWith("/c/");
}

/**
 * ---------------------------------------------------------------------------
 * YALNIZCA GELİŞTİRME ADRESLERİ
 * ---------------------------------------------------------------------------
 * Bileşen vitrinleri (`/demo/*`) ve gömme örneği (`/embed-demo.html`) ürünün
 * parçası değil; ikisi de bir şeyi tek başına görebilmek için var. Üretimde
 * erişilebilir kalmaları iki şey demekti: ziyaretçiye ürünün parçası olmayan
 * sayfalar ve arama motorlarına gereksiz yüzey.
 *
 * KARAR BURADA, sayfaların içinde DEĞİL. Üç sayfaya ayrı ayrı `notFound()`
 * koymak da işe yarardı ama `public/embed-demo.html` bir sayfa değil, statik
 * bir dosya: içine kod konamıyor. Kuralı ikiye bölmek yerine, ikisini birden
 * karşılayan tek yere konuldu — dördüncü bir vitrin eklendiğinde de kuralı
 * ayrıca hatırlamak gerekmiyor.
 *
 * SİLİNMİYORLAR: geliştirmede hâlâ açıklar ve işlerini görüyorlar.
 */
function isDevOnlyPath(pathname: string): boolean {
  return pathname === "/demo" ||
    pathname.startsWith("/demo/") ||
    pathname === "/embed-demo.html";
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  /**
   * EN BAŞTA — oturum tazelemeden de önce.
   *
   * Kapatılmış bir adres için Supabase'e gidip jeton tazelemenin karşılığı yok;
   * üstelik bu yol hiç kimlik gerektirmiyor.
   *
   * 404 nasıl üretiliyor: rotası OLMAYAN bir yola yeniden yazılıyor. Yönlendirme
   * (redirect) değil — o, adresin var olduğunu ama taşındığını söylerdi. Doğrudan
   * boş bir 404 gövdesi döndürmek de olurdu ama kullanıcı ham bir hata yerine
   * uygulamanın kendi "bulunamadı" ekranını görsün (bkz. app/not-found.tsx);
   * eşleşmeyen yolu Next tam olarak o ekranla ve gerçek 404 koduyla karşılıyor.
   */
  if (process.env.NODE_ENV === "production" && isDevOnlyPath(pathname)) {
    return NextResponse.rewrite(new URL("/bulunamadi", request.url));
  }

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

  if (isGatedPath(pathname) && !entered) {
    return redirectTo("/login", request, response);
  }

  /**
   * Kapıyı geçmiş kullanıcı giriş ekranında ne işi olsun: `/login` adresini
   * elle yazan ya da geri tuşuyla dönen kullanıcı sohbete geri gönderilir.
   *
   * Hedef `/` DEĞİL `/sohbet`: ana sayfa artık tanıtım sayfası ve kapıyı çoktan
   * geçmiş birini oraya göndermek, onu ürünü tanıtan bir metinle baş başa
   * bırakıp asıl gitmek istediği yerden uzaklaştırmak olurdu.
   */
  if (pathname === "/login" && entered) {
    return redirectTo("/sohbet", request, response);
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
   *
   * `robots.txt` ve `sitemap.xml` de dışarıda ve aynı gerekçeyle: ikisini de
   * isteyen taraf bir arama motoru tarayıcısı, yani hiçbir zaman oturumu olmayan
   * bir istemci. Listeye alınmasalardı her tarama isteği bir Supabase turu
   * harcardı. `embed-demo.html` LİSTEDE DEĞİL — o, üretimde kapatılması için tam
   * da buradan geçmek zorunda (bkz. `isDevOnlyPath`).
   */
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots\\.txt|sitemap\\.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

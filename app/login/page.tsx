import { cookies } from "next/headers";

import { LoginScreen } from "@/components/chat/LoginScreen";
import { POLICY_COOKIE, isPolicyApproved } from "@/lib/auth/gate";

/**
 * ---------------------------------------------------------------------------
 * /login — giriş ekranı
 * ---------------------------------------------------------------------------
 * Ekranın kendisi bir Client Component; bu sayfanın tek işi ÇEREZİ OKUMAK ve
 * onay durumunu prop olarak vermek.
 *
 * Neden sunucuda okunuyor: istemcide okunsaydı kutu ilk karede boş çizilir,
 * hidrasyondan sonra kendiliğinden işaretlenirdi. Kullanıcının o an vermediği
 * bir onayın gözünün önünde belirmesi, en hafif tabirle güven kırıcı olurdu.
 *
 * Kapı kararı BURADA DEĞİL, middleware'de: onayı olan ve devam etmiş kullanıcı
 * bu adrese hiç ulaşmaz, sohbete yönlendirilir (bkz. middleware.ts).
 * ---------------------------------------------------------------------------
 */

export const runtime = "nodejs";

export const metadata = {
  title: { absolute: "Giriş — BioMatch" },
  /**
   * ARAMA MOTORLARINA KAPALI. Dizine girecek bir içerik değil: burada ürün
   * bilgisi yok, yalnızca bir karar ekranı var. Dizine girseydi arama
   * sonuçlarında uygulamanın yerine bu ekran çıkabilirdi.
   */
  robots: { index: false, follow: false },
};

export default async function LoginPage() {
  const store = await cookies();

  return (
    <LoginScreen
      initiallyApproved={isPolicyApproved(store.get(POLICY_COOKIE)?.value)}
    />
  );
}

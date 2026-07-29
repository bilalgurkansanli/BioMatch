"use client";

import { useCallback, useState } from "react";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * ---------------------------------------------------------------------------
 * Google ile giriş — paylaşılan davranış
 * ---------------------------------------------------------------------------
 * Üç yerden çağrılıyor: başlıktaki düğme, açılış ekranı ve hak dolduğunda
 * çıkan panel. Üçüne ayrı ayrı yazılsaydı, dönüş adresi ya da hata davranışı
 * değiştiğinde birini güncellemeyi unutmak kaçınılmazdı.
 * ---------------------------------------------------------------------------
 */

/**
 * Auth yapılandırılmış mı?
 *
 * `NEXT_PUBLIC_*` değişkenleri derleme anında gömülür, yani bu kontrol
 * tarayıcıda da çalışır. Yapılandırılmamışken giriş düğmesi göstermek,
 * tıklayınca sessizce hiçbir şey yapmayan bir düğme demek olurdu — kullanıcı
 * için bozuk, teşhis için görünmez.
 */
export const IS_AUTH_CONFIGURED = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

export function useGoogleSignIn(): {
  signIn: () => void;
  isPending: boolean;
} {
  const [isPending, setPending] = useState(false);

  const signIn = useCallback(() => {
    setPending(true);

    void (async () => {
      try {
        const supabase = createSupabaseBrowserClient();

        await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            /**
             * Dönüş adresi ÇALIŞMA ZAMANINDA hesaplanır. Sabit yazılsaydı
             * yerelde, önizleme dağıtımında ve üretimde ayrı ayrı bozulurdu.
             */
            redirectTo: `${window.location.origin}/auth/callback`,
          },
        });
      } catch {
        /**
         * Bekleme durumu YALNIZCA hatada kaldırılır. Başarılı akışta tarayıcı
         * Google'a gidiyor; orada `setPending(false)` demek, sayfa ayrılırken
         * düğmeyi bir an için yeniden tıklanabilir yapmak olurdu.
         */
        setPending(false);
      }
    })();
  }, []);

  return { signIn, isPending };
}

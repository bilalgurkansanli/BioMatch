import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { resolveTier, type UserTier } from "@/lib/chat/tier";

/**
 * ---------------------------------------------------------------------------
 * Supabase — sunucu istemcisi
 * ---------------------------------------------------------------------------
 * Oturum çerezlerde taşınır; bu istemci onları okur ve tazeler.
 *
 * YALNIZCA `anon` anahtar kullanılır. `service_role` anahtarı satır güvenliğini
 * (RLS) tamamen baypas eder ve buraya asla girmemeli — bu istemci kullanıcı
 * adına çalışıyor, yönetici adına değil.
 * ---------------------------------------------------------------------------
 */

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            /**
             * Server Component'ten çerez yazılamaz. Sorun değil: oturum
             * tazeleme `middleware.ts` içinde yapılıyor, burası yalnızca
             * okuyor.
             */
          }
        },
      },
    },
  );
}

/**
 * Giriş yapmış kullanıcı; yoksa null.
 *
 * `getUser()` kullanılır, `getSession()` DEĞİL: ikincisi çerezdeki veriyi
 * doğrulamadan döndürür, yani istemci tarafından uydurulabilir. `getUser()`
 * her çağrıda Supabase'e doğrulatır.
 */
export async function getCurrentUser() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return null;

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    return user;
  } catch {
    // Auth yapılandırılmamışsa ya da erişilemiyorsa sohbet anonim devam eder.
    return null;
  }
}

/**
 * Supabase kullanıcısını katmana çevirir.
 *
 * Tek bir yerde durmasının sebebi: hem API rotası hem ana sayfa aynı kararı
 * veriyor ve ikisi ayrışırsa arayüz kullanıcıya yanlış sınırı gösterir.
 * Özellikle `email_confirmed_at` kontrolü — yönetici yetkisinin tek koruması —
 * iki yere ayrı yazıldığında birinde unutulmaya açık.
 */
export function tierForUser(
  user: {
    email?: string | null;
    email_confirmed_at?: string | null;
  } | null,
): UserTier {
  return resolveTier({
    isSignedIn: user !== null,
    email: user?.email ?? null,
    emailVerified: Boolean(user?.email_confirmed_at),
  });
}

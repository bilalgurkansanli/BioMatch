import { ChatContainer } from "@/components/chat/ChatContainer";
import { WELCOME_MESSAGE } from "@/lib/chat/welcome";
import { getCurrentUser } from "@/lib/supabase/server";

/**
 * Ana sayfa — Server Component.
 *
 * Sayfanın kendisi sunucuda çizilir; tarayıcıya yalnızca `ChatContainer`
 * ve alt bileşenleri Client Component adası olarak gider.
 *
 * Açılış mesajı sunucuda üretilip prop olarak aktarılır: JavaScript henüz
 * yüklenmemişken bile kullanıcı karşılama metnini ve arayüzü görür.
 */
export default async function HomePage() {
  /**
   * Kullanıcı SUNUCUDA çözülür. Tarayıcıda çözülseydi sayfa önce "giriş yap"
   * düğmesiyle çizilir, sonra avatara dönerdi — her yenilemede göz alıcı bir
   * titreme.
   */
  const user = await getCurrentUser();

  return (
    <ChatContainer
      initialMessages={[WELCOME_MESSAGE]}
      user={
        user
          ? {
              name:
                (user.user_metadata?.full_name as string | undefined) ??
                (user.user_metadata?.name as string | undefined) ??
                user.email ??
                "Hesabım",
              avatarUrl:
                (user.user_metadata?.avatar_url as string | undefined) ?? null,
            }
          : null
      }
    />
  );
}

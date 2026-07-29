import { WELCOME_MESSAGE } from "@/lib/chat/welcome";
import { getCurrentUser, tierForUser } from "@/lib/supabase/server";

import { ChatContainer } from "./ChatContainer";

/**
 * Sohbet ekranının sunucu tarafı — `/` ve `/c/{id}` bunu paylaşır.
 *
 * Ayrı bir bileşene çıkarılmasının sebebi tekrar değil TUTARLILIK: iki rota da
 * aynı kullanıcı çözümlemesini, aynı katman hesabını ve aynı karşılama mesajını
 * kullanmak zorunda. İki ayrı kopyada dursaydı, birinde yapılan değişiklik
 * diğerinde unutulur ve fark ancak o rotaya girildiğinde ortaya çıkardı.
 */
export async function ChatScreen({
  initialSessionId = null,
}: {
  /** Adres çubuğundan gelen oturum kimliği; `/` için null. */
  initialSessionId?: string | null;
}) {
  /**
   * Kullanıcı SUNUCUDA çözülür. Tarayıcıda çözülseydi sayfa önce "giriş yap"
   * düğmesiyle çizilir, sonra avatara dönerdi — her yenilemede göz alıcı bir
   * titreme.
   */
  const user = await getCurrentUser();

  /**
   * Katman SUNUCUDA çözülür ve arayüze hazır gelir.
   *
   * Arayüz eskiden "giriş yapmışsa üye" diye kendi tahmin ediyordu; yönetici
   * katmanı geldikten sonra bu tahmin yanlış oluyor — yönetici, üyenin mesaj
   * sınırını görürdü. Yönetici listesi ortam değişkeninde ve sunucuda kalmalı,
   * dolayısıyla kararı da sunucu vermeli.
   *
   * Bu bir GÖSTERİM değeri; bağlayıcı olan API rotasının aynı hesabı
   * (bkz. app/api/chat/route.ts).
   */
  const tier = tierForUser(user);

  return (
    <ChatContainer
      initialMessages={[WELCOME_MESSAGE]}
      initialSessionId={initialSessionId}
      tier={tier}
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

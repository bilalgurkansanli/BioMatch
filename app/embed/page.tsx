import type { Metadata } from "next";

import { ChatContainer } from "@/components/chat/ChatContainer";
import { WELCOME_MESSAGE } from "@/lib/chat/welcome";

/**
 * ---------------------------------------------------------------------------
 * /embed — başka bir siteye iframe ile gömülen sohbet
 * ---------------------------------------------------------------------------
 * Ana sayfayla aynı bileşeni kullanır; fark yalnızca çerçevelenebilir olması.
 * Kimin çerçeveleyebileceği `EMBED_ALLOWED_ORIGINS` ile belirlenir ve
 * `frame-ancestors` başlığıyla uygulanır (bkz. next.config.ts).
 *
 * Sitenin geri kalanı çerçevelenemez: gömme izni yalnızca bu yola verilir.
 * Böylece tıklama hırsızlığı (clickjacking) yüzeyi tek bir sayfayla sınırlı
 * kalır ve o sayfada da oturum açma, ödeme gibi hassas bir eylem yok.
 * ---------------------------------------------------------------------------
 */

export const metadata: Metadata = {
  // Gömülü sürüm arama sonuçlarında ana sayfayla yarışmasın.
  robots: { index: false, follow: false },
};

export default function EmbedPage() {
  /**
   * `user` BİLEREK null: gömülü sürümde giriş yok.
   *
   * Yukarıdaki gerekçenin doğrudan sonucu — bu sayfa üçüncü taraf sitelerde
   * çerçevelenebiliyor. Bir iframe içinde oturum açma düğmesi göstermek,
   * kullanıcıya hangi siteye giriş yaptığını bilmeden tıklatmak olurdu.
   */
  return <ChatContainer initialMessages={[WELCOME_MESSAGE]} user={null} />;
}

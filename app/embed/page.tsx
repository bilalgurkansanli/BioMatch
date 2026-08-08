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
  /**
   * Giriş ekranı da BURAYA UĞRAMIYOR: `/embed` kapının kapsamı dışında
   * (bkz. middleware.ts). O ekranın işi misafirlikle giriş arasında seçtirmek,
   * ama buradaki tek seçenek misafirlik — seçeneği olmayan bir çatal
   * göstermek, kullanıcıyı sohbetle arasına konmuş boş bir adımla karşılamak
   * olurdu.
   *
   * Gömülü kullanıcı misafir katmanındadır ve sınırları oradan alır
   * (bkz. lib/chat/tier.ts).
   */
  return (
    /**
     * `showProjectsLink` KAPALI: bu sayfa üçüncü taraf sitelerde iframe içinde
     * çalışıyor. Gömmeyi yapan sitenin kabul ettiği şey sohbet; ziyaretçisini
     * habersizce başka bir adrese davet eden bir bağlantı değil.
     */
    <ChatContainer
      initialMessages={[WELCOME_MESSAGE]}
      user={null}
      showFeedback={false}
      showProjectsLink={false}
    />
  );
}

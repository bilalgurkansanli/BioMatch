import {
  MAX_RECOMMENDATIONS,
  MIN_RECOMMENDATIONS,
} from "@/lib/recommendation/score";
import type { ChatMessage } from "@/types/chat";

/**
 * Açılış mesajı — hem ana sayfa hem `/embed` tarafından kullanılır.
 *
 * Tek yerde durmasının sebebi somut: gösterilen ürün sayısı değiştiğinde bu
 * metnin de güncellenmesi gerekiyor. İki sayfaya kopyalanmış olsaydı biri
 * güncellenir, diğeri sessizce yanlış sayı vaat ederdi. Sayılar bu yüzden
 * `MIN_RECOMMENDATIONS` / `MAX_RECOMMENDATIONS`'tan geliyor.
 *
 * Metin bir ARALIK söylüyor çünkü sayı artık sabit değil: kaç ürün
 * gösterileceğine elde kaç tane gerçekten iyi seçenek olduğuna bakarak karar
 * veriliyor. "5 ürün bulayım" demek, üç iyi ürün çıkan aramada tutulamayacak
 * bir söz olurdu.
 *
 * Zaman damgası bilinçli olarak verilmez: sayfa statik ön-render edildiği için
 * oraya yazılacak tek değer derleme anı olurdu.
 */
export const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "ASSISTANT",
  content:
    `Merhaba! Ben BioMatch. Ne almak istediğini anlat, sana en uygun ` +
    `${MIN_RECOMMENDATIONS}-${MAX_RECOMMENDATIONS} ürünü fiyat/performans ` +
    `sırasına göre bulayım.\n\n` +
    `Ürün adını yazman yeterli — gerisini birlikte netleştiririz. ` +
    `Kaç ürün görmek istediğini de söyleyebilirsin.`,
  quickReplies: [
    "Oyuncu mouse arıyorum",
    "Kablosuz kulaklık",
    "Ofis için laptop",
    "Robot süpürge",
  ],
};

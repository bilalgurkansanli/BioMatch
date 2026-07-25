import { ChatContainer } from "@/components/chat/ChatContainer";
import type { ChatMessage } from "@/types/chat";

/**
 * Ana sayfa — Server Component.
 *
 * Sayfanın kendisi sunucuda çizilir; tarayıcıya yalnızca `ChatContainer`
 * ve alt bileşenleri Client Component adası olarak gider.
 *
 * Açılış mesajı burada üretilip prop olarak aktarılır: JavaScript henüz
 * yüklenmemişken bile kullanıcı karşılama metnini ve arayüzü görür.
 * Zaman damgası bilinçli olarak verilmez — sayfa statik ön-render edildiği
 * için oraya yazılacak tek değer derleme anı olurdu.
 */
const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "ASSISTANT",
  content:
    "Merhaba! Ben BioMatch. Ne almak istediğini anlat, sana en uygun 3 ürünü " +
    "fiyat/performans sırasına göre bulayım.\n\n" +
    "Ürün adını yazman yeterli — gerisini birlikte netleştiririz.",
  quickReplies: [
    "Oyuncu mouse arıyorum",
    "Kablosuz kulaklık",
    "Ofis için laptop",
    "Robot süpürge",
  ],
};

export default function HomePage() {
  return <ChatContainer initialMessages={[WELCOME_MESSAGE]} />;
}

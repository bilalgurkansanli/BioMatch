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
/**
 * Karşılamanın SELAM DIŞINDAKİ kısmı.
 *
 * Ayrı durmasının sebebi: yeni sohbet ekranı bu metni kullanıcının adıyla
 * kurulmuş bir başlığın altında gösteriyor (bkz. ChatContainer, açılış düzeni),
 * mesaj balonu ise sabit "Merhaba! Ben BioMatch." selamıyla. İki yerde iki
 * selam, ama TEK gövde — sayı vaadi (kaç ürün) yalnızca burada yazılı ve
 * güncellendiğinde ikisi birden düzeliyor.
 */
export const WELCOME_BODY =
  `Ne almak istediğini anlat, sana en uygun ` +
  `${MIN_RECOMMENDATIONS}-${MAX_RECOMMENDATIONS} ürünü fiyat/performans ` +
  `sırasına göre bulayım.`;

/** Giriş yapmamış kullanıcıya hitap. */
export const GUEST_GREETING_NAME = "Misafir";

/**
 * Karşılama başlığında kullanılacak adı çıkarır.
 *
 * Ad Google hesabından geliyor (bkz. app/page.tsx) ve orada ada ulaşılamazsa
 * e-postaya düşülüyor. E-posta OLDUĞU GİBİ yazılamaz: "Merhaba
 * ali@ornek.com" hem çirkin hem de kullanıcının adresini ekranda büyük
 * puntoyla teşhir etmek olur — omzunun üstünden bakan biri görür. Alan adı
 * atılıp yalnızca baştaki kısım kullanılıyor.
 */
export function greetingName(name?: string | null): string {
  const trimmed = name?.trim();
  if (!trimmed) return GUEST_GREETING_NAME;

  const local = trimmed.includes("@") ? trimmed.split("@")[0] : trimmed;
  return local.trim() || GUEST_GREETING_NAME;
}

export const WELCOME_MESSAGE: ChatMessage = {
  id: "welcome",
  role: "ASSISTANT",
  content: `Merhaba! Ben BioMatch. ${WELCOME_BODY}`,
  quickReplies: [
    "Oyuncu mouse arıyorum",
    "Kablosuz kulaklık",
    "Ofis için laptop",
    "Robot süpürge",
  ],
};

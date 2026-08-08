import { ChatScreen } from "@/components/chat/ChatScreen";

/**
 * ---------------------------------------------------------------------------
 * /sohbet — yeni sohbet
 * ---------------------------------------------------------------------------
 * Eskiden bu ekran `/` adresindeydi ve TAŞINMASININ sebebi teknik değil,
 * dışarıdan görünürlük: Google OAuth doğrulaması ana sayfanın uygulamayı
 * ANLATMASINI istiyor, oysa `/` giriş kapısına yönleniyordu ve doğrulayıcının
 * gördüğü şey 15 baytlık boş bir yönlendirme gövdesiydi (ölçüldü 2026-08-09).
 * Aynı sorun arama motorunda da vardı: dizine açık tek sayfa bir giriş
 * duvarıydı.
 *
 * Artık `/` tanıtım sayfası (herkese açık), sohbet ise burada ve kapının
 * arkasında (bkz. middleware.ts).
 *
 * `/c/{id}` ile aynı bileşeni paylaşır; fark yalnızca oturum kimliğinin
 * olmaması.
 */
export default function SohbetPage() {
  return <ChatScreen />;
}

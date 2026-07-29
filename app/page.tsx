import { ChatScreen } from "@/components/chat/ChatScreen";

/**
 * Ana sayfa — yeni sohbet.
 *
 * Sayfanın kendisi sunucuda çizilir; tarayıcıya yalnızca `ChatContainer` ve alt
 * bileşenleri Client Component adası olarak gider (bkz. ChatScreen).
 *
 * Üye ilk mesajını gönderdiğinde adres `/c/{id}` olarak DEĞİŞTİRİLİR; bu sayfa
 * her zaman "henüz kimliği olmayan sohbet" durumunu temsil eder.
 */
export default function HomePage() {
  return <ChatScreen />;
}

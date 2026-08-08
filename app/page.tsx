import { ChatScreen } from "@/components/chat/ChatScreen";
import { StructuredData } from "@/components/seo/StructuredData";

/**
 * Ana sayfa — yeni sohbet.
 *
 * Sayfanın kendisi sunucuda çizilir; tarayıcıya yalnızca `ChatContainer` ve alt
 * bileşenleri Client Component adası olarak gider (bkz. ChatScreen).
 *
 * Üye ilk mesajını gönderdiğinde adres `/c/{id}` olarak DEĞİŞTİRİLİR; bu sayfa
 * her zaman "henüz kimliği olmayan sohbet" durumunu temsil eder.
 *
 * YAPILANDIRILMIŞ VERİ YALNIZCA BURADA, kök düzende DEĞİL. Kök düzen `/c/{id}`,
 * `/s/{token}` ve `/embed` için de çalışıyor; oralara aynı bloğu basmak,
 * dizine kapalı sayfalara (bkz. app/robots.ts) arama motoru işareti koymak
 * olurdu. Dizine açık tek adres ana sayfa, tanım da orada duruyor.
 */
export default function HomePage() {
  return (
    <>
      <StructuredData />
      <ChatScreen />
    </>
  );
}

import { ChatScreen } from "@/components/chat/ChatScreen";

/**
 * ---------------------------------------------------------------------------
 * /c/{id} — belirli bir sohbet
 * ---------------------------------------------------------------------------
 * Adresin sohbeti taşıması üç şeyi birden çözüyor: sayfa yenilenince aynı
 * sohbette kalınıyor, tarayıcının ileri/geri tuşları sohbetler arasında
 * çalışıyor ve bir sohbete yer imi konabiliyor.
 *
 * YETKİ BURADA KONTROL EDİLMİYOR ve bu kasıtlı: döküm `/api/sessions/{id}`
 * üzerinden çekiliyor ve yetkilendirme orada yapılıyor (hesaba bağlı sohbet
 * yalnızca sahibine açılıyor, aksi hâlde 404). Kontrolü bir de burada
 * tekrarlamak, aynı kuralın iki ayrı yerde yaşaması ve zamanla ayrışması
 * demekti; başkasının kimliğiyle gelen kullanıcı boş bir sohbet ve hata mesajı
 * görüyor.
 * ---------------------------------------------------------------------------
 */
export default async function ChatByIdPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <ChatScreen initialSessionId={id} />;
}

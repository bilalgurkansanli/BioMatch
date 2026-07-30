import { sanitizeModelText, sanitizeUserText } from "./safety";

/**
 * ---------------------------------------------------------------------------
 * Sohbet geçmişinin modele taşınması
 * ---------------------------------------------------------------------------
 * Bu dosya bir eksiği kapatıyor: anlama katmanı bugüne kadar YALNIZCA son
 * mesajı görüyordu. Kullanıcının konuşması ise bir mesajdan ibaret değil.
 *
 * Bağlamsız çalışmanın gözlenen sonuçları:
 *
 *   "peki bunun daha ucuzu var mı"   -> "bunun" neyi işaret ediyor, bilinmiyor
 *   "onu değil diğerini anlat"       -> hangi ikisi olduğu bilinmiyor
 *   "hayır, öyle demedim"            -> neyin düzeltildiği bilinmiyor
 *   "aynısından çocuk bedeni olsun"  -> "aynısı" çözülemiyor
 *
 * Bunların hepsi Türkçede son derece doğal cümleler. Model bunları tek başına
 * gördüğünde ya alanları boş bırakıyor (soru cevapsız sayılıyor, aynı soru
 * tekrar soruluyor) ya da uyduruyor. İkisi de kullanıcıya "kafası karıştı"
 * gibi görünüyor.
 *
 * GÜVENLİK: geçmiş de KULLANICI METNİ taşır, yani enjeksiyon yüzeyidir.
 * Bu yüzden aynı kurala tabi (bkz. safety.ts): açıkça işaretlenmiş bir blok
 * içinde, VERİ olarak taşınır; sınırlayıcı taklitleri etkisizleştirilir.
 * ---------------------------------------------------------------------------
 */

/**
 * Modele taşınan tek bir konuşma turu.
 *
 * `ChatMessage` (types/chat.ts) yerine ayrı ve DAR bir tip: modele kimlik,
 * zaman damgası, ürün listesi ve hızlı yanıtlar gitmiyor. Onlar bağlamı
 * çözmeye yaramaz, yalnızca jeton harcar.
 */
export interface ChatTurn {
  /** `SYSTEM` YOK: kullanıcıya gösterilmeyen metin modele de gitmez. */
  role: "USER" | "ASSISTANT";
  content: string;
}

/**
 * Kaç tur taşınır.
 *
 * 6 = üç soru-cevap turu. Sınır iki yönlü bir denge:
 *   - Az olursa atıflar çözülemez ("bunun" iki tur öncesine bakabiliyor).
 *   - Çok olursa hem jeton maliyeti artar hem de modelin dikkati dağılır;
 *     kullanıcının ESKİ ve artık geçersiz cevapları bugünkü çıkarımı bozar.
 *
 * Not: uzun vadeli hafıza bu değil — kalıcı bilgi (kategori, bütçe, cevaplar)
 * zaten `ConversationState` içinde yapılandırılmış hâlde duruyor. Geçmiş
 * yalnızca ATIF çözmek için var.
 */
export const HISTORY_TURNS = 6;

/**
 * Tur başına karakter sınırı.
 *
 * Asistanın tavsiye mesajları uzun olabiliyor (kapsam cümlesi, notlar,
 * sıralama gerekçesi). Bağlam için gereken bunların BAŞI: neyin konuşulduğu.
 * Kırpma sonuna "…" konarak yapılıyor; modelin yarım cümleyi tam sanmaması
 * için.
 */
const MAX_TURN_CHARS = 320;

export const HISTORY_OPEN = "<sohbet_gecmisi>";
export const HISTORY_CLOSE = "</sohbet_gecmisi>";

/** Sınırlayıcı taklitlerini etkisizleştirir. */
function stripDelimiters(text: string): string {
  return text.replace(/<\/?sohbet_gecmisi>/gi, "[etiket]");
}

/**
 * Geçmişi modelin okuyabileceği tek bir bloğa çevirir.
 *
 * Geçmiş boşsa BOŞ METİN döner — çağıran taraf bloğu hiç eklemez. Boş bir
 * `<sohbet_gecmisi></sohbet_gecmisi>` bloğu modele "geçmiş var ama boş" gibi
 * görünür ve bağlam aramasına yol açar.
 */
export function renderHistory(turns: ChatTurn[]): string {
  if (turns.length === 0) return "";

  const lines = turns.flatMap((turn) => {
    /**
     * Kullanıcı ve asistan metni AYNI temizlikten geçiyor ama farklı
     * fonksiyonlarla: kullanıcı metninde `sanitizeUserText` sınırlayıcı
     * taklidini de söküyor, asistan metni zaten bizim ürettiğimiz metin.
     */
    const raw =
      turn.role === "USER"
        ? sanitizeUserText(turn.content)
        : sanitizeModelText(turn.content, MAX_TURN_CHARS * 2);

    const clean = stripDelimiters(raw).replace(/\s+/g, " ").trim();

    // Temizlikten sonra boşalan tur atılır: modele "Kullanıcı:" diye boş bir
    // satır göstermek bağlam değil, gürültü.
    if (!clean) return [];

    const text =
      clean.length > MAX_TURN_CHARS
        ? `${clean.slice(0, MAX_TURN_CHARS)}…`
        : clean;

    return [`${turn.role === "USER" ? "Kullanıcı" : "Asistan"}: ${text}`];
  });

  if (lines.length === 0) return "";

  return `${HISTORY_OPEN}\n${lines.join("\n")}\n${HISTORY_CLOSE}`;
}

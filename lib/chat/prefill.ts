import type { CategoryPlan, PlanQuestion } from "./plan";
import { matchPhrases, wordBoundaryIncludes } from "@/lib/products/query";

/**
 * ---------------------------------------------------------------------------
 * Kullanıcının ilk mesajından cevap çıkarma
 * ---------------------------------------------------------------------------
 * "Kablosuz oyuncu mouse istiyorum" diyen kullanıcıya "kablosuz mu kablolu mu?"
 * ve "ne için kullanacaksın?" diye sormak, onu duymamak demek. Cevabı zaten
 * söyledi; tekrar sormak sohbeti uzatıyor ve asistanı dinlemiyormuş gibi
 * gösteriyor.
 *
 * MALİYETİ SIFIR: bu çıkarım kural tabanlı, LLM'e gitmiyor. Ayrı bir model
 * çağrısı her yeni aramaya sabit bir bedel eklerdi ve elimizdeki eşleştirme
 * makinesi (`matchPhrases` + `wordBoundaryIncludes`) zaten tam bu iş için
 * kurulmuştu — ürün başlığında arıyorduk, şimdi kullanıcının cümlesinde
 * arıyoruz.
 *
 * ÜÇ KATMANLI İHTİYAT. Yanlış çıkarım, kullanıcıya SORMADAN filtre uygulamak
 * demek — projede en pahalıya patlayan hata sınıfı bu. O yüzden:
 *
 *   1. TEK EŞLEŞME — bir sorunun yalnızca bir seçeneği eşleşirse kabul edilir.
 *      İki seçenek birden geçiyorsa ("kablosuz ya da kablolu farketmez")
 *      kullanıcı zaten kararsız; onun adına karar vermeyiz.
 *   2. OLUMSUZLAMA KORUMASI — "kablosuz olmasın" cümlesinde "kablosuz" geçiyor
 *      ama kastedilen tam tersi. Terimin hemen ardındaki pencerede olumsuzluk
 *      işareti varsa çıkarım yapılmaz.
 *   3. BİLDİRME — çıkarılan her cevap kullanıcıya söylenir (bkz. `inferredNote`).
 *      Sessiz çıkarım, yanlış olduğunda kullanıcının fark edemeyeceği bir hata;
 *      söylenen çıkarım ise düzeltilebilir.
 * ---------------------------------------------------------------------------
 */

/**
 * "Farketmez" anlamına gelen değerler — çıkarıma KONU OLMAZ.
 *
 * Kullanıcı "farketmez" kelimesini cümlesinde geçirdi diye o soruyu atlamak,
 * ona hiç sormadan "umursamıyorsun" demek olurdu.
 */
const NEUTRAL_VALUES = new Set(["any", "farketmez", "hepsi", "either", "both"]);
const NEUTRAL_LABEL = /farketmez|fark etmez|önemli değil|hepsi|bilmiyorum/i;

/**
 * Olumsuzluk işaretleri.
 *
 * Türkçede olumsuzlama terimden SONRA geliyor ("kablosuz olmasın"), o yüzden
 * pencere ileriye bakıyor. `istiyorum` ile `istemiyorum` ayrı kelimeler;
 * kelime sınırı araması ikisini karıştırmıyor.
 */
const NEGATION =
  /(olmasın|olmasin|olmayan|istemiyorum|istemem|hariç|haric|dışında|disinda|değil|degil)/;

/**
 * Terimden sonra olumsuzluk aranacak karakter sayısı.
 *
 * 30 karakter: "kablosuz olmasın" gibi bitişik kalıpları yakalar ama
 * "kablosuz oyuncu mouse istiyorum, çok pahalı olmasın" cümlesindeki UZAK
 * olumsuzlamayı yakalamaz — orada "olmasın" fiyatı niteliyor, bağlantı tipini
 * değil. Pencereyi büyütmek o cümlede çıkarımı boşuna iptal ederdi.
 */
const NEGATION_WINDOW = 30;

export interface InferredAnswer {
  questionId: string;
  value: string;
  /** Kullanıcıya gösterilecek etiket — bildirim metni bundan kurulur. */
  label: string;
}

/**
 * Kullanıcının mesajından, planın sorularına verilebilecek cevapları çıkarır.
 *
 * @param message Kategoriyi başlatan HAM mesaj.
 */
export function inferAnswers(
  plan: CategoryPlan,
  message: string,
): InferredAnswer[] {
  const text = message.toLocaleLowerCase("tr-TR");
  const inferred: InferredAnswer[] = [];

  for (const question of plan.questions) {
    const match = inferForQuestion(question, text);
    if (match) inferred.push(match);
  }

  return inferred;
}

function inferForQuestion(
  question: PlanQuestion,
  text: string,
): InferredAnswer | null {
  const hits: InferredAnswer[] = [];

  for (const option of question.options) {
    if (NEUTRAL_VALUES.has(option.value)) continue;
    if (NEUTRAL_LABEL.test(option.label)) continue;

    const phrases = userPhrases(option);

    const matched = phrases.some(
      (phrase) => mentions(text, phrase) && !isNegated(text, phrase),
    );

    if (matched) {
      hits.push({
        questionId: question.id,
        value: option.value,
        label: option.label,
      });
    }
  }

  /**
   * TEK eşleşme şartı. Sıfır eşleşme "söylememiş", iki eşleşme "ikisini de
   * anmış" demek; ikisinde de soruyu sormak doğru.
   */
  return hits.length === 1 ? hits[0] : null;
}

/**
 * Etiketten çıkarılan, TEK BAŞINA anlamlı olmayan kelimeler.
 *
 * "Oyun için" etiketinden "için"i atmadan arama yapmak, kullanıcının "oyun
 * için mouse" yerine "hem oyun hem ofis" yazdığı cümleleri kaçırıyordu:
 * bitişik "oyun için" kalıbı yok ama "oyun" var.
 */
const LABEL_STOPWORDS = new Set(["için", "ile", "ve", "veya", "olan", "bir"]);

/**
 * Bir seçeneğin KULLANICI CÜMLESİNDE aranacak ifadeleri.
 *
 * `matchPhrases` ürün BAŞLIĞI için kurulmuştu ve `titleTerms` varsa etiketi hiç
 * kullanmıyor. Burada ikisi de gerekli, çünkü iki farklı yazar var: başlığı
 * satıcı yazıyor ("oyuncu", "gaming"), cümleyi kullanıcı ("oyun için"). Yalnızca
 * birine bakmak diğerini kaçırıyor — test bunu yakaladı.
 *
 * Parantez içi ATILIR: oradaki metin açıklama ("daha konforlu"), terim değil;
 * aranırsa alakasız cümlelerde tesadüfen eşleşir.
 */
function userPhrases(option: PlanQuestion["options"][number]): string[] {
  const phrases = new Set(matchPhrases(option));

  const label = option.label
    .replaceAll(/\(.*?\)/g, " ")
    .toLocaleLowerCase("tr-TR");

  // "Ofis / günlük" iki ayrı terim; eğik çizgi "veya" demek.
  for (const part of label.split("/")) {
    const words = part
      .replaceAll(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((word) => word.length > 0 && !LABEL_STOPWORDS.has(word));

    if (words.length > 0) phrases.add(words.join(" "));
  }

  return [...phrases].filter((phrase) => phrase.length > 0);
}

/** Terim cümlede KELİME olarak geçiyor mu? */
function mentions(text: string, phrase: string): boolean {
  return phrase.includes(" ")
    ? text.includes(phrase)
    : wordBoundaryIncludes(text, phrase);
}

/** Terimin hemen ardında olumsuzluk var mı? */
function isNegated(text: string, phrase: string): boolean {
  let from = 0;

  for (;;) {
    const index = text.indexOf(phrase, from);
    if (index === -1) return false;

    const window = text.slice(index + phrase.length, index + phrase.length + NEGATION_WINDOW);
    if (NEGATION.test(window)) return true;

    from = index + 1;
  }
}

/**
 * Çıkarılan cevapları kullanıcıya bildiren cümle; çıkarım yoksa boş dize.
 *
 * Bildirmek ŞART. Sessizce atlanan bir soru, yanlış çıkarıldığında kullanıcının
 * fark etmesinin hiçbir yolu olmayan bir hata olur: sonuçlar daralır, sebebi
 * görünmez. Söylendiğinde ise kullanıcı "hayır, kablolu olsun" deyip
 * düzeltebiliyor.
 */
export function inferredNote(inferred: InferredAnswer[]): string {
  if (inferred.length === 0) return "";

  const parts = inferred.map((entry) => entry.label.toLocaleLowerCase("tr-TR"));

  const list =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(", ")} ve ${parts.at(-1)}`;

  return `Mesajından ${list} olduğunu anladım, o soruları atlıyorum. Yanlışsa söylemen yeterli.`;
}

import type { CategoryPlan } from "@/lib/chat/plan";
import type { AkakceFilterGroup } from "./scrapers/akakce";

/**
 * ---------------------------------------------------------------------------
 * Kullanıcının cevabı -> Akakçe filtresi
 * ---------------------------------------------------------------------------
 * Bu eşleme, "kullanıcı ofis klavyesi seçtiyse ona oyuncu klavyesi gösterme"
 * garantisinin en güçlü katmanı. Diğer iki katman (başlık çelişkisi, seçim
 * modeli) metne bakıyor ve metin yanıltabilir; bu katman ürünün Akakçe'deki
 * SINIFINA bakıyor.
 *
 * Eşleşme bulunamazsa `null` döner ve akış sade kategori sayfasına düşer —
 * yanlış bir filtre uygulamaktansa filtresiz devam etmek doğru. Yanlış filtre
 * sessizce YANLIŞ ÜRÜN gösterirdi; filtresiz devam etmek yalnızca alt
 * katmanlara iş bırakır.
 * ---------------------------------------------------------------------------
 */

/** Türkçe karakterleri sadeleştirir; karşılaştırma için. */
function fold(text: string): string {
  return text
    .toLocaleLowerCase("tr-TR")
    .replaceAll("ı", "i")
    .replaceAll("İ", "i")
    .replaceAll("ğ", "g")
    .replaceAll("ü", "u")
    .replaceAll("ş", "s")
    .replaceAll("ö", "o")
    .replaceAll("ç", "c")
    .replaceAll(/\(.*?\)/g, " ")
    .replaceAll(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * "Farketmez" cevapları filtreye ÇEVRİLMEZ.
 *
 * Kullanıcı umursamadığını söylediyse havuzu daraltmak onu dinlememektir —
 * üstelik daraltılmış havuz daha az aday demek, yani daha kötü öneri.
 */
const NEUTRAL = /farketmez|fark etmez|onemli degil|hepsi|bilmiyorum|any/;

export interface FilterMatch {
  /** Akakçe URL yolundaki parça: "kulak-ici-kulaklik". */
  urlForm: string;
  /** Hangi soruya karşılık geldiği — loglama ve teşhis için. */
  questionId: string;
  /** Eşleşen Akakçe seçeneğinin etiketi. */
  label: string;
  /** Akakçe'nin grup adı: "Türü". */
  group: string;
}

/**
 * Kullanıcının cevaplarından Akakçe'de karşılığı olan TEK filtreyi seçer.
 *
 * Neden tek: `/kategori/filtre.html` yolunda tek bir filtre parçası var. İki
 * filtreyi birleştiren bir biçim DOĞRULANMADI (denenen `.../a.html/b` ve
 * `.../a.html/0-3000tl` 404 döndü, ölçüm 2026-07-29). Doğrulanmamış bir URL
 * biçimi kurmak, kullanıcıya sessizce 404 ve boş liste göstermek olurdu.
 *
 * Birden fazla cevap eşleşirse SORU SIRASI belirleyicidir: plan sorularını
 * önemliden önemsize doğru üretiyor, dolayısıyla ilk eşleşen en ayırt edici
 * olan. Kalan cevapları alt katmanlar (başlık çelişkisi + seçim modeli) ele
 * alır.
 */
export function matchAkakceFilter(
  plan: CategoryPlan,
  answers: Record<string, string>,
  groups: AkakceFilterGroup[],
): FilterMatch | null {
  if (groups.length === 0) return null;

  for (const question of plan.questions) {
    const value = answers[question.id];
    if (!value) continue;

    const option = question.options.find((entry) => entry.value === value);
    if (!option) continue;

    const wanted = fold(option.label);
    if (!wanted || NEUTRAL.test(wanted)) continue;

    for (const group of groups) {
      for (const candidate of group.options) {
        if (!matches(wanted, candidate.label, group)) continue;

        return {
          urlForm: candidate.urlForm,
          questionId: question.id,
          label: candidate.label,
          group: group.group,
        };
      }
    }
  }

  return null;
}

/**
 * İki etiket aynı şeyi mi söylüyor?
 *
 * Kasıtlı olarak DAR. Gevşek bir benzerlik ölçütü burada çok pahalıya patlar:
 * yanlış eşleşen bir filtre kullanıcıyı istemediği ürün sınıfına götürür ve bu
 * tam olarak engellemeye çalıştığımız hata.
 *
 *   "kulak ici" ~ "Kulak İçi"          -> evet (tam)
 *   "kulak ici" ~ "Kulak İçi Kulaklık" -> evet (fazlalık yalnızca kategori adı)
 *   "kablosuz"  ~ "Kablolu / Kablosuz" -> HAYIR (fazlalık RAKİP bir seçenek)
 */
function matches(
  wanted: string,
  candidateLabel: string,
  group: AkakceFilterGroup,
): boolean {
  const candidate = fold(candidateLabel);
  if (!wanted || !candidate) return false;
  if (wanted === candidate) return true;

  const wantedWords = wanted.split(" ").filter(Boolean);
  const candidateWords = candidate.split(" ").filter(Boolean);

  // Aday, istenenin TÜM kelimelerini taşımalı.
  if (!wantedWords.every((word) => candidateWords.includes(word))) return false;

  const extra = candidateWords.filter((word) => !wantedWords.includes(word));
  if (extra.length === 0) return true;

  /**
   * Fazladan kelime, AYNI GRUPTAKİ başka bir seçeneğin adıysa aday bir
   * BİRLEŞİMDİR, eşleşme değil.
   *
   * Somut vaka: Akakçe'de saf "Kablosuz" seçeneği yok; olan "Kablolu /
   * Kablosuz" ve bu "her ikisini de destekleyen ürünler" demek. Kullanıcı
   * kablosuz isterken oraya düşmek, listeye kablolu ürünleri de sokmak olurdu.
   *
   * Kural neden ÖNEK sezgisi değil: "kablolu" ile "kablosuz" birbirinin öneki
   * değil, ortak bir kökü paylaşıyorlar — önek kontrolü bu vakayı kaçırıyordu
   * (test yakaladı). Grubun kendi seçenek listesine bakmak, sezgi değil veri.
   *
   * "Kulak İçi Kulaklık"taki fazladan "kulaklik" bu ölçüte takılmaz: kategori
   * adı, grubun seçeneklerinden biri değil.
   */
  const siblingWords = new Set<string>();
  for (const option of group.options) {
    const folded = fold(option.label);
    if (folded === candidate) continue;
    for (const word of folded.split(" ")) siblingWords.add(word);
  }

  return !extra.some((word) => siblingWords.has(word));
}

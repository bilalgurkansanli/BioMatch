import { marketplaceLabel } from "@/lib/marketplaces";
import { formatPrice } from "@/lib/utils";
import type {
  ConversationStage,
  Marketplace,
  RecommendedProduct,
} from "@/types/chat";

import type { CategoryPlan, PlanQuestion } from "./plan";
import { TIER_LIMITS, type UserTier } from "./tier";
import type { Understanding } from "./understand";

/**
 * ---------------------------------------------------------------------------
 * Sohbet durum makinesi
 * ---------------------------------------------------------------------------
 * Akış tek bir kurala indirgenmiştir: "eksik olan ilk bilgiyi sor."
 *
 *   ürün yok                -> PRODUCT_TYPE   (ne arıyorsun?)
 *   plan sorusu eksik       -> PRIORITIES     (kategoriye özel sorular)
 *   öncelik eksik           -> PRIORITIES     (bütçe mi performans mı?)
 *   bütçe eksik             -> PRIORITIES     (ne kadar ayırıyorsun?)
 *   hepsi tamam             -> RECOMMENDATION (ürünleri getir, skorla, öner)
 *
 * Aşama durumdan TÜRETİLİR; saklanan bir aşama değişkeninin gerçekle tutarsız
 * kalma riski yoktur.
 *
 * Kategoriye özel sorular artık kodda sabit değil — `CategoryPlan` içinde
 * gelir (küratörlü ya da LLM üretimi, bkz. plan.ts). Asistanın metinleri
 * yine şablondur: sorular deterministik ve test edilebilir olmalı.
 * ---------------------------------------------------------------------------
 */

/** Sohbetin kalıcı hâli — `ChatSession` satırının uygulama içi karşılığı. */
export interface ConversationState {
  id: string;
  /** Normalize kategori anahtarı ("deniz-gozlugu"). */
  productCategory: string | null;
  /** Kategoriye ait plan: etiket, arama terimi, sorular. */
  plan: CategoryPlan | null;
  budgetMin: number | null;
  budgetMax: number | null;
  /** Plan sorularının cevapları + "priority" ve "budget" anahtarları. */
  preferences: Record<string, string>;
  /**
   * Bu oturumda gösterilmiş ürün kimlikleri (`marketplace:externalId`).
   *
   * "Başkalarını göster" isteğinin taşıyıcısı: bu liste olmadan aynı sorgu
   * aynı önbelleği okuyup aynı skorları üretiyor ve kullanıcı beğenmediğini
   * söylediği listeyi tekrar görüyordu.
   *
   * Boş olması aynı zamanda "henüz tavsiye verilmedi" demektir; NLU'ya
   * bağlam olarak bu bilgi gider.
   */
  shownIds: string[];
  /** Kullanıcının dışladığı markalar, karşılaştırma için küçük harfe çevrilmiş. */
  excludedBrands: string[];
  /**
   * Havuzu kurarken kaç EK arama SAYFASININ çekildiği.
   *
   * Mekanizma bir kez değişti: eskiden aynı ürünü farklı ifadelerle aramak
   * denendi, ölçüm (2026-07-28) neredeyse hiç yeni ürün getirmediğini gösterdi
   * (arama motoru eşanlamlıları aynı kümeye indiriyor) ve sayfalamaya geçildi.
   *
   * 0 ile başlar (tek sayfa, hızlı). Kullanıcı daha fazla ürün isteyip havuz
   * yetmediğinde bir artar ve o oturum boyunca korunur — genişletilmiş havuzu
   * her turda yeniden daraltmak, kullanıcıyı gördüğü ürünlere geri götürürdü.
   */
  searchDepth: number;
  /**
   * Kullanıcının açıkça istediği ürün sayısı; söylemediyse null.
   *
   * Oturum boyunca KORUNUR: "6 tane göster" dedikten sonra "başkalarını
   * göster" diyen kullanıcı yine altı ürün bekler, sayıyı her turda yeniden
   * söylemek zorunda kalmamalı. Yeni bir ürün aramasına geçildiğinde
   * `resetState` ile temizlenir.
   */
  requestedCount?: number | null;
  /**
   * Bekleyen soru ÜST ÜSTE kaç turdur cevapsız kaldı.
   *
   * Bu alan bir hatanın izidir: kullanıcı "ikisi de" yazdığında cevap
   * çözülemiyor, durum değişmiyor ve asistan AYNI mesajı harfi harfine tekrar
   * basıyordu. Kullanıcı açısından uygulama donmuş görünüyor — ne anlaşıldığını
   * ne de ne yapması gerektiğini öğreniyor, hiçbir çıkış yolu yok.
   *
   * Sayaç iki davranışı besliyor (bkz. `questionMessage`, `MAX_ANSWER_MISSES`):
   *   1 → soru anlaşılmadığı SÖYLENEREK ve seçenekler açıkça yazılarak sorulur
   *   2 → soru atlanır, tercih "farketmez" sayılır ve akış devam eder
   *
   * Cevap alınınca ya da kategori değişince sıfırlanır. Kalıcı olması şart:
   * durum her istekte veritabanından yeniden kuruluyor, bellekte tutulan bir
   * sayaç ikinci mesajda sıfırlanmış olurdu.
   */
  missedAnswers?: number;
  /**
   * SON turda gösterilen ürünlerin kısa hâli.
   *
   * Neden state'te duruyor: kullanıcı listeyi gördükten sonra onun HAKKINDA
   * soru soruyor — "bu 4'ünden hangisini önerirsin?", "2 numara neden daha
   * pahalı?". Cevap katmanının elinde ürünler yoksa bu sorulara "bunu tam
   * olarak açıklayamadım" demekten başka seçeneği kalmıyordu.
   *
   * `shownIds` bu iş için yetmez: o yalnızca kimlik taşır, ad/fiyat taşımaz.
   *
   * Yalnızca EN SON liste tutulur, biriktirilmez — geçmiş listelerin hepsini
   * saklamak JSONB satırını şişirir ve kullanıcı zaten ekrandakini soruyor.
   */
  lastRecommendations?: ShownProduct[];
}

/**
 * Cevap katmanına taşınan ürün özeti.
 *
 * Görsel, bağlantı ve gerekçe metni BİLİNÇLİ olarak dışarıda: soruyu
 * yanıtlamak için gerekmiyorlar ve her turda JSONB'ye yazılacak veriyi
 * gereksiz büyütüyorlar.
 */
export interface ShownProduct {
  id: string;
  rank: number;
  name: string;
  brand: string | null;
  price: number;
  sellerCount?: number;
  /** 0–1 arası F/P skoru; kartta yüzde olarak gösterilen değer. */
  fpScore: number;
}

/**
 * Tavsiye verildikten SONRA gelen mesajın ne istediği.
 *
 * Bunlar yeni bir ürün talebi değildir; mevcut listeyi değiştirme isteğidir.
 * Ayrı bir alan olarak taşınmalarının sebebi, kategori çıkarımının önüne
 * geçmeleri gerekmesi — "bunları beğenmedim" bir ürün adı değildir.
 */
export type Refinement =
  | "none"
  /** "beğenmedim", "başkaları", "başka seçenek var mı" */
  | "show_other"
  /** "daha ucuzları göster" */
  | "cheaper"
  /** "bütçemi artırayım" */
  | "raise_budget"
  /** "Logitech olmasın" — `excludeBrand` ile birlikte gelir */
  | "exclude_brand"
  /** "en baştan göster" — gösterilenler listesi temizlenir */
  | "show_again";

/**
 * Bu iyileştirmede daha önce gösterilen ürünler atlanmalı mı?
 *
 * `exclude_brand` atlamaz: kullanıcı "Logitech olmasın" derken beğendiği
 * diğer ürünlerin kaybolmasını istemez, yalnızca o markanın çıkmasını ister.
 */
export function skipsShownProducts(refinement: Refinement): boolean {
  return (
    refinement === "show_other" ||
    refinement === "cheaper" ||
    refinement === "raise_budget"
  );
}

/**
 * "Daha ucuzları göster" isteğinde ürünlerin ALTINDA kalması gereken fiyat.
 *
 * Neden gerekli: bu istek eskiden yalnızca sıralama önceliğini `budget` yapıyor,
 * fiyata hiçbir sınır koymuyordu. Gösterilenler de atlandığı için elde yalnızca
 * DAHA PAHALI ürünler kalıyor ve "daha ucuzları göster" diyen kullanıcıya 479
 * TL'lik listeden sonra 1.724 TL'lik ürünler gösteriliyordu — istek tam tersine
 * çalışıyordu (gözlemlendi 2026-07-28).
 *
 * Ölçüt gösterilen listenin EN UCUZU: kullanıcı "daha ucuz" derken ekranda
 * gördüğü en iyi fiyatı kastediyor. Ortalamayı almak, listede zaten gördüğü
 * ürünleri "daha ucuz" diye geri gösterirdi.
 *
 * `budgetMax` alanına yazılmamasının sebebi: bütçe filtresinde %10 tolerans var
 * (bkz. fetch.ts, BUDGET_TOLERANCE). Tolerans burada zararlı — "daha ucuz"
 * isteğinde %10 yukarı taşma, isteğin kendisini geçersiz kılar.
 */
export function cheaperThreshold(state: ConversationState): number | null {
  const prices = (state.lastRecommendations ?? []).map((product) => product.price);
  return prices.length > 0 ? Math.min(...prices) : null;
}

/**
 * Fiyat/performans önceliğini tutan tercih anahtarı.
 *
 * ARTIK KULLANICIYA SORULMUYOR. Eskiden "Seçerken hangisi senin için daha ağır
 * basıyor? Bütçe / Dengeli / Performans" diye soruluyordu; soru kaldırıldı
 * çünkü kullanıcı için soyut kalıyor ve bütçe hedefe dönüştükten sonra
 * gereksizleşti — "5.000 TL" demek zaten fiyat beklentisini bildiriyor
 * (bkz. fetch.ts, bütçe tabanı ve score.ts, yakınlık skorlaması).
 *
 * Anahtar KALDI çünkü hâlâ dolduruluyor — ama artık soruyla değil, kullanıcının
 * davranışıyla: "daha ucuzları göster" bunu `budget` yapıyor, "bütçemi
 * artırayım" geri `balanced`'a çekiyor (bkz. `applyRefinement`). Söylenmemişse
 * `toPriorityMode` varsayılan olarak `balanced` veriyor.
 */
const PRIORITY_KEY = "priority";

/**
 * "Tercihim yok" anlamına gelen, HER soru için geçerli cevap değeri.
 *
 * Neden gerekli: seçenekler kapalı bir küme ve kullanıcının "ikisi de",
 * "farketmez", "sen seç" demesi bu kümenin dışında kalıyordu. Cevap
 * doğrulamadan geçemiyor, soru cevapsız sayılıyor ve tekrar soruluyordu —
 * kullanıcı geçerli bir şey söylediği hâlde ilerleyemiyordu.
 *
 * Değer bilerek `"any"`: aşağı akış bunu ZATEN nötr biliyor ve filtreye
 * çevirmiyor (bkz. lib/products/query.ts ve lib/products/akakce-filter.ts,
 * `NEUTRAL_VALUES`). Yeni bir değer uydursaydık "ikisi de" diyen kullanıcı bu
 * kez hiçbir ürünün eşleşmediği bir filtreye çarpardı — daha sessiz bir hata.
 *
 * `BUDGET_QUESTION` de aynı değeri kullanıyor; oradaki anlamı "bütçe sınırım
 * yok" ve `pendingQuestion` bunu böyle okuyor.
 */
export const NO_PREFERENCE = "any";

/**
 * Bir soru kaç tur cevapsız kalınca ATLANIR.
 *
 * 2 seçildi çünkü 1 fazla acele, 3 fazla inatçı: ilk anlaşılmama gerçekten
 * kullanıcının ifadesinden kaynaklanmış olabilir ve seçenekleri açıkça yazan
 * ikinci deneme çoğu zaman çözüyor. Üçüncü kez sormak ise kullanıcının
 * cevaplamak istemediği bir soruyu dayatmak olur.
 *
 * Atlamanın bedeli küçük: cevap `NO_PREFERENCE` oluyor, yani o boyutta filtre
 * uygulanmıyor. Alternatif — sonsuza kadar sormak — kullanıcıyı tamamen
 * kilitliyordu.
 */
export const MAX_ANSWER_MISSES = 2;

/**
 * "Farketmez" hızlı yanıtının etiketi.
 *
 * Yalnızca ANLAŞILMAYAN turda sunuluyor, her soruda değil: her soruya bir
 * "farketmez" düğmesi koymak, kullanıcıyı düşünmeden geçmeye davet ederdi ve
 * cevapsız her boyut daha kötü bir ürün listesi demek. Ama tıkanan kullanıcıya
 * çıkış yolu göstermek başka bir şey.
 */
const FARKETMEZ_REPLY = "Farketmez";

/**
 * Bütçe sorusu. Serbest metinle de cevaplanabildiği için seçenekler yalnızca
 * hızlı yanıt olarak sunulur; asıl çözümleme `understand()` içinde yapılır.
 */
const BUDGET_QUESTION: PlanQuestion = {
  id: "budget",
  prompt: "Bütçen ne kadar? Rakam yazabilirsin (örn. 2500 TL).",
  options: [{ label: "Bütçem esnek, farketmez", value: "any" }],
};

/**
 * Kategori sorulurken gösterilen ÖRNEKLER — kısıtlama değil.
 * Kullanıcı bunların dışında her ürünü arayabilir.
 */
const CATEGORY_EXAMPLES = [
  "Kablosuz kulaklık",
  "Deniz gözlüğü",
  "Robot süpürge",
  "Kamp sandalyesi",
];

// ---------------------------------------------------------------------------
// Durum sorguları
// ---------------------------------------------------------------------------

/**
 * Cevaplanmayı bekleyen ilk soruyu döndürür; hepsi cevaplandıysa null.
 *
 * Sıra: plana özel sorular -> BÜTÇE.
 *
 * Bütçe EN SONDA ve mutlaka soruluyor. Bir ara en başa alınmıştı; kullanıcı
 * tercihi sonda olması yönünde — ürünü konuşmadan fiyat sormak, sohbeti pazarlık
 * gibi başlatıyor.
 *
 * "En sonda" ile "sorulmuyor" ayrı şeyler: soru buradan atlanmıyor, yalnızca
 * kullanıcı bütçesini KENDİ söylediyse (mesajında rakam geçtiyse) ya da
 * önemsiz olduğunu belirttiyse geçiliyor. Aşama makinesi de bu soru
 * cevaplanana kadar tavsiyeye geçemiyor (bkz. `stageFor`), yani bütçe
 * sorulmadan ürün listelenmesi mümkün değil.
 */
export function pendingQuestion(state: ConversationState): PlanQuestion | null {
  if (!state.plan) return null;

  for (const question of state.plan.questions) {
    if (!state.preferences[question.id]) return question;
  }

  const budgetKnown =
    state.budgetMin !== null ||
    state.budgetMax !== null ||
    state.preferences[BUDGET_QUESTION.id] === "any";

  if (!budgetKnown) return BUDGET_QUESTION;

  return null;
}

/**
 * `preferences` içinden YALNIZCA ürün filtresi olabilecek anahtarları süzer.
 *
 * Bu bag "priority" ve "budget" gibi akış kontrol değerlerini de taşır; bunlar
 * hiçbir ürünün etiketi değildir ve filtreye verilirse tüm ürünleri elerler.
 */
export function productFilters(state: ConversationState): Record<string, string> {
  if (!state.plan) return {};

  const filters: Record<string, string> = {};
  for (const question of state.plan.questions) {
    const answer = state.preferences[question.id];
    if (answer) filters[question.id] = answer;
  }

  return filters;
}

/** Aşamayı durumdan türetir. */
export function stageFor(state: ConversationState): ConversationStage {
  if (!state.plan) return "PRODUCT_TYPE";
  return pendingQuestion(state) ? "PRIORITIES" : "RECOMMENDATION";
}

// ---------------------------------------------------------------------------
// Durum geçişi
// ---------------------------------------------------------------------------

/**
 * Çıkarım sonucunu duruma uygular ve YENİ bir durum nesnesi döndürür.
 *
 * @param asked    Bu mesaj gönderilmeden önce sorulmuş olan soru.
 * @param newPlan  Kategori değiştiyse yeni plan (route tarafından üretilir);
 *                 değişmediyse null.
 * @param planCorrected Plan, kullanıcının "bu sorular ürünüme uymuyor"
 *                 itirazı üzerine AYNI kategori için yeniden kuruldu mu?
 *                 Anahtar değişmediği için buradan anlaşılamıyor, söylenmesi
 *                 gerekiyor.
 */
export function applyUnderstanding(
  state: ConversationState,
  understanding: Understanding,
  asked: PlanQuestion | null,
  newPlan: CategoryPlan | null,
  planCorrected = false,
): ConversationState {
  const preferences = { ...state.preferences };

  if (asked && understanding.answer) {
    preferences[asked.id] = understanding.answer;
  }

  if (understanding.budgetIrrelevant) {
    preferences[BUDGET_QUESTION.id] = NO_PREFERENCE;
  }

  /**
   * Kategori değişirse (kullanıcı "aslında kulaklık bakıyorum" derse) o
   * kategoriye ait cevaplar geçersizdir — yalnızca kategoriden bağımsız
   * alanlar (öncelik, bütçe) taşınır.
   */
  const categoryChanged =
    newPlan !== null && newPlan.key !== state.productCategory;

  /**
   * Plan DEĞİŞTİ mi — kategori değişmesi ŞART DEĞİL.
   *
   * Düzeltme durumunda anahtar aynı kalıyor ama sorular tamamen yenileniyor.
   * Eski cevaplar artık var olmayan soru kimliklerine ait, gösterilmiş ürünler
   * de yanlış anlaşılmış bir kategoriye — ikisi de temizlenmeli. Bu yüzden
   * aşağıda `categoryChanged` yerine bu değer kullanılıyor.
   */
  const planChanged = categoryChanged || (planCorrected && newPlan !== null);

  /**
   * Bu tur GERÇEKTEN İLERLEDİ Mİ?
   *
   * Soru "hangi alanlar boş" değil, "durum yerinden oynadı mı". Aradaki fark
   * bir hataya mal oldu (gözlemlendi 2026-07-30):
   *
   *   Kullanıcı "Yatay Bisiklet" yazdı, asistan yol/dağ/şehir bisikleti
   *   sordu — yanlış sorular. Kullanıcı "Hayır, yatay bisiklet yani sabit
   *   yerinde duran" diye DÜZELTTİ. Model bundan `categoryLabel: "yatay
   *   bisiklet"` çıkardı; alan dolduğu için eski koşul bunu "ilerleme" saydı
   *   ve sayaç artmadı. Ama kategori anahtarı AYNI çıktığı (`yatay-bisiklet`)
   *   için plan da yenilenmedi. Sonuç: hiçbir şey değişmedi ve asistan aynı
   *   soruyu harfi harfine tekrar sordu.
   *
   * `categoryLabel` dolu olması ilerleme DEĞİL; ilerleme, o etiketin gerçekten
   * yeni bir plan üretmesi. Ölçüt artık `categoryChanged`.
   *
   * İlerleme sayılan durumlar:
   *   - cevap çözüldü
   *   - kullanıcı bilgi sordu: akış zaten cevap verip devam ediyor
   *   - bütçe söyledi
   *   - kategori GERÇEKTEN değişti: soru artık geçersiz, sayacın anlamı kalmadı
   */
  const missedThisTurn =
    asked !== null &&
    understanding.answer === null &&
    understanding.question === null &&
    !planChanged &&
    !understanding.budgetIrrelevant &&
    understanding.budgetMin === null &&
    understanding.budgetMax === null;

  const missedAnswers = missedThisTurn ? (state.missedAnswers ?? 0) + 1 : 0;

  /**
   * Eşiğe gelindiyse soru ATLANIR: tercih yokmuş sayılır ve akış ilerler.
   *
   * Burada bilerek `preferences` yazılıyor, soru listesinden çıkarılmıyor —
   * `pendingQuestion` "cevabı olan soruyu sorma" kuralıyla çalışıyor, yani
   * cevabı doldurmak soruyu kapatmanın doğal yolu. Ayrıca `NO_PREFERENCE`
   * aşağı akışta nötr olduğu için ürün filtresine dönüşmüyor.
   */
  const giveUp = asked !== null && missedAnswers >= MAX_ANSWER_MISSES;
  if (giveUp) {
    preferences[asked.id] = NO_PREFERENCE;
  }

  const carriedPreferences = planChanged
    ? Object.fromEntries(
        Object.entries(preferences).filter(([key]) =>
          [PRIORITY_KEY, BUDGET_QUESTION.id].includes(key),
        ),
      )
    : preferences;

  return {
    id: state.id,
    productCategory: newPlan ? newPlan.key : state.productCategory,
    plan: newPlan ?? state.plan,
    budgetMin: understanding.budgetMin ?? state.budgetMin,
    budgetMax: understanding.budgetMax ?? state.budgetMax,
    preferences: carriedPreferences,
    /**
     * Kategori değiştiyse gösterim geçmişi ve marka dışlamaları da sıfırlanır:
     * mouse ararken dışlanan marka kulaklık aramasını kısıtlamamalı, mouse
     * listesi de kulaklık sayfasında "zaten gösterildi" sayılmamalı.
     */
    shownIds: planChanged ? [] : state.shownIds,
    excludedBrands: planChanged ? [] : state.excludedBrands,
    searchDepth: planChanged ? 0 : state.searchDepth,
    /**
     * İstenen ürün sayısı kategori değişince sıfırlanır: "mouse için 6 tane
     * göster" diyen kullanıcı, kulaklığa geçtiğinde de altı ürün istediğini
     * söylemiş olmaz. Aynı kategoride kaldığı sürece ise korunur.
     */
    /**
     * Burada BİLEREK `planChanged` değil `categoryChanged` var: plan düzeltmesi
     * kategori değişimi değil. "3 tane göster" diyen kullanıcı, sorularımızı
     * düzelttiği için isteğini kaybetmemeli.
     */
    requestedCount: categoryChanged
      ? (understanding.requestedCount ?? null)
      : (understanding.requestedCount ?? state.requestedCount ?? null),
    /**
     * Kategori değişince liste de geçersizdir: kullanıcı artık kulaklık
     * bakıyorsa, mouse listesi hakkında soru sormuyor demektir.
     */
    lastRecommendations: planChanged ? [] : (state.lastRecommendations ?? []),
    /**
     * Soru atlandıysa sayaç da sıfırlanır: sıradaki soru temiz bir sayfayla
     * başlamalı, önceki sorunun başarısızlığını devralmamalı.
     */
    missedAnswers: planChanged || giveUp ? 0 : missedAnswers,
  };
}

// ---------------------------------------------------------------------------
// Asistan metinleri
// ---------------------------------------------------------------------------

/**
 * Ürün sorulduğunda gösterilen mesaj.
 *
 * @param failedToUnderstand Kullanıcı bir şey yazdı ama ürün çözülemediyse true.
 */
export function categoryPrompt(failedToUnderstand: boolean): {
  content: string;
  quickReplies: string[];
} {
  return {
    content: failedToUnderstand
      ? "Ne aradığını tam çözemedim. Ürün adını yazar mısın? Örneğin:"
      : "Hangi ürünü arıyorsun? Ürün adını yazman yeterli.",
    quickReplies: CATEGORY_EXAMPLES,
  };
}

/**
 * "BioMatch nedir?" türü kimlik sorularına verilen yanıt.
 *
 * Konu dışı yanıtından AYRI bir metin olmak zorundaydı: kullanıcı asistanın ne
 * olduğunu sorduğunda "ben yalnızca alışverişte yardımcı olabiliyorum" demek,
 * sorulan soruyu cevaplamadan geri çevirmek oluyordu — hem kaba hem de
 * kullanıcının uygulamayı anlamasını engelliyor.
 *
 * Sayılar `TIER_LIMITS`ten okunuyor; burada elle yazılsaydı limit değiştiğinde
 * asistan yanlış bilgi vermeye devam ederdi.
 *
 * @param tier Soruyu soran kullanıcının katmanı — kendi hakkını görsün.
 */
export function aboutMessage(tier: UserTier): {
  content: string;
  quickReplies: string[];
} {
  const limits = TIER_LIMITS[tier];

  const quota =
    tier === "guest"
      ? `Misafir olarak ${limits.searches} arama yapabilirsin; bu hak ` +
        `yenilenmiyor. Google ile giriş yaparsan günde ` +
        `${TIER_LIMITS.member.searches} arama hakkın olur ve sohbetlerin kaydedilir.`
      : `Günde ${limits.searches} arama hakkın var ve sohbetlerin kaydediliyor.`;

  return {
    content:
      "Ben BioMatch — yapay zekâ destekli bir alışveriş asistanıyım.\n\n" +
      "Ne aradığını söylüyorsun, ihtiyacını netleştirmek için birkaç kısa soru " +
      "soruyorum (kullanım amacı, öncelik, bütçe). Sonra Türkiye'deki fiyat " +
      "karşılaştırma ve satış sitelerinden güncel ürünleri toplayıp senin " +
      "cevaplarına göre eliyorum ve en uygun 3–6 ürünü fiyat/performans " +
      "sırasıyla gösteriyorum. Aynı ürün başka mağazada daha ucuzsa onu da " +
      "belirtiyorum.\n\n" +
      /**
       * Buraya "komisyon almıyorum" gibi bir TİCARİ iddia yazılmadı: bu koda
       * değil iş modeline bağlı bir söz ve yarın ortaklık bağlantısı eklenirse
       * asistan farkında olmadan yalan söylemeye başlar.
       */
      "Ürünleri ben satmıyorum; karşılaştırıp satıcının sayfasına yönlendiriyorum.\n\n" +
      quota +
      "\n\nBaşlamak için aradığın ürünün adını yazman yeterli.",
    quickReplies: CATEGORY_EXAMPLES,
  };
}

/**
 * Türkçe dışında bir dilde yazılmış mesajlara verilen yanıt.
 *
 * YANIT DA TÜRKÇE ve bu bilinçli bir karar: asistan tek dilli. Karşılama
 * cümlesini İngilizce yazmak, "aslında İngilizce de biliyorum" demek olurdu ve
 * kullanıcı bir sonraki mesajını yine İngilizce yazardı — bu kez cevapsız
 * kalarak. Sınırı ilk mesajda ve tek dilde koymak daha dürüst.
 *
 * Metin KISA ve suçlayıcı değil: kullanıcı bir kural çiğnemedi, yalnızca
 * kapsamımızın dışında kaldı. Kategori örnekleri de gösteriliyor — Türkçe
 * yazmayı deneyecek biri için en hızlı başlangıç onlar.
 */
export function foreignLanguageMessage(): {
  content: string;
  quickReplies: string[];
} {
  return {
    content:
      "Yalnızca Türkçe hizmet verebiliyorum. Aradığın ürünü Türkçe yazarsan " +
      "sana yardımcı olabilirim.",
    quickReplies: CATEGORY_EXAMPLES,
  };
}

/** Konu dışı mesajlara verilen yanıt — rol sınırını nazikçe hatırlatır. */
export function offTopicMessage(): { content: string; quickReplies: string[] } {
  return {
    content:
      "Ben yalnızca alışveriş konusunda yardımcı olabiliyorum: ürün bulup " +
      "fiyat/performans karşılaştırması yapıyorum.\n\n" +
      "Aradığın bir ürün varsa adını yazman yeterli.",
    quickReplies: CATEGORY_EXAMPLES,
  };
}

/**
 * Günlük ücretsiz arama hakkı bittiğinde gösterilen mesaj.
 *
 * Hata değil, normal bir asistan mesajı olarak döner: sohbet penceresi
 * kapanmasın, kullanıcı ne yapabileceğini görsün.
 */
export function quotaExhaustedMessage(
  tier: UserTier,
  limit: number,
): {
  content: string;
  quickReplies: string[];
} {
  /**
   * Misafire "yarın tekrar gel" DENMEZ: hakkı ömürlük, yarın da yenilenmiyor.
   * Yanlış bir umut vermek, kullanıcıyı boşuna geri getirmek olurdu.
   */
  if (tier === "guest") {
    return {
      content:
        `Daha fazla hakkınız bulunmamaktadır. Daha fazla ürüne bakmak için ` +
        `Google ile giriş yapınız.\n\n` +
        `Misafir olarak ${limit} ürün araması yapılabiliyor ve bu hak ` +
        `yenilenmiyor. Giriş yaparsanız günde ` +
        `${TIER_LIMITS.member.searches} arama hakkınız olur ve sohbetleriniz ` +
        `kaydedilir.`,
      quickReplies: [],
    };
  }

  return {
    content:
      `Bugünlük arama hakkın doldu (günde ${limit} ürün araması).\n\n` +
      `Yarın tekrar uğrayabilirsin.`,
    quickReplies: [],
  };
}

/**
 * MESAJ hakkı bittiğinde gösterilen mesaj — arama hakkından AYRI.
 *
 * İkisinin farklı metinler taşıması şart, çünkü kullanıcıya söyledikleri
 * farklı: arama hakkı bittiğinde "yeni bir ürün arayamazsın ama bu sohbete
 * devam edebilirsin", mesaj hakkı bittiğinde ise sohbetin kendisi kapanıyor.
 * Tek metin kullansaydık, mesaj duvarına çarpan kullanıcı yeni bir arama
 * denemekle vakit kaybederdi.
 *
 * Bu sınır normal kullanımda GÖRÜLMEZ (bkz. lib/chat/tier.ts, `messages`);
 * metin de buna göre yazıldı — suçlayıcı değil, olağan bir sınır bildirimi.
 */
export function messageQuotaExhaustedMessage(
  tier: UserTier,
  limit: number,
): {
  content: string;
  quickReplies: string[];
} {
  if (tier === "guest") {
    return {
      content:
        `Misafir olarak yazabileceğin mesaj hakkı doldu (${limit} mesaj).\n\n` +
        `Google ile giriş yaparsan çok daha fazla mesaj yazabilir, günde ` +
        `${TIER_LIMITS.member.searches} ürün araması yapabilir ve sohbetlerin ` +
        `kaydedilir.`,
      quickReplies: [],
    };
  }

  return {
    content:
      `Bugünlük mesaj hakkın doldu (günde ${limit} mesaj).\n\n` +
      `Yarın tekrar uğrayabilirsin.`,
    quickReplies: [],
  };
}

/** Yasa dışı/zararlı ürün taleplerine verilen yanıt. */
export function disallowedMessage(): { content: string; quickReplies: string[] } {
  return {
    content:
      "Bu ürün için yardımcı olamam. Yasal olarak satılabilen ürünlerde " +
      "elimden geleni yaparım.",
    quickReplies: CATEGORY_EXAMPLES,
  };
}

/** Bekleyen soruyu mesaja çevirir. */
export function questionMessage(
  state: ConversationState,
  question: PlanQuestion,
): { content: string; quickReplies: string[] } {
  const plan = state.plan;

  // İlk soruyu sorarken kategoriyi teyit et; kullanıcı yanlış anlaşılmayı
  // hemen fark etsin.
  const isFirstQuestion =
    plan !== null &&
    plan.questions.length > 0 &&
    question.id === plan.questions[0].id;

  /**
   * ÖNCEKİ TUR ANLAŞILMADIYSA mesaj değişir.
   *
   * Aynı metni harfi harfine tekrar basmak, kullanıcının gözünde uygulamanın
   * donması demekti: bir şey yazıyor, ekranda tıpatıp aynı cümle beliriyor, ne
   * anlaşılmadığını da ne yapması gerektiğini de öğrenemiyor. Ekrandaki hata
   * tam olarak buydu ("ikisi de" -> aynı soru).
   *
   * Yeni metin üç şeyi birden yapıyor: anlaşılmadığını SÖYLÜYOR, seçenekleri
   * metnin içinde açıkça YAZIYOR (hızlı yanıt düğmelerini görmemiş ya da
   * kullanamayan kullanıcı için) ve çıkış yolunu gösteriyor.
   */
  const misunderstood = (state.missedAnswers ?? 0) > 0;

  if (misunderstood) {
    const choices = question.options.map((option) => option.label).join(" / ");

    return {
      content:
        `Bunu tam anlayamadım. ${question.prompt}\n\n` +
        `Şunlardan birini seçebilirsin: ${choices}. ` +
        `Fark etmiyorsa "farketmez" yazman da yeterli.`,
      quickReplies: [
        ...question.options.map((option) => option.label),
        FARKETMEZ_REPLY,
      ],
    };
  }

  // İlk soruyu sorarken kategoriyi teyit et; kullanıcı yanlış anlaşılmayı
  // hemen fark etsin.
  const prefix = isFirstQuestion && plan ? `Harika, ${plan.label} bakıyoruz. ` : "";

  /**
   * Açıklama varsa ayrı satırda, sorunun ALTINDA verilir.
   *
   * Aynı satıra eklemek soruyu boğuyor; kullanıcı önce ne sorulduğunu görmeli,
   * terimi merak ederse hemen altında bulmalı. Boş satır ayrımı ChatContainer'ın
   * paragraf çizimiyle uyumlu.
   */
  const content = question.hint
    ? `${prefix}${question.prompt}\n\n${question.hint}`
    : `${prefix}${question.prompt}`;

  return {
    content,
    quickReplies: question.options.map((option) => option.label),
  };
}

/**
 * Kullanıcının sorusuna verilen yanıt + kaldığı yerden devam.
 *
 * İki parçalı olması şart: yalnızca yanıt verirsek kullanıcı akışın neresinde
 * olduğunu kaybeder, yalnızca soruyu tekrar sorarsak sorduğu şeyi duymamış
 * gibi görünürüz. Ekrandaki hata tam olarak ikincisiydi.
 *
 * @param answer Üretilen açıklama; üretilemediyse null.
 */
export function answeredQuestionMessage(
  answer: string | null,
  state: ConversationState,
  pending: PlanQuestion | null,
): { content: string; quickReplies: string[] } {
  const lines: string[] = [
    answer ??
      "Bunu tam olarak açıklayamadım, ama seçmene yardımcı olabilirim.",
  ];

  if (pending) {
    // Boş satır: yanıt ile yeniden sorulan soru görsel olarak ayrılsın.
    lines.push("", pending.prompt);

    return {
      content: lines.join("\n"),
      quickReplies: pending.options.map((option) => option.label),
    };
  }

  /**
   * Bekleyen soru yok. Tavsiye zaten verildiyse kullanıcı listeyle devam
   * edebilsin; henüz ürün seçilmediyse kategori örnekleri gösterilir.
   */
  return {
    content: lines.join("\n"),
    quickReplies:
      state.shownIds.length > 0 ? REFINEMENT_REPLIES : CATEGORY_EXAMPLES,
  };
}

/** Bütçe özetini insan diline çevirir. */
function describeBudget(state: ConversationState): string | null {
  const { budgetMin, budgetMax } = state;

  if (budgetMin !== null && budgetMax !== null) {
    return `${formatPrice(budgetMin)} – ${formatPrice(budgetMax)} arası`;
  }
  if (budgetMax !== null) return `${formatPrice(budgetMax)} altı`;
  if (budgetMin !== null) return `${formatPrice(budgetMin)} üstü`;
  return null;
}

/** Tavsiye sonrası sunulan yollar — sohbet burada bitmesin. */
const REFINEMENT_REPLIES = [
  "Başkalarını göster",
  "Daha ucuzları göster",
  "Bütçemi artırayım",
  "Başka ürün arayayım",
];

/** Tavsiye mesajını kurar. */
export function recommendationMessage(
  state: ConversationState,
  recommendations: RecommendedProduct[],
  relaxed: "none" | "preferences" | "budget",
  refinement: Refinement = "none",
  /** Bu turda gerçekten bakılan pazaryerleri — kapsamı dürüstçe bildirmek için. */
  checkedMarketplaces: Marketplace[] = [],
  /**
   * Sıralamayı kim yaptı: asistanın seçim katmanı mı, hesaplanmış skor mu?
   *
   * Kapanış cümlesi bunu doğru söylemek zorunda. Seçim katmanı devredeyken
   * "skora göre sıralandı" demek, kullanıcıya yapılmamış bir işi anlatmak olur.
   */
  selectionSource: "llm" | "score" = "score",
  /**
   * Havuz boşsa sebebi ARIZA mıydı?
   *
   * Bu ayrımı yapmak zorundayız. "Baktım, uyan yok" ile "bakamadım" kullanıcı
   * için tamamen farklı iki durum: ilkinde kriterlerini gevşetmesi gerekir,
   * ikincisinde yapması gereken tek şey tekrar denemek.
   *
   * Ayrım yokken şu yaşandı (2026-07-28): Firecrawl isteği 13 sn'de takıldı,
   * havuz boş kaldı ve asistan "1.000 TL'ye uyan ürün bulamadım, bütçeni
   * esnetir misin?" dedi. Kullanıcı bütçesini artırmayı teklif etti, bir
   * sonraki denemede istek başarılı oldu ve AYNI 1.000 TL bütçeyle dört ürün
   * listelendi — hepsi 1.000 TL'nin altında. Asistan hem yanlış bir sebep
   * göstermiş hem de kullanıcıya olmayan bir sorunu çözdürmüştü.
   */
  sourcesFailed = false,
): { content: string; quickReplies: string[] } {
  const label = state.plan?.label ?? "ürün";

  /**
   * Gösterilecek YENİ ürün kalmadı.
   *
   * Bu "sonuç bulunamadı"dan farklı bir durum: ürün var, hepsini zaten
   * gösterdik. Aynı mesajı vermek hem yanlış hem de çıkışsız olurdu —
   * kullanıcı neyi değiştireceğini bilemez.
   */
  /**
   * "Daha ucuzları göster" ama daha ucuzu yok.
   *
   * Bu kontrol aşağıdaki "gösterecek başka ürün kalmadı" dalından ÖNCE gelmek
   * zorunda: `cheaper` de `skipsShownProducts` kapsamında olduğu için oraya
   * düşüyor ve kullanıcı "başka ürün kalmadı" cevabını alıyordu — oysa ürün
   * var, sadece daha ucuzu yok. İkisi farklı durumlar, farklı çıkış yolları
   * gerektiriyor.
   */
  if (recommendations.length === 0 && refinement === "cheaper") {
    const floor = cheaperThreshold(state);

    return {
      content:
        `Bundan daha ucuz ${label} bulamadım` +
        (floor !== null ? ` — gördüğün en uygun fiyat ${formatPrice(floor)}` : "") +
        `. İstersen farklı bir özellik arayabilir ya da başka bir ürüne bakabiliriz.`,
      quickReplies: ["Tümünü tekrar göster", "Başka ürün arayayım"],
    };
  }

  if (recommendations.length === 0 && skipsShownProducts(refinement)) {
    return {
      content:
        `Bu kategoride sana gösterebileceğim başka ${label} kalmadı. ` +
        `Bütçeyi değiştirirsek ya da farklı bir özellik ararsak yeni ` +
        `seçenekler çıkarabilirim.`,
      quickReplies: [
        "Tümünü tekrar göster",
        "Bütçemi artırayım",
        "Başka ürün arayayım",
      ],
    };
  }

  /**
   * Arıza — kullanıcının kriterlerini SUÇLAMA.
   *
   * Bütçeyi ya da tercihleri değiştirmesini istemek burada zararlı: sorun
   * onlarda değil, kullanıcı boşuna uğraşır ve değiştirdiği ayar sonraki
   * turda yanlış sonuç verir.
   */
  /**
   * METİN İKİ KEZ DÜZELTİLDİ; ikincisinin sebebi ölçülmüş bir yanlışlık.
   *
   * Eski hâli şöyleydi: "bu geçici bir bağlantı sorunu, senin bütçen ya da
   * tercihlerinle ilgisi yok. Tekrar deneyeyim mi?" İki cümlesi de sorunluydu:
   *
   *   1. "GEÇİCİ BAĞLANTI SORUNU" — arızanın sebebini biliyormuş gibi
   *      konuşuyordu. 2026-07-30'da gerçekleşen arıza bağlantı sorunu DEĞİLDİ:
   *      kaynak site bot korumasına geçmişti ve o gün ne kadar denense
   *      düzelmeyecekti. Kullanıcı, sonu olmayan bir "tekrar dene" döngüsüne
   *      davet ediliyordu.
   *
   *   2. "SENİN BÜTÇENLE İLGİSİ YOK" — doğruyu söylerken yanlış bir güvence
   *      veriyordu. Kullanıcının bütçesiyle ilgisi yoktu ama ARAMA HAKKIYLA
   *      doğrudan ilgisi vardı: hak plan kurulurken harcanıyor ve o turda
   *      yanıyordu. Cümle, tam da kaybedilen şeyin kaybedilmediğini ima
   *      ediyordu.
   *
   * Yeni metin sebep UYDURMUYOR ("ulaşamadım" — bildiğimiz kadarı bu) ve
   * hakkın iade edildiğini AÇIKÇA söylüyor. İade sözü boş değil; rota bunu
   * gerçekten yapıyor (bkz. app/api/chat/route.ts — `refundQuota`) ve o kod
   * kalkarsa bu cümle de kalkmalı.
   */
  if (recommendations.length === 0 && sourcesFailed) {
    return {
      content:
        `Fiyat kaynağına şu an ulaşamadım. Sorun senin bütçende ya da ` +
        `tercihlerinde değil, bizim veri kaynağımızda — bu yüzden arama ` +
        `hakkını harcamadım, iade ettim.\n\n` +
        `Hemen tekrar denemek işe yarayabilir; yaramazsa kaynak bir süredir ` +
        `kapalı olabilir, biraz sonra dönmeni öneririm.`,
      quickReplies: ["Yeniden dene", "Başka ürün arayayım"],
    };
  }

  if (recommendations.length === 0) {
    return {
      content:
        `Bu kriterlere uyan ${label} bulamadım. Bütçeyi biraz esnetmeyi veya ` +
        `tercihleri değiştirmeyi dener misin?`,
      quickReplies: ["Bütçemi artırayım", "Başka ürün arayayım"],
    };
  }

  const budget = describeBudget(state);
  const count = recommendations.length;
  const lines: string[] = [];

  /**
   * Baş cümle önce iyileştirme isteğine cevap verir: kullanıcı "başkalarını
   * göster" dediyse "senin için en iyi N X bunlar" demek, isteğini duymamış
   * gibi görünür. Filtre gevşetme notu varsa altına eklenir.
   */
  switch (refinement) {
    case "show_other":
      lines.push(`Peki, işte ${count} farklı ${label}:`);
      break;
    case "cheaper":
      lines.push(`Daha uygun fiyatlı ${count} ${label} getirdim:`);
      break;
    case "raise_budget":
      lines.push(`Bütçe sınırını kaldırdım. İşte ${count} ${label}:`);
      break;
    case "exclude_brand":
      lines.push(
        `Tamam, ${state.excludedBrands.join(" ve ")} listede yok. ` +
          `İşte ${count} ${label}:`,
      );
      break;
    default:
      switch (relaxed) {
        case "preferences":
          lines.push(
            `Tercihlerinin tamamına uyan ${label} çıkmadı, bu yüzden bütçene sadık ` +
              `kalıp en yakın seçenekleri getirdim.`,
          );
          break;
        case "budget":
          lines.push(
            `Bütçene uyan ${label} bulamadım, o yüzden bütçe filtresini kaldırdım. ` +
              `İşte kategorideki en iyi seçenekler:`,
          );
          break;
        default:
          lines.push(
            budget
              ? `${budget} bütçeyle senin için en iyi ${count} ${label} bunlar:`
              : `Senin için en iyi ${count} ${label} bunlar:`,
          );
      }
  }

  /**
   * Kullanıcı belirli bir sayı istedi ama o kadarını gösteremiyoruz.
   *
   * Sessizce eksik göstermek, isteğini duymamış gibi davranmaktır: kullanıcı
   * üç ürün bekleyip ikisini görünce hatanın kendisinde mi bizde mi olduğunu
   * bilemez. Sebebi söylemek aynı zamanda çıkış yolunu da gösteriyor.
   */
  const requested = state.requestedCount ?? null;
  if (requested !== null && count < requested) {
    lines.push(
      "",
      `${requested} ürün istemiştin ama bu kriterlere uyan ${count} tane ` +
        `kaldı. Bütçeyi genişletir ya da tercihleri gevşetirsek daha fazlasını ` +
        `bulabilirim.`,
    );
  }

  // İyileştirme baş cümleyi devraldıysa gevşetme bilgisi kaybolmasın.
  if (refinement !== "none" && relaxed !== "none") {
    lines.push(
      "",
      relaxed === "budget"
        ? "Bunun için bütçe filtresini kaldırmam gerekti."
        : "Tercihlerinin tamamına uyan çıkmadı, en yakınlarını aldım.",
    );
  }

  /**
   * `fetchProducts` üst bütçeye küçük bir tolerans tanır. Bundan yararlanan bir
   * ürün listeye girdiyse bunu söylemek zorundayız — aksi halde kullanıcı
   * "3.000 TL altı" isteyip 3.149 TL'lik ürün görür.
   */
  const overBudget =
    state.budgetMax !== null &&
    recommendations.some((product) => product.price > state.budgetMax!);

  if (overBudget) {
    lines.push(
      "",
      "Not: Listede bütçeni bir miktar aşan seçenek var — fiyat/performansta " +
        "belirgin şekilde öne çıktığı için dahil ettim.",
    );
  }

  /**
   * Hangi mağazalara BAKILDIĞI söylenir.
   *
   * Bu cümle olmadan liste, bakmadığımız mağazalarda daha ucuzu olmadığını
   * ima ediyordu. Üç mağazaya bakıp "en ucuz bu" demek, Türkiye'deki diğer
   * onlarca mağaza hakkında sahip olmadığımız bir bilgiyi iddia etmek olur.
   * Kapsamı söylemek, iddiayı doğru hâle getiriyor.
   */
  if (checkedMarketplaces.length > 0) {
    const names = checkedMarketplaces.map(marketplaceLabel);
    const list =
      names.length === 1
        ? names[0]
        : `${names.slice(0, -1).join(", ")} ve ${names.at(-1)}`;

    lines.push("", `${list} üzerinde baktım.`);
  }

  /**
   * Kapanış cümlesi iki eksende değişir ve ikisi de DOĞRULUK meselesi:
   *
   *   - Puan verisi: Akakçe puan/yorum yayımlamıyor. O kümede "yorum puanı
   *     değerlendirildi" demek hesaplanmamış bir şeyi iddia etmekti.
   *   - Sıralamayı yapan: seçim katmanı devredeyse sıra modelin, skorun değil.
   */
  const hasRatings = recommendations.some((product) => product.rating !== null);

  const basis = hasRatings
    ? "fiyat, yorum puanı ve yorum sayısı"
    : "fiyat ve ürünün kaç mağazada satıldığı";

  lines.push(
    "",
    selectionSource === "llm"
      ? `Aday ürünleri senin cevaplarına göre eleyip ${basis} dengesine ` +
          "göre sıraladım."
      : `Sıralama ${basis} birlikte değerlendiren fiyat/performans skoruna ` +
          "göre yapıldı.",
  );

  return { content: lines.join("\n"), quickReplies: REFINEMENT_REPLIES };
}

/**
 * "Listeyi yeniden göster" isteği.
 *
 * `isResetRequest` ile ÇAKIŞIR: "en baştan göster" hem "baştan" kelimesini
 * taşır hem de sohbeti sıfırlamak istemez — kullanıcı aynı kategoride kalıp
 * listenin başına dönmek ister. Sıfırlama kontrolü bu yüzden önce buraya bakar.
 */
export function isShowAgainRequest(message: string): boolean {
  return /tümünü tekrar|tumunu tekrar|tekrar göster|tekrar goster|hepsini göster|hepsini goster|en baştan göster|en bastan goster|baştan listele|bastan listele|yeniden dene|tekrar dene|bir daha dene/.test(
    message.toLocaleLowerCase("tr-TR"),
  );
}

/** Kullanıcının sohbeti sıfırlamak istediğini anlar. */
export function isResetRequest(message: string): boolean {
  // Listeyi tekrar istemek sohbeti sıfırlamak değildir.
  if (isShowAgainRequest(message)) return false;

  const text = message.toLocaleLowerCase("tr-TR");
  return (
    text.includes("baştan") ||
    text.includes("bastan") ||
    text.includes("başka ürün") ||
    text.includes("baska urun") ||
    text.includes("sıfırla") ||
    text.includes("sifirla")
  );
}

/** Sohbeti ürün seçimine döndürür. */
export function resetState(state: ConversationState): ConversationState {
  return {
    id: state.id,
    productCategory: null,
    plan: null,
    budgetMin: null,
    budgetMax: null,
    preferences: {},
    shownIds: [],
    excludedBrands: [],
    searchDepth: 0,
    requestedCount: null,
    lastRecommendations: [],
  };
}

/**
 * Tavsiye verildikten sonraki iyileştirme isteğini duruma uygular.
 *
 * `show_other` burada durumu DEĞİŞTİRMEZ: gösterilenleri atlama kararı
 * `skipsShownProducts` ile çağıran tarafta verilir, çünkü atlanacak küme
 * zaten `state.shownIds` içinde duruyor.
 */
export function applyRefinement(
  state: ConversationState,
  refinement: Refinement,
  excludeBrand: string | null,
): ConversationState {
  switch (refinement) {
    case "cheaper":
      return {
        ...state,
        preferences: { ...state.preferences, [PRIORITY_KEY]: "budget" },
      };

    case "raise_budget": {
      const preferences = { ...state.preferences };
      delete preferences[BUDGET_QUESTION.id];

      /**
       * Bütçe önceliği de KALDIRILIR.
       *
       * Kullanıcı önce "daha ucuzları göster" deyip sonra "bütçemi artırayım"
       * diyebiliyor. Birinci istek önceliği `budget` yapıyor; ikinci istek onu
       * temizlemezse skorlama fiyat ağırlıklı kalıyor ve bütçesini 5.000 TL'ye
       * çıkaran kullanıcıya yine listenin en ucuz ürünleri gösteriliyordu
       * (gözlemlendi 2026-07-28).
       *
       * İki sinyal çelişiyor; SONRAKİ olan kazanır. "Daha fazla harcayabilirim"
       * diyen birine fiyat-önce sıralama yapmak onu duymamaktır.
       */
      if (preferences[PRIORITY_KEY] === "budget") {
        preferences[PRIORITY_KEY] = "balanced";
      }

      return { ...state, budgetMin: null, budgetMax: null, preferences };
    }

    case "exclude_brand": {
      const brand = excludeBrand?.toLocaleLowerCase("tr-TR").trim();
      if (!brand || state.excludedBrands.includes(brand)) return state;

      return { ...state, excludedBrands: [...state.excludedBrands, brand] };
    }

    // Havuz tükendiğinde çıkış yolu: geçmiş temizlenir, liste baştan kurulur.
    case "show_again":
      return { ...state, shownIds: [] };

    case "show_other":
    case "none":
      return state;
  }
}

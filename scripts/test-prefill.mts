/**
 * ---------------------------------------------------------------------------
 * İlk mesajdan cevap çıkarma testi
 * ---------------------------------------------------------------------------
 * Ağ erişimi yok, 0 kredi. Kullanım: npm run test:prefill
 *
 * İki yönlü sabitleme ve ikincisi daha önemli:
 *
 *   ÇIKARMALI  — "kablosuz oyuncu mouse" diyene o soruları tekrar sormak,
 *                onu duymamak demek.
 *   ÇIKARMAMALI — yanlış çıkarım, kullanıcıya SORMADAN filtre uygulamak.
 *                Sonuç sessizce daralır ve sebebi görünmez. Bir soruyu fazla
 *                sormak, yanlış cevabı varsaymaktan çok daha ucuz.
 * ---------------------------------------------------------------------------
 */

import { inferAnswers, inferredNote } from "../lib/chat/prefill";
import type { CategoryPlan } from "../lib/chat/plan";

let failures = 0;

/** Gerçek mouse planına yakın bir kurgu. */
const plan: CategoryPlan = {
  key: "mouse",
  label: "mouse",
  searchTerm: "mouse",
  keywords: ["mouse"],
  source: "llm",
  questions: [
    {
      id: "usage",
      prompt: "Ne için kullanacaksın?",
      options: [
        { label: "Oyun için", value: "gaming", titleTerms: ["oyuncu", "gaming"] },
        { label: "Ofis / günlük", value: "office", titleTerms: ["ofis"] },
        { label: "Farketmez", value: "any", titleTerms: [] },
      ],
    },
    {
      id: "connection",
      prompt: "Kablosuz mu kablolu mu?",
      options: [
        { label: "Kablosuz", value: "wireless", titleTerms: ["kablosuz"] },
        { label: "Kablolu", value: "wired", titleTerms: ["kablolu"] },
        { label: "Farketmez", value: "any", titleTerms: [] },
      ],
    },
  ],
};

function check(
  label: string,
  message: string,
  expected: Record<string, string>,
): void {
  const actual = Object.fromEntries(
    inferAnswers(plan, message).map((entry) => [entry.questionId, entry.value]),
  );

  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;

  console.log(
    `  ${ok ? "✓" : "✗"} ${label.padEnd(50)}` +
      (ok ? "" : ` beklenen=${JSON.stringify(expected)} gelen=${JSON.stringify(actual)}`),
  );
}

console.log("\n=== Kullanıcı cevabı söylediyse ÇIKARILMALI ===");

check(
  "kablosuz oyuncu mouse istiyorum",
  "Kablosuz oyuncu mouse istiyorum",
  { usage: "gaming", connection: "wireless" },
);
check("yalnızca bağlantı söylenmiş", "kablolu bir mouse lazım", {
  connection: "wired",
});
check("yalnızca kullanım söylenmiş", "ofis için mouse bakıyorum", {
  usage: "office",
});
check("İngilizce terim de yakalanır", "gaming mouse arıyorum", {
  usage: "gaming",
});
check(
  "Türkçe eki yutulur ('oyuncu' -> 'oyuncuya')",
  "oyuncuya uygun kablosuz mouse",
  { usage: "gaming", connection: "wireless" },
);

console.log("\n=== Söylemediyse SORULMALI (çıkarım yok) ===");

check("sadece kategori", "mouse", {});
check("alakasız sıfatlar", "ucuz ve dayanıklı bir mouse", {});
check("bütçe var ama özellik yok", "1500 TL altı mouse", {});

console.log("\n=== OLUMSUZLAMA: tam tersini çıkarma ===");

/*
  En tehlikeli vaka. "kablosuz" kelimesi cümlede geçiyor ama kullanıcı tam
  tersini istiyor. Naif bir eşleştirici burada kullanıcının istemediği filtreyi
  uygular ve bunu ona hiç söylemez.
*/
check("kablosuz olmasın", "kablosuz olmasın, mouse arıyorum", {});
check("oyuncu istemiyorum", "oyuncu mouse istemiyorum", {});
check("kablolu değil", "kablolu değil bir mouse olsun", {});
check("hariç", "kablosuz hariç mouse öner", {});

console.log("\n=== UZAK olumsuzlama çıkarımı iptal ETMEMELİ ===");

/*
  "olmasın" burada FİYATI niteliyor, bağlantı tipini değil. Pencereyi geniş
  tutmak bu cümlede çıkarımı boşuna iptal ederdi.
*/
check(
  "pahalı olmasın (bağlantıyla ilgisiz)",
  "Kablosuz oyuncu mouse istiyorum, çok pahalı olmasın",
  { usage: "gaming", connection: "wireless" },
);

console.log("\n=== İKİ seçenek birden anılmışsa karar VERİLMEZ ===");

check("kararsız kullanıcı", "kablosuz ya da kablolu farketmez mouse", {});
check("hem oyun hem ofis", "hem oyun hem ofis için mouse", {});

console.log("\n=== 'Farketmez' seçeneği çıkarıma konu olmaz ===");

check("farketmez yazmış", "farketmez, bir mouse öner", {});

console.log("\n=== Bildirim metni ===");

const note = inferredNote(
  inferAnswers(plan, "Kablosuz oyuncu mouse istiyorum"),
);
const noteOk =
  note.includes("oyun için") && note.includes("kablosuz") && note.includes("Yanlışsa");
if (!noteOk) failures++;
console.log(`  ${noteOk ? "✓" : "✗"} çıkarımlar kullanıcıya bildiriliyor`);
console.log(`      "${note}"`);

const bosNote = inferredNote([]);
const bosOk = bosNote === "";
if (!bosOk) failures++;
console.log(`  ${bosOk ? "✓" : "✗"} çıkarım yoksa not da yok`);

console.log(
  failures === 0
    ? "\n✓ Tüm çıkarım testleri geçti.\n"
    : `\n✗ ${failures} test başarısız.\n`,
);

process.exit(failures === 0 ? 0 : 1);

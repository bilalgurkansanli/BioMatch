/**
 * ---------------------------------------------------------------------------
 * Uçtan uca sohbet testi
 * ---------------------------------------------------------------------------
 * Çalışan bir geliştirme sunucusuna karşı gerçek sohbet turları yürütür ve
 * canlı scraping'in sonuçlarını yazdırır.
 *
 * Kullanım:
 *   npm run dev              (ayrı bir terminalde)
 *   npm run test:e2e         (varsayılan http://localhost:3000)
 *   BASE=http://localhost:9184 npm run test:e2e
 * ---------------------------------------------------------------------------
 */

const BASE = process.env.BASE ?? "http://localhost:3000";

/**
 * Bir turu gönderir ve AKIŞI okur (NDJSON — bkz. lib/chat/stream.ts).
 *
 * Aşama olaylarının GELİŞ ANI da kaydediliyor. Betiğin işi sonucu yazdırmak
 * ama akışın çalıştığının tek kanıtı bu zamanlar: gövdeyle aynı anda gelen
 * bildirimler, akış diye adlandırılmış ama aslında tamponlanan bir yanıt
 * demektir (araya giren bir vekil bunu sessizce yapabiliyor).
 */
async function post(body) {
  const startedAt = Date.now();

  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });

  // Hızlı retler (429/400) düz JSON döner; akış yalnızca 200 yanıtlarda var.
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();

  let buffer = "";
  let result = null;
  const phases = [];

  const consume = (line) => {
    if (line.trim().length === 0) return;

    const event = JSON.parse(line);

    if (event.type === "progress") {
      phases.push(`${event.phase} (${Date.now() - startedAt} ms)`);
    } else if (event.type === "error") {
      throw new Error(event.error);
    } else if (event.type === "done") {
      result = event.body;
    }
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    // Son parça yarım bir satır olabilir; tamamlanana kadar tamponda kalır.
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) consume(line);
  }

  consume(buffer);

  if (!result) throw new Error("Akış, 'done' olayı gelmeden kapandı.");

  return { ...result, phases };
}

async function conversation(label, turns) {
  const startedAt = Date.now();
  let sessionId = null;
  let last = null;

  for (const turn of turns) {
    last = await post({ sessionId, message: turn });
    sessionId = last.sessionId;
  }

  console.log(`\n=== ${label} === (${Date.now() - startedAt} ms)`);
  console.log("aşama:", last.stage);
  // Son turun akışında bildirilen aşamalar ve geliş anları.
  console.log("akış:", last.phases.join(" → ") || "(bildirim yok)");
  console.log("yanıt:", last.message.content.split("\n")[0]);

  const recommendations = last.message.recommendations ?? [];
  if (recommendations.length === 0) {
    console.log("  (öneri yok)");
  }

  for (const p of recommendations) {
    console.log(
      `  #${p.rank} [${p.marketplace}] ${p.brand ?? "?"} — ${p.name.slice(0, 55)}`,
    );
    console.log(
      `       ${p.price} TL | puan ${p.rating ?? "-"} | ${p.reviewCount} yorum | F/P ${p.fpScore}`,
    );
    console.log(`       ${p.productUrl.slice(0, 72)}`);
  }

  return last;
}

const SCENARIOS = [
  [
    "Oyuncu mouse / kablosuz / 3000 TL",
    ["Oyuncu mouse arıyorum", "Oyun için", "Kablosuz", "Dengeli olsun", "3000 TL altı"],
  ],
  [
    "AYNI SORGU — önbellekten gelmeli (belirgin hızlanma)",
    ["Oyuncu mouse arıyorum", "Oyun için", "Kablosuz", "Dengeli olsun", "3000 TL altı"],
  ],
  [
    "Kulak içi kulaklık / bütçe önceliği",
    ["kablosuz kulaklık", "Müzik / günlük", "Kulak içi", "Bütçe — uygun fiyat", "2000 TL altı"],
  ],
  [
    "Robot süpürge / paspaslı",
    ["robot süpürge", "Halı ağırlıklı", "Evet, paspas da yapsın", "Dengeli olsun", "20000 TL altı"],
  ],
  [
    "Ofis laptop / performans önceliği",
    ["laptop lazım", "Ofis / okul", "Çok önemli, hafif olsun", "Performans — en iyisi", "40 bin"],
  ],
];

for (const [label, turns] of SCENARIOS) {
  try {
    await conversation(label, turns);
  } catch (cause) {
    console.error(`\n=== ${label} === BAŞARISIZ\n `, cause.message);
  }
}

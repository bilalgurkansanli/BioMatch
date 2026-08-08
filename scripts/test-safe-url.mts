/**
 * ---------------------------------------------------------------------------
 * Ürün adresi doğrulaması
 * ---------------------------------------------------------------------------
 * Ağ erişimi yok, 0 kredi. Kullanım: npm run test:safe-url
 *
 * NEDEN VAR: `productUrl` kullanıcıya TIKLATILAN bir bağlantıya dönüşüyor ve
 * değeri bizim üretmediğimiz bir HTML'den geliyor. React `href`'i temizlemez —
 * `javascript:` ile başlayan bir adres olduğu gibi çizilir ve tıklandığında
 * sayfanın kendi kaynağında çalışır.
 *
 * Bu dosyanın sabitlediği şey tek bir fonksiyonun cevabı; ama o fonksiyon
 * kaldırılırsa ya da kapsamı daralırsa hiçbir derleme hatası oluşmaz ve açık
 * sessizce geri gelir.
 * ---------------------------------------------------------------------------
 */

const { safeProductUrl } = await import("../lib/products/scrapers/safe-url");

let hata = 0;

function kontrol(etiket: string, sonuc: unknown, beklenen: "gecer" | "duser"): void {
  const gecti = beklenen === "gecer" ? sonuc !== null : sonuc === null;
  if (!gecti) hata++;
  console.log(
    `${gecti ? "  GECTI " : "X KALDI"}  ${etiket} — ${sonuc === null ? "düşürüldü" : String(sonuc).slice(0, 60)}`,
  );
}

console.log("\n=== Düşürülmesi gerekenler ===");

kontrol(
  "javascript: şeması",
  safeProductUrl("javascript:alert(document.cookie)", "MEDIAMARKT"),
  "duser",
);
kontrol("data: şeması", safeProductUrl("data:text/html,<script>1</script>", "AKAKCE"), "duser");
kontrol("vbscript: şeması", safeProductUrl("vbscript:msgbox(1)", "HEPSIBURADA"), "duser");
kontrol("file: şeması", safeProductUrl("file:///etc/passwd", "AKAKCE"), "duser");
kontrol(
  "başka alan adı (https ama yabancı)",
  safeProductUrl("https://kotu-site.example/urun", "AKAKCE"),
  "duser",
);
kontrol(
  "alan adı sonu benzeyen (evilakakce.com)",
  safeProductUrl("https://evilakakce.com/urun", "AKAKCE"),
  "duser",
);
kontrol(
  "kullanıcı adıyla kimlik avı (akakce.com@kotu)",
  safeProductUrl("https://akakce.com@kotu.example/urun", "AKAKCE"),
  "duser",
);
kontrol(
  "yanlış pazaryerinin host'u",
  safeProductUrl("https://www.akakce.com/urun", "AMAZON_TR"),
  "duser",
);
kontrol("göreli adres", safeProductUrl("/urun/123", "AKAKCE"), "duser");
kontrol("boş", safeProductUrl("", "AKAKCE"), "duser");
kontrol("null", safeProductUrl(null, "AKAKCE"), "duser");

console.log("\n=== Geçmesi gerekenler ===");

kontrol(
  "Akakçe ürün sayfası",
  safeProductUrl("https://www.akakce.com/kulaklik/en-ucuz-x.html", "AKAKCE"),
  "gecer",
);
kontrol(
  "Akakçe alt alan adsız",
  safeProductUrl("https://akakce.com/kulaklik.html", "AKAKCE"),
  "gecer",
);
kontrol(
  "Hepsiburada",
  safeProductUrl("https://www.hepsiburada.com/urun-p-HBC123", "HEPSIBURADA"),
  "gecer",
);
kontrol(
  "MediaMarkt",
  safeProductUrl("https://www.mediamarkt.com.tr/tr/product/x.html", "MEDIAMARKT"),
  "gecer",
);
kontrol("Amazon TR", safeProductUrl("https://www.amazon.com.tr/dp/B0ABC", "AMAZON_TR"), "gecer");
kontrol(
  "sorgu dizesi ve çapa korunuyor",
  safeProductUrl("https://www.akakce.com/x.html?a=1#b", "AKAKCE"),
  "gecer",
);

console.log(hata === 0 ? "\nTUMU GECTI" : `\n${hata} KONTROL KALDI`);
process.exit(hata === 0 ? 0 : 1);

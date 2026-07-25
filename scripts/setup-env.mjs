/**
 * ---------------------------------------------------------------------------
 * .env.local kurulum sihirbazı
 * ---------------------------------------------------------------------------
 * Sırları sorar ve dosyayı doğru biçimde yazar. Şifredeki özel karakterleri
 * URL-encode eder — elle yazarken en sık yapılan hata bu.
 *
 * Kullanım:  npm run setup:env
 *
 * Girdiğin değerler yalnızca bu makinede kalır: .env.local dosyası
 * .gitignore içindedir ve betik hiçbir yere ağ isteği yapmaz.
 * ---------------------------------------------------------------------------
 */

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const ENV_PATH = path.join(process.cwd(), ".env.local");

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

/**
 * Soru sorar. `secret: true` ise yazılan karakterler ekrana basılmaz.
 *
 * Maskeleme readline'ın çıktı kancası değiştirilerek yapılıyor; ANSI kaçış
 * dizileri kullanılmıyor çünkü onlar Windows terminallerinde ve dosya
 * kodlamalarında güvenilir taşınmıyor.
 */
function ask(question, { secret = false } = {}) {
  return new Promise((resolve) => {
    const originalWrite = rl._writeToOutput;

    if (secret) {
      rl._writeToOutput = function maskedWrite(chunk) {
        // Sorunun kendisi görünsün, kullanıcının yazdıkları görünmesin.
        if (chunk.includes(question)) rl.output.write(chunk);
      };
    }

    // Ctrl+D veya boru ile gelen girdinin bitmesi durumunda soru asla
    // cevaplanmaz ve süreç askıda kalırdı; kapanışta boş cevapla çözülür.
    const onClose = () => {
      rl._writeToOutput = originalWrite;
      resolve("");
    };
    rl.once("close", onClose);

    rl.question(question, (answer) => {
      rl.off("close", onClose);
      rl._writeToOutput = originalWrite;
      if (secret) rl.output.write("\n");
      resolve(answer.trim());
    });
  });
}

console.log(`
BioMatch ortam kurulumu
-----------------------
Boş bırakılan alanlar yazılmaz (o özellik devre dışı kalır, uygulama yine çalışır).
`);

// --- Supabase ---------------------------------------------------------------
console.log("[1/2] Supabase veritabanı");
console.log("      Dashboard > Connect > ORMs > Prisma sekmesindeki bilgiler.\n");

// Örnek referans bilerek uydurma: gerçek proje kimliğini depoya yazmayalım.
const projectRef = await ask("  Proje referansi (orn. abcdefghijklmnopqrst): ");
let dbBlock = "";

if (projectRef) {
  const region =
    (await ask("  Bolge [aws-0-eu-central-1]: ")) || "aws-0-eu-central-1";
  const password = await ask("  Veritabani sifresi: ", { secret: true });

  if (!password) {
    console.log("  ! Sifre bos, veritabani satirlari atlaniyor.\n");
  } else {
    // Şifredeki @ : / ? # & gibi karakterler encode edilmezse URL bozulur.
    const safe = encodeURIComponent(password);
    if (safe !== password) {
      console.log("  i Sifrede ozel karakter var, URL-encode edildi.");
    }

    const host = `${region}.pooler.supabase.com`;
    const user = `postgres.${projectRef}`;

    dbBlock = [
      `DATABASE_URL="postgresql://${user}:${safe}@${host}:6543/postgres?pgbouncer=true&connection_limit=1"`,
      `DIRECT_URL="postgresql://${user}:${safe}@${host}:5432/postgres"`,
    ].join("\n");

    console.log("  + Baglanti dizeleri hazirlandi.\n");
  }
}

// --- Anthropic --------------------------------------------------------------
console.log("[2/2] Anthropic API anahtari (dogal dil anlama)");
console.log("      console.anthropic.com > Settings > API Keys\n");

const apiKey = await ask("  Anahtar (sk-ant-...): ", { secret: true });
let keyBlock = "";

if (apiKey) {
  if (!apiKey.startsWith("sk-ant-")) {
    console.log("  ! Uyari: anahtar 'sk-ant-' ile baslamiyor, yine de yaziliyor.");
  }
  keyBlock = `ANTHROPIC_API_KEY="${apiKey}"`;
  console.log("  + Anahtar alindi.\n");
}

rl.close();

// --- Yaz --------------------------------------------------------------------
if (!dbBlock && !keyBlock) {
  console.log("Hicbir deger girilmedi; dosya degistirilmedi.");
  process.exit(0);
}

if (fs.existsSync(ENV_PATH)) {
  const backup = `${ENV_PATH}.bak`;
  fs.copyFileSync(ENV_PATH, backup);
  console.log(`Mevcut dosya yedeklendi: ${path.basename(backup)}`);
}

const contents = [
  "# BioMatch - yerel ortam degiskenleri",
  "# scripts/setup-env.mjs tarafindan uretildi. .gitignore icindedir.",
  "",
  dbBlock || "# DATABASE_URL / DIRECT_URL girilmedi -> oturumlar bellekte tutulur",
  "",
  keyBlock || "# ANTHROPIC_API_KEY girilmedi -> kural tabanli anlama kullanilir",
  "",
  '# Canli pazaryeri verisi. "false" yaparsan mock kataloga duser.',
  'ENABLE_SCRAPING="true"',
  "",
].join("\n");

fs.writeFileSync(ENV_PATH, contents, { encoding: "utf8" });

console.log(`
Yazildi: .env.local

Sirada:
  npm run db:push     (veritabani semasi)
  npm run dev         (gelistirme sunucusu)
`);

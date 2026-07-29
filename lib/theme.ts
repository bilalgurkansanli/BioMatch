/**
 * ---------------------------------------------------------------------------
 * Tema tercihi
 * ---------------------------------------------------------------------------
 * Tek gerçek kaynak `<html data-theme>` özniteliğidir; CSS yalnızca ona bakar
 * (bkz. app/globals.css). `localStorage` o özniteliğin sonraki ziyaretlerde de
 * doğru kurulabilmesi için tutulan kayıttır.
 *
 * Bu dosya BİLEREK saf ve istemci/sunucu ayrımı taşımıyor: kök düzen (sunucu)
 * açılış script'ini, tema düğmesi (istemci) ise aynı anahtarı ve aynı yardımcı
 * fonksiyonu buradan okuyor. İkisi ayrı yerlerde yazılsaydı anahtarın birinde
 * değişmesi, temanın sessizce unutulması demek olurdu.
 * ---------------------------------------------------------------------------
 */

export type Theme = "dark" | "light";

/** Hiç seçim yapılmamışsa geçerli olan tema. */
export const DEFAULT_THEME: Theme = "dark";

export const THEME_STORAGE_KEY = "biomatch.theme";

/**
 * Mobil tarayıcıların adres çubuğu rengi.
 *
 * Değerler `globals.css` içindeki `--background` ile AYNI olmak zorunda: adres
 * çubuğu ile sayfanın zemini ayrıştığında telefonda sayfanın üstünde ince bir
 * renk şeridi kalıyor.
 */
export const THEME_COLORS: Record<Theme, string> = {
  dark: "#07100e",
  light: "#fbf8f3",
};

/**
 * Temayı belgeye uygular.
 *
 * `meta[name="theme-color"]` de güncellenir: o etiket kök düzende sabit bir
 * değerle basılıyor ve dokunulmazsa açık temaya geçen kullanıcı, koyu bir adres
 * çubuğuyla açık bir sayfaya bakardı.
 */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;

  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute("content", THEME_COLORS[theme]);
}

/**
 * İlk boyamadan ÖNCE çalışan açılış script'i.
 *
 * Neden gerekli: `data-theme` React tarafından yazılsaydı sayfa önce varsayılan
 * temayla boyanır, hidrasyondan sonra diğerine atlardı — açık tema seçmiş bir
 * kullanıcı her yenilemede koyu bir ekran çakması görürdü.
 *
 * Neden `try/catch`: gizli sekmede ve depolama kapalıyken `localStorage`
 * erişimi hata fırlatır. Tema bir tercihtir; okunamaması sayfanın açılmasını
 * engellememeli, varsayılana düşmesi yeterli.
 *
 * Metin ELLE sıkıştırılmış hâlde: bu script `<head>` içine satır içi giriyor ve
 * her karakteri ilk baytlara ekleniyor.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k=${JSON.stringify(
  THEME_STORAGE_KEY,
)};var t=localStorage.getItem(k);if(t!=="light"&&t!=="dark")t=${JSON.stringify(
  DEFAULT_THEME,
)};document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",t==="light"?${JSON.stringify(
  THEME_COLORS.light,
)}:${JSON.stringify(
  THEME_COLORS.dark,
)});}catch(e){document.documentElement.dataset.theme=${JSON.stringify(
  DEFAULT_THEME,
)};}})();`;

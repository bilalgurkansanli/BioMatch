import { after } from "next/server";

/**
 * ---------------------------------------------------------------------------
 * Yanıttan sonra çalışacak yan iş
 * ---------------------------------------------------------------------------
 * `after()` doğrudan çağrılamıyor çünkü İSTEK KAPSAMI DIŞINDA hata fırlatıyor:
 * test betikleri ve cron gibi bağlamlarda tüm akışı kırıyor (gözlemlendi
 * 2026-07-29 — kategori profili yazımı bu yüzden hiç tamamlanmadı).
 *
 * Neden düz `void promise` yetmiyor: sunucusuz ortamda yanıt gönderildikten
 * sonra işlev DONABİLİR ve beklenmeyen bir söz sessizce yarıda kalır. Yazma
 * kaybolduğunda önbellek hiç dolmaz; her istek yeniden Firecrawl'a gider ve
 * bunu ancak kredi tükendiğinde fark ederiz.
 *
 * Bu yüzden iki yol: istek içindeysek platforma "beni bekle" deriz, değilsek
 * işi hemen ve beklenerek yaparız.
 * ---------------------------------------------------------------------------
 */
export function afterResponse(task: () => Promise<void>): void {
  /**
   * İş HEMEN başlatılır, `after`'a devredilmez.
   *
   * Sebep ölçülmüş bir arıza: `after(task)` istek kapsamı dışında her zaman
   * hata fırlatmıyor — bazı bağlamlarda sessizce kabul edip görevi HİÇ
   * çalıştırmıyor. O hâlde filtre sözlüğü yenilemesi hiç koşmuyordu ve tek
   * belirtisi "filtre bir türlü devreye girmiyor" idi; ne hata ne log
   * (gözlemlendi 2026-07-29).
   *
   * Şimdi yürütme garantili; `after` yalnızca platformdan "işlev bitene kadar
   * donma" ricası olarak kullanılıyor.
   */
  const running = task();

  try {
    after(() => running);
  } catch {
    // İstek kapsamı yok (betik, test, cron): iş zaten çalışıyor.
    void running;
  }
}

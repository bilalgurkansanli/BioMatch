/**
 * ---------------------------------------------------------------------------
 * Çıkış işareti — sunucu ile tarayıcı arasındaki tek kelimelik sözleşme
 * ---------------------------------------------------------------------------
 * Çıkışı SUNUCU yapıyor (`POST /auth/signout`), ama "misafir olarak devam et"
 * tercihi TARAYICIDA duruyor ve yalnızca tarayıcı silebilir. Sunucu, çıkışın
 * gerçekleştiğini bu parametreyle bildiriyor; arayüz görünce tercihi siliyor ve
 * açılış ekranı geri geliyor.
 *
 * Neden ayrı dosya: rota bir Server Component/Route Handler, arayüz ise Client
 * Component. Sabiti rotadan import etmek, sunucu modülünü (ve dolaylı olarak
 * Supabase sunucu istemcisini) tarayıcı paketine sürüklerdi — bu projede bir
 * kez yaşanmış bir hata (bkz. lib/chat/retention.ts ile purge.ts ayrımı).
 *
 * Bu dosyanın hiçbir bağımlılığı yok ve olmamalı.
 * ---------------------------------------------------------------------------
 */

export const SIGNED_OUT_PARAM = "cikis";

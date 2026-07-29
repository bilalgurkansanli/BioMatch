/**
 * ---------------------------------------------------------------------------
 * BioMatch gömme betiği
 * ---------------------------------------------------------------------------
 * Kullanım — hedef sitenin herhangi bir yerine:
 *
 *   <script src="https://SUNUCUNUZ/embed.js" defer></script>
 *
 * Seçenekler (data-* nitelikleriyle):
 *
 *   data-label="Ürün asistanı"   düğme metni
 *   data-position="left"          köşe: right (varsayılan) | left
 *   data-open="true"              sayfa açılır açılmaz panel açık gelsin
 *
 * Sohbet bir iframe içinde, BioMatch'in kendi origin'inde çalışır. Hedef site
 * iframe'in içeriğini okuyamaz; BioMatch de hedef sitenin sayfasını okuyamaz.
 * Aradaki tek bağ, panelin açılıp kapanması.
 *
 * `sandbox` niteliği BİLEREK kullanılmıyor: `allow-same-origin` olmadan
 * iframe'in `localStorage`'ı kapanır ve çerez tercihi ile misafir seçimi
 * hatırlanamaz — kullanıcı her açılışta aynı soruları görürdü. İçerik zaten
 * bizim origin'imizden geliyor.
 * ---------------------------------------------------------------------------
 */
(function () {
  "use strict";

  var script = document.currentScript;
  if (!script) return;

  var origin = new URL(script.src, window.location.href).origin;
  var label = script.getAttribute("data-label") || "Ürün asistanı";
  var side = script.getAttribute("data-position") === "left" ? "left" : "right";
  var startOpen = script.getAttribute("data-open") === "true";

  var PANEL_WIDTH = 400;
  var PANEL_HEIGHT = 620;
  /** Bu genişliğin altında panel tüm ekranı kaplar. */
  var MOBILE_BREAKPOINT = 480;

  // --- Kapsayıcı ------------------------------------------------------------
  // Tek bir kök element: hedef sitenin CSS'inden etkilenmemek için tüm
  // stiller satır içi ve `all: initial` ile sıfırlanmış bir zeminde veriliyor.
  var root = document.createElement("div");
  root.setAttribute("data-biomatch", "");
  root.style.cssText = "all: initial;";
  document.body.appendChild(root);

  var isOpen = false;

  // --- Panel ----------------------------------------------------------------
  var panel = document.createElement("div");
  panel.style.cssText = [
    "position: fixed",
    "bottom: 88px",
    side + ": 20px",
    "width: " + PANEL_WIDTH + "px",
    "height: " + PANEL_HEIGHT + "px",
    "max-width: calc(100vw - 40px)",
    "max-height: calc(100vh - 108px)",
    "border-radius: 16px",
    "overflow: hidden",
    "box-shadow: 0 12px 40px rgba(0,0,0,0.18)",
    "z-index: 2147483646",
    "display: none",
    "background: #fff",
  ].join(";");

  var frame = document.createElement("iframe");
  frame.src = origin + "/embed";
  frame.title = "BioMatch alışveriş asistanı";
  frame.setAttribute("loading", "lazy");
  frame.style.cssText = "width:100%;height:100%;border:0;display:block;";
  panel.appendChild(frame);

  // --- Düğme ----------------------------------------------------------------
  var button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.setAttribute("aria-expanded", "false");
  button.style.cssText = [
    "position: fixed",
    "bottom: 20px",
    side + ": 20px",
    "padding: 12px 18px",
    "border: 0",
    "border-radius: 999px",
    "background: #111827",
    "color: #fff",
    "font: 600 14px/1 system-ui, -apple-system, Segoe UI, sans-serif",
    "cursor: pointer",
    "box-shadow: 0 6px 20px rgba(0,0,0,0.22)",
    "z-index: 2147483647",
  ].join(";");

  /** Dar ekranda panel tüm alanı kaplasın. */
  function layout() {
    if (window.innerWidth <= MOBILE_BREAKPOINT) {
      panel.style.inset = "0";
      panel.style.width = "100vw";
      panel.style.height = "100vh";
      panel.style.maxWidth = "none";
      panel.style.maxHeight = "none";
      panel.style.borderRadius = "0";
    } else {
      panel.style.inset = "";
      panel.style.bottom = "88px";
      panel.style[side] = "20px";
      panel.style.width = PANEL_WIDTH + "px";
      panel.style.height = PANEL_HEIGHT + "px";
      panel.style.maxWidth = "calc(100vw - 40px)";
      panel.style.maxHeight = "calc(100vh - 108px)";
      panel.style.borderRadius = "16px";
    }
  }

  function setOpen(next) {
    isOpen = next;
    panel.style.display = next ? "block" : "none";
    button.textContent = next ? "Kapat" : label;
    button.setAttribute("aria-expanded", next ? "true" : "false");
    if (next) layout();
  }

  button.addEventListener("click", function () {
    setOpen(!isOpen);
  });

  // Escape paneli kapatsın — odak iframe içindeyken bu olay hedef sayfaya
  // ulaşmaz, o yüzden yalnızca dışarıdayken çalışır. Yine de ucuz bir kolaylık.
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && isOpen) setOpen(false);
  });

  window.addEventListener("resize", function () {
    if (isOpen) layout();
  });

  root.appendChild(panel);
  root.appendChild(button);

  if (startOpen) setOpen(true);
})();

"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import { ArrowUp } from "lucide-react";

import { cn } from "@/lib/utils";

interface ChatInputProps {
  /** Asistan yanıt üretirken true; gönderim kilitlenir. */
  isPending: boolean;
  /**
   * Tek mesajın azami karakter sayısı — kullanıcının katmanına bağlı
   * (bkz. lib/chat/tier.ts).
   */
  maxLength: number;
  /** Hak dolduğunda true; alan tamamen kapanır. */
  disabled?: boolean;
  onSend: (message: string) => void;
}

/** Textarea'nın büyüyebileceği azami yükseklik (piksel). */
const MAX_HEIGHT_PX = 160;

/**
 * Kapalı ve açık hâldeki EN AZ metin alanı yüksekliği.
 *
 * Kutu bu iki değer arasında büyüyüp küçülüyor. Yükseklik FORMA yazılmıyor,
 * yalnızca metin alanına: form esnek bir sütun, boyu içeriğinden geliyor.
 *
 * Önceki denemede yükseklik forma inline yazılmıştı ve tarayıcı uygulamıyordu
 * (stil DOM'da `204px`, hesaplanan `48px`). Doğal akışa bırakmak o riski
 * tamamen kaldırıyor: animasyonu tek bir eleman sürüyor, üstündekiler
 * kendiliğinden yer açıyor — kutu da yukarı doğru büyüyor.
 */
const COLLAPSED_TEXTAREA_PX = 24;
const EXPANDED_TEXTAREA_PX = 72;

/**
 * Yay hissi veren geçiş. Sonundaki hafif taşma kutuya "yerine oturdu" hissi
 * veriyor; düz `ease-out` ile aynı süre mekanik duruyordu.
 */
const SPRING = "cubic-bezier(0.175, 0.885, 0.32, 1.275)";

/**
 * Sayaç, sınıra bu kadar kalınca görünür.
 *
 * Sürekli göstermek gereksiz bir gürültü: kimse 200 karakterin 40'ıncısında
 * kaç hakkı kaldığını merak etmiyor. Sonuna yaklaşınca ise sınıra tosladığında
 * "tuşum mu bozuldu" dedirtmemek için görünmesi şart.
 */
const COUNTER_VISIBLE_WITHIN = 40;

/**
 * Sohbet giriş alanı.
 *
 * Metin durumunu bilerek kendi içinde tutar: her tuş vuruşunda üst bileşeni
 * yeniden çizmek, mesaj listesi uzadıkça pahalıya mal olurdu. Dışarıya sadece
 * tamamlanmış mesaj `onSend` ile bildirilir.
 *
 * Klavye: Enter gönderir, Shift+Enter alt satıra geçer.
 */
export function ChatInput({
  isPending,
  maxLength,
  disabled = false,
  onSend,
}: ChatInputProps) {
  const [value, setValue] = useState("");
  const [isFocused, setFocused] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const hasValue = value.trim().length > 0;

  /**
   * Kutu açık mı? TÜRETİLMİŞ değer, ayrı bir state değil.
   *
   * Efektle senkronlayan bir kurgu hem fazladan render turu hem de bir kare
   * gecikme üretiyordu: metin görünüyor ama kutu hâlâ kapalı.
   */
  const isOpen = (isFocused || hasValue) && !disabled;

  /**
   * Textarea'yı içeriğe göre büyüt/küçült.
   * `useLayoutEffect` kullanılır: yükseklik boyama öncesi ayarlanmazsa
   * kullanıcı bir kare boyunca zıplama görür.
   */
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    /**
     * Ölçüm sırasında geçiş KAPATILIR.
     *
     * `height = "auto"` yapmadan `scrollHeight` küçülmeyi raporlamıyor; ama
     * geçiş açıkken bu sıfırlama animasyonu her tuş vuruşunda baştan
     * başlatıyor ve metin alanı titriyordu.
     */
    const previous = textarea.style.height;

    textarea.style.transition = "none";
    textarea.style.height = "auto";
    const natural = textarea.scrollHeight;

    /**
     * Ölçümden sonra ESKİ piksel değeri geri konur.
     *
     * `auto` bırakılsaydı geçişin başlangıç noktası `auto` olurdu ve `auto`
     * animasyona konu olmayan bir değer — tarayıcı doğrudan sona atlar,
     * animasyon hiç görünmezdi.
     */
    textarea.style.height = previous;
    void textarea.offsetHeight;

    const floor = isOpen ? EXPANDED_TEXTAREA_PX : COLLAPSED_TEXTAREA_PX;
    const next = Math.min(Math.max(natural, floor), MAX_HEIGHT_PX);

    textarea.style.transition = `height 0.35s ${SPRING}`;
    textarea.style.height = `${next}px`;
  }, [value, isOpen]);

  const canSend = hasValue && !isPending && !disabled;
  const remaining = maxLength - value.length;
  const showCounter = remaining <= COUNTER_VISIBLE_WITHIN;

  function submit() {
    if (!canSend) return;

    onSend(value.trim());
    setValue("");
    // Gönderdikten sonra odağı koru; kullanıcı ardışık yazabilsin.
    textareaRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Shift+Enter alt satır; IME ile yazarken (Türkçe/Japonca girdi) araya girme.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
      return;
    }

    // Boş kutuda Esc, kutuyu kapatır.
    if (event.key === "Escape" && !hasValue) {
      textareaRef.current?.blur();
    }
  }

  /**
   * Odak kutunun DIŞINA çıktıysa kapat.
   *
   * `relatedTarget`e BAKILMAZ ve bu düzeltmenin can alıcı noktası: o alan
   * programatik odak değişimlerinde ve bazı tarayıcılarda `null` geliyor.
   * `contains(null)` false döndüğü için kutu, daha açılır açılmaz kendini
   * kapatıyordu — durum doğru hesaplanıyor ama bir sonraki karede geri
   * alınıyordu (gözlemlendi 2026-07-29).
   *
   * Bunun yerine bir kare bekleyip GERÇEKTEN nereye odaklanıldığına bakılıyor.
   */
  function handleBlur() {
    requestAnimationFrame(() => {
      const form = formRef.current;
      if (!form) return;
      if (form.contains(document.activeElement)) return;
      setFocused(false);
    });
  }

  return (
    <form
      ref={formRef}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      /**
       * Köşe yarıçapı da geçişe dahil: hap (tam yuvarlak) ile kart arasında ani
       * sıçrama olsaydı yükseklik animasyonu havada kalırdı.
       */
      style={{
        borderRadius: isOpen ? 24 : 26,
        transition: `border-radius 0.35s ${SPRING}`,
      }}
      className={cn(
        "flex items-end gap-2 border border-border p-2 shadow-sm",
        disabled
          ? "bg-surface-muted opacity-60"
          : "bg-surface focus-within:border-brand",
      )}
    >
      <label htmlFor="chat-input" className="sr-only">
        Mesajınız
      </label>

      <div className="flex min-w-0 flex-1 flex-col">
        <textarea
          id="chat-input"
          ref={textareaRef}
          rows={1}
          value={value}
          disabled={disabled}
          /**
           * Tarayıcı sınırı: yapıştırmayı da keser. Yine de tek savunma
           * DEĞİL — sunucu aynı sınırı bağımsız uyguluyor
           * (bkz. app/api/chat/route.ts, `requestSchema`).
           */
          maxLength={maxLength}
          /** Yazılan metin oturum kayıtlarına girmez (bkz. Analytics.tsx). */
          data-clarity-mask="true"
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={handleKeyDown}
          /**
           * Odak olayları FORMDA değil, doğrudan burada dinleniyor.
           *
           * Formdaki `onFocus` denendi ve tetiklenmedi: odak metin alanına
           * geçtiği hâlde durum güncellenmiyordu (ölçüldü — `activeElement`
           * doğru, `isOpen` yanlış). Kaynağında dinlemek bu belirsizliği
           * tamamen kaldırıyor.
           */
          onFocus={() => setFocused(true)}
          onBlur={handleBlur}
          placeholder={
            disabled
              ? "Hakkın doldu"
              : "Ne almak istiyorsun? Örn: 1500 TL altı oyuncu mouse"
          }
          className={cn(
            /**
             * `flex-1` YOK ve bu kritik: esnek öğe olduğunda `flex-basis: 0%`
             * devreye giriyor ve inline `height` stili yok sayılıyor. Yükseklik
             * doğru hesaplanıp yazılıyor ama tarayıcı uygulamıyordu — animasyon
             * bu yüzden hiç görünmedi (ölçüldü 2026-07-29: stil 72px, render
             * 35px).
             */
            "scrollbar-thin w-full max-h-40 resize-none bg-transparent px-2 py-1.5",
            /**
             * MOBİLDE 16px, MASAÜSTÜNDE 14px — bu bir tasarım tercihi değil,
             * iOS Safari'nin bir davranışını kapatıyor.
             *
             * iOS, yazı boyutu 16 pikselin ALTINDA olan bir alana odaklanıldığında
             * sayfayı otomatik olarak yakınlaştırıyor. Sonuç, sohbetin en sık
             * yapılan hareketinde çirkin bir sıçrama: kullanıcı yazmak için
             * dokunuyor, sayfa büyüyor, başlık ve ürün kartları ekrandan taşıyor
             * ve geri uzaklaştırmak elle yapılması gereken bir iş oluyor.
             *
             * Yakınlaştırmayı `maximum-scale=1` ile kapatmak da mümkündü ve
             * BİLEREK YAPILMADI: o ayar, sayfayı büyütmek İSTEYEN kullanıcıyı da
             * engelliyor — az gören biri için erişilebilirliği doğrudan kırar.
             * Yazı boyutunu eşiğin üstüne çıkarmak aynı sorunu kimseden bir şey
             * götürmeden çözüyor.
             *
             * 14px masaüstünde korunuyor: orada böyle bir davranış yok ve
             * arayüzün geri kalanıyla aynı ölçekte durması gerekiyor.
             */
            "text-base sm:text-sm",
            "leading-relaxed placeholder:text-muted focus:outline-none",
            "disabled:cursor-not-allowed",
          )}
        />

        {showCounter && !disabled ? (
          <span
            /**
             * `aria-live` YOK: her tuş vuruşunda ekran okuyucuyu kesmek,
             * yazmayı imkânsız hâle getirirdi. Sınıra dayanıldığında
             * kullanıcı zaten yazamadığını hissediyor.
             */
            className={cn(
              "px-2 pb-0.5 text-right text-[11px] tabular-nums",
              remaining <= 0 ? "text-red-500" : "text-muted",
            )}
          >
            {value.length} / {maxLength}
          </span>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={!canSend}
        aria-label="Gönder"
        className={cn(
          // Mobilde 40px dokunma hedefi; masaüstünde eski ölçü (36px).
          "flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors sm:size-9",
          "bg-brand text-brand-foreground hover:bg-brand-hover",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
          "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-muted",
        )}
      >
        <ArrowUp className="size-4" aria-hidden />
      </button>
    </form>
  );
}

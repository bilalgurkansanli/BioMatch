import * as React from "react";

import { ArrowRight } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * ---------------------------------------------------------------------------
 * InteractiveHoverButton — üzerine gelince dolan hap düğme
 * ---------------------------------------------------------------------------
 * Dışarıdan alınan bir bileşen. Hareket tasarımı (üç katman, 300ms, noktanın
 * büyüyerek zemini doldurması) korundu; DÖRT yerde değişti:
 *
 *   1. `<a>` DESTEĞİ — orijinali yalnızca `<button>` çiziyordu. Bu projedeki ilk
 *      kullanım yeri ürün kartındaki "İncele" ve o bir BAĞLANTI: yeni sekmede
 *      açılıyor. Düğmeye çevirmek orta tıkı, Ctrl+tıkı, "bağlantıyı yeni sekmede
 *      aç"ı ve "bağlantı adresini kopyala"yı sessizce kaldırırdı — hiçbiri
 *      JavaScript ile geri getirilemez. `href` verilirse `<a>`, verilmezse
 *      `<button>` çiziliyor; tip sistemi de bunu ayırt ediyor.
 *
 *   2. RENKLER — shadcn jetonlarıyla geliyordu (`bg-background`, `bg-primary`,
 *      `text-primary-foreground`). Bu projede `primary` diye bir jeton YOK;
 *      karşılığı `brand` (bkz. app/globals.css). Duran hâl `bg-surface`,
 *      dolan hâl `bg-brand` + `text-brand-foreground`. İkisi de her iki temada
 *      kendi zemininde okunuyor — marka rengi açık ve koyu temada farklı
 *      olduğu için bu kendiliğinden geliyor.
 *
 *   3. METİN İKİ KEZ OKUNUYORDU — tasarım gereği aynı metin iki katmanda da
 *      yazılı (biri kayıp giden, biri gelen). Ekran okuyucu ikisini de okuyup
 *      "İncele İncele" diyordu. Gelen katman `aria-hidden`: görsel bir kopya,
 *      yeni bir bilgi değil.
 *
 *   4. HAREKET AZALTMA — proje bu tercihe her yerde saygı duyuyor
 *      (bkz. app/globals.css). `motion-reduce:transition-none` ile geçişler
 *      kapanıyor; katmanlar yerinde belirip kayboluyor, düğme çalışmaya devam
 *      ediyor.
 *
 * Ayrıca ikon PROP'a alındı. Varsayılan `ArrowRight` ("git"), ama yeni sekmede
 * açılan bir bağlantıda `ExternalLink` daha doğru sözü söylüyor.
 * ---------------------------------------------------------------------------
 */

interface InteractiveHoverButtonOwnProps {
  /** Düğmenin üstünde yazan metin. İki katmanda da aynısı görünür. */
  text: string;
  /**
   * Metnin yanında beliren ikon. Varsayılan `ArrowRight`.
   *
   * `size-4` gibi bir sınıf ALMAZ; boyut burada sabitleniyor. lucide'ın
   * varsayılanı 24px ve küçük bir düğmede kutuyu taşırıyordu.
   */
  icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  /**
   * Yalnızca ekran okuyucunun duyduğu ek açıklama.
   *
   * Görsel metin kısa olmak zorunda ("İncele"), ama bir listede art arda duran
   * on tane "İncele" bağlantısı ekran okuyucu kullanıcısı için ayırt edilemez.
   * Buraya hangi ürün ve nereye gittiği yazılır.
   */
  srLabel?: string;
}

type ButtonElementProps = InteractiveHoverButtonOwnProps &
  Omit<React.ComponentPropsWithRef<"button">, "children"> & { href?: never };

type AnchorElementProps = InteractiveHoverButtonOwnProps &
  Omit<React.ComponentPropsWithRef<"a">, "children"> & { href: string };

export type InteractiveHoverButtonProps =
  | ButtonElementProps
  | AnchorElementProps;

/** İki elemanın da paylaştığı taban sınıflar. */
const BASE_CLASSNAME = cn(
  "group relative inline-block cursor-pointer overflow-hidden rounded-full",
  /*
    Duran zemin `bg-surface` DEĞİL `bg-surface-muted`: ilk kullanım yeri olan
    ürün kartının kendisi `bg-surface` ve düğme onunla aynı renk olunca sadece
    kenarlıkla ayrışıyordu — tıklanabilir olduğu okunmuyordu.
  */
  "border border-border bg-surface-muted",
  "px-4 py-2 text-center text-sm font-semibold text-foreground",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
);

export function InteractiveHoverButton(props: InteractiveHoverButtonProps) {
  const {
    text,
    icon: Icon = ArrowRight,
    srLabel,
    className,
    ...rest
  } = props as InteractiveHoverButtonOwnProps & {
    className?: string;
    href?: string;
  };

  const content = (
    <>
      {/*
        Duran katman. `z-[1]`: aşağıdaki nokta DOM'da sonra geldiği için
        varsayılan boyama sırasında metnin ÜSTÜNE düşüyordu ve dar bir düğmede
        8 piksellik marka noktası harflerin üstünde bir leke gibi duruyordu.
      */}
      <span
        className={cn(
          "relative z-[1] inline-block translate-x-1 transition-all duration-300",
          "group-hover:translate-x-12 group-hover:opacity-0",
          "motion-reduce:transition-none",
        )}
      >
        {text}
      </span>

      {/*
        Gelen katman. `inset-0` kullanılıyor (orijinaldeki `top-0 h-full w-full`
        değil): `left` yazılmadığında mutlak konumlu kutu, akıştaki yerinden
        başlıyor ve bu, önündeki metnin genişliğine göre değişiyordu — düğme
        daraldıkça hedef konum kayıyordu. `inset-0` ile başlangıç deterministik.
      */}
      <span
        aria-hidden
        className={cn(
          "absolute inset-0 z-10 flex translate-x-12 items-center justify-center gap-2",
          "text-brand-foreground opacity-0 transition-all duration-300",
          "group-hover:translate-x-0 group-hover:opacity-100",
          "motion-reduce:transition-none",
        )}
      >
        {text}
        <Icon className="size-4 shrink-0" aria-hidden />
      </span>

      {/*
        Dolgu. Duran hâlde küçük bir marka noktası, üzerine gelince büyüyüp
        zemini kaplıyor. `scale-[1.8]` kutuyu taşırıyor; taban sınıflardaki
        `overflow-hidden` kırpıyor — köşelerin boş kalmamasını bu taşma sağlıyor.
      */}
      <span
        aria-hidden
        className={cn(
          "absolute left-[20%] top-[40%] size-2 rounded-lg bg-brand transition-all duration-300",
          "group-hover:left-0 group-hover:top-0 group-hover:size-full group-hover:scale-[1.8]",
          "motion-reduce:transition-none",
        )}
      />

      {srLabel ? <span className="sr-only">{srLabel}</span> : null}
    </>
  );

  if (typeof rest.href === "string") {
    return (
      <a
        {...(rest as React.ComponentPropsWithRef<"a">)}
        className={cn(BASE_CLASSNAME, className)}
      >
        {content}
      </a>
    );
  }

  return (
    <button
      type="button"
      {...(rest as React.ComponentPropsWithRef<"button">)}
      className={cn(BASE_CLASSNAME, className)}
    >
      {content}
    </button>
  );
}

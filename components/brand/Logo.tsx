import Image from "next/image";

/**
 * ---------------------------------------------------------------------------
 * Marka işareti
 * ---------------------------------------------------------------------------
 * Logonun uygulama içindeki TEK kaynağı. Başlıkta ve açılış ekranında aynı
 * bileşen kullanılıyor; iki yere ayrı ayrı yazılsaydı boyut, kırpma ve alternatif
 * metin er geç ayrışırdı.
 *
 * Kaynak dosya `public/brand/logo-icon.png`: üretilen görselin zemini
 * ayıklanmış, kırpılmış ve kare kanvasa oturtulmuş hâli. ZEMİN ŞEFFAF olmak
 * zorunda — orijinal PNG'nin içine gömülü koyu kare, açık temada sayfanın
 * ortasında siyah bir blok olarak duruyordu.
 *
 * `priority` verilmiyor: logo katlamanın üstünde ama küçük ve önbelleğe giriyor;
 * öncelik vermek asıl içeriğin (sohbet) yükünü geciktirirdi.
 */

interface LogoProps {
  /** Kenar uzunluğu (px). Tailwind sınıfı yerine sayı: `next/image` gerçek
   *  boyutu bilmek zorunda, aksi halde doğru çözünürlüğü seçemiyor. */
  size?: number;
  className?: string;
}

export function Logo({ size = 32, className }: LogoProps) {
  return (
    <Image
      src="/brand/logo-icon.png"
      /**
       * Alternatif metin BOŞ ve bu bilinçli: logonun yanında zaten "BioMatch"
       * yazıyor. Doldurulsaydı ekran okuyucu adı iki kez söylerdi.
       */
      alt=""
      aria-hidden
      width={size * 2}
      height={size * 2}
      style={{ width: size, height: size }}
      className={className}
    />
  );
}

"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Moon, Sun } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";

import { useTheme } from "@/components/theme/useTheme";

/**
 * ---------------------------------------------------------------------------
 * CinematicThemeSwitcher — sinematik tema anahtarı
 * ---------------------------------------------------------------------------
 * Dışarıdan alınan bir bileşen. Görsel tasarımı (ölçüler, gradyanlar, gölge
 * yığınları, yay fiziği) OLDUĞU GİBİ korundu; aşağıdaki ALTI yerde değişti ve
 * altısının da sebebi var:
 *
 *   1. TEMA KAYNAĞI — orijinali `next-themes` paketinin `useTheme()` hook'unu
 *      kullanıyordu. O paket bu projeye KURULMADI: kendi `class="dark"`
 *      özniteliğini ve kendi `localStorage` anahtarını yönetiyor, oysa burada
 *      tek gerçek kaynak `<html data-theme>` (bkz. lib/theme.ts) ve CSS yalnızca
 *      ona bakıyor (bkz. app/globals.css, `@custom-variant dark`). İkisi birden
 *      kurulsaydı paket kendi durumunu güncellerken sayfa boyanmaz, düğme
 *      "açık"ı gösterirken ekran koyu kalırdı. Projenin kendi `useTheme`
 *      hook'una bağlandı; imza (`theme`, `setTheme`) neredeyse birebir aynı.
 *
 *   2. ÖLÜ SVG FİLTRELERİ SİLİNDİ — orijinalde `<filter id="grain-light">` ve
 *      `id="grain-dark"` tanımlanıyor ama HİÇBİR yerden `url(#grain-...)` ile
 *      çağrılmıyordu. Film grenini zaten parçacıkların üstündeki gömülü SVG
 *      dokusu veriyor. Tanımlar sadece ölü olsa bırakılabilirdi; asıl sorun
 *      `id`'lerin BELGE GENELİNDE benzersiz olması — bileşen aynı sayfada iki
 *      kez çizildiği anda (örn. ayarlar penceresi + başlık) çakışan id üretirdi.
 *
 *   3. SIZAN ZAMANLAYICI — parçacıkları temizleyen `setTimeout` hiç iptal
 *      edilmiyordu. Kullanıcı temayı değiştirip hemen başka bir sohbete geçerse
 *      bileşen sökülüyor, zamanlayıcı sökülmüş bileşende `setState` çağırıyordu.
 *      Artık ref'te tutuluyor ve sökülürken iptal ediliyor.
 *
 *   4. ODAK HALKASI — orijinalde `focus:outline-none` vardı ve YERİNE HİÇBİR ŞEY
 *      konmamıştı: klavyeyle gezen kullanıcı düğmenin üstünde olduğunu
 *      göremiyordu. Projenin her yerde kullandığı `focus-visible` halkası
 *      eklendi (bkz. ProductCard.tsx, ChatInput.tsx).
 *
 *   5. HAREKET AZALTMA — proje bu tercihe her yerde saygı duyuyor
 *      (bkz. app/globals.css). Tercih açıkken parçacıklar hiç üretilmiyor ve
 *      başlık yaya değil anında konumlanıyor.
 *
 *   6. METİNLER TÜRKÇE — ve etiket YAPILACAK işi söylüyor, mevcut durumu değil;
 *      `ThemeToggle` ile aynı kural.
 *
 * Renk paleti BİLEREK projenin jetonlarına bağlanmadı: bu bileşen bir yüzey
 * değil, kendi malzemesi olan fiziksel bir nesne (fırçalanmış metal + cam).
 * `bg-surface` gibi jetonlara bağlanınca gölge yığını anlamını yitiriyor.
 * ---------------------------------------------------------------------------
 */

interface Particle {
  id: number;
  delay: number;
  duration: number;
}

/** Kaç parçacık katmanı üretilecek — derinlik hissi için farklı zamanlamalarla. */
const PARTICLE_COUNT = 3;

/** Parçacıkların ekranda kalma süresi (ms). */
const PARTICLE_LIFETIME_MS = 1000;

/**
 * Başlığın (thumb) kat edeceği yatay mesafe, piksel.
 *
 * Elle hesaplanmış, göz kararı DEĞİL: iz 104px, iki yanında 2px kenarlık ve
 * 6px dolgu var → içeride 104 − (2×2) − (2×6) = 88px kalıyor. Başlık 44px,
 * dolayısıyla yolu 88 − 44 = 44px. (Tailwind preflight `box-sizing: border-box`
 * uyguladığı için 44px'e kenarlık dahil.)
 */
const THUMB_TRAVEL_PX = 44;

/** İzin doğal ölçüsü. `scale` bu değerleri orantılı olarak küçültür/büyütür. */
const TRACK_WIDTH_PX = 104;
const TRACK_HEIGHT_PX = 64;

/**
 * Hidrasyon tamamlandı mı?
 *
 * `useEffect(() => setMounted(true), [])` yerine bu: o kalıp lint tarafından
 * reddediliyor (`react-hooks/set-state-in-effect`) ve haklı olarak — sırf
 * "istemciye geçtik" demek için fazladan bir render turu tetikliyor.
 * `useSyncExternalStore` aynı bilgiyi durum tutmadan veriyor: sunucu anlık
 * görüntüsü `false`, istemcininki `true`. Abonelik hiç kurulmuyor çünkü bu
 * değer bir daha ASLA değişmiyor.
 *
 * Projenin tema ve misafir modu store'ları da aynı hook'u kullanıyor.
 */
const NEVER_CHANGES = () => () => {};

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    NEVER_CHANGES,
    () => true,
    () => false,
  );
}

export interface CinematicThemeSwitcherProps {
  className?: string;
  /**
   * Orantılı küçültme/büyütme çarpanı. 1 = doğal ölçü (104×64px).
   *
   * Neden CSS `transform`, neden her ölçüyü `scale` ile ÇARPMIYORUZ: bu
   * bileşenin görünüşünü ölçüler değil, onlarca sabit piksellik gölge katmanı
   * kuruyor (`inset 8px 8px 16px`, `0 24px 48px`...). Ölçüler küçülüp gölgeler
   * yerinde kalsaydı 0.65'te kutu daralır ama gölgeler aynı kalınlıkta durur,
   * nesne "şişmiş" görünürdü. `transform` her şeyi birlikte ölçekliyor.
   *
   * Dış sarmalayıcıya ölçeklenmiş GENİŞLİK/YÜKSEKLİK ayrıca yazılıyor: yalnızca
   * `transform` uygulansaydı düzen kutusu 104×64 kalır, bileşen çevresinde
   * küçüldüğü kadar boşluk bırakırdı.
   */
  scale?: number;
}

export function CinematicThemeSwitcher({
  className,
  scale = 1,
}: CinematicThemeSwitcherProps) {
  const { isDark, setTheme } = useTheme();
  const prefersReducedMotion = useReducedMotion();

  const [particles, setParticles] = useState<Particle[]>([]);

  /**
   * Gerçek anahtar YALNIZCA hidrasyondan sonra çizilir; öncesinde aynı ölçüde
   * bir yer tutucu durur.
   *
   * Sebep `ThemeToggle`dakinden farklı ve daha sert: sunucu daima varsayılan
   * temayı (koyu) çiziyor. Açık temayı seçmiş kullanıcıda hidrasyondan hemen
   * sonra `isDark` false'a dönerdi ve `animate={{ x }}` bunu bir DEĞİŞİM sanıp
   * başlığı sağdan sola kaydırırdı — her sayfa açılışında sebepsiz bir animasyon.
   * Yer tutucu, bileşenin doğru konumla DOĞMASINI sağlıyor.
   */
  const isHydrated = useIsHydrated();

  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sökülürken uçuştaki temizleme zamanlayıcısını iptal et.
  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) clearTimeout(clearTimerRef.current);
    };
  }, []);

  const handleToggle = useCallback(() => {
    if (!prefersReducedMotion) {
      setParticles(
        Array.from({ length: PARTICLE_COUNT }, (_, index) => ({
          id: index,
          delay: index * 0.1, // Katmanları kaydır.
          duration: 0.6 + index * 0.1, // Farklı süreler derinlik hissi veriyor.
        })),
      );

      if (clearTimerRef.current !== null) clearTimeout(clearTimerRef.current);
      clearTimerRef.current = setTimeout(
        () => setParticles([]),
        PARTICLE_LIFETIME_MS,
      );
    }

    setTheme(isDark ? "light" : "dark");
  }, [isDark, prefersReducedMotion, setTheme]);

  /** Düzen kutusu — ölçeklenmiş gerçek yer kaplama. */
  const boxStyle = {
    width: TRACK_WIDTH_PX * scale,
    height: TRACK_HEIGHT_PX * scale,
  };

  if (!isHydrated) {
    /**
     * Yer tutucunun ÖLÇÜSÜ gerçeğiyle aynı olmak zorunda; farklı olsaydı
     * hidrasyon anında çevresindeki içerik zıplardı (layout shift).
     */
    return (
      <div className={className} style={boxStyle}>
        <div
          className="size-full rounded-full border-2 border-border bg-surface-muted"
          aria-hidden
        />
      </div>
    );
  }

  return (
    <div className={className} style={boxStyle}>
      {/*
        Ölçekleyici katman. `transform-origin` sol üst: sarmalayıcının düzen
        kutusu zaten ölçeklenmiş boyutta, dolayısıyla içerik oradan başlamalı.
        Merkez olsaydı küçültülen nesne kutunun dışına taşardı.
      */}
      <div
        style={{
          width: TRACK_WIDTH_PX,
          height: TRACK_HEIGHT_PX,
          transform: scale === 1 ? undefined : `scale(${scale})`,
          transformOrigin: "top left",
        }}
      >
      {/* İz (track) */}
      <motion.button
        type="button"
        onClick={handleToggle}
        className={
          "relative flex h-[64px] w-[104px] items-center rounded-full p-[6px] " +
          "transition-all duration-300 focus:outline-none " +
          "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
        }
        style={{
          background: isDark
            ? "radial-gradient(ellipse at top left, #1e293b 0%, #0f172a 40%, #020617 100%)"
            : "radial-gradient(ellipse at top left, #ffffff 0%, #f1f5f9 40%, #cbd5e1 100%)",
          boxShadow: isDark
            ? `
              inset 5px 5px 12px rgba(0, 0, 0, 0.9),
              inset -5px -5px 12px rgba(71, 85, 105, 0.4),
              inset 8px 8px 16px rgba(0, 0, 0, 0.7),
              inset -8px -8px 16px rgba(100, 116, 139, 0.2),
              inset 0 2px 4px rgba(0, 0, 0, 1),
              inset 0 -2px 4px rgba(71, 85, 105, 0.4),
              inset 0 0 20px rgba(0, 0, 0, 0.6),
              0 1px 1px rgba(255, 255, 255, 0.05),
              0 2px 4px rgba(0, 0, 0, 0.4),
              0 8px 16px rgba(0, 0, 0, 0.4),
              0 16px 32px rgba(0, 0, 0, 0.3),
              0 24px 48px rgba(0, 0, 0, 0.2)
            `
            : `
              inset 5px 5px 12px rgba(148, 163, 184, 0.5),
              inset -5px -5px 12px rgba(255, 255, 255, 1),
              inset 8px 8px 16px rgba(100, 116, 139, 0.3),
              inset -8px -8px 16px rgba(255, 255, 255, 0.9),
              inset 0 2px 4px rgba(148, 163, 184, 0.4),
              inset 0 -2px 4px rgba(255, 255, 255, 1),
              inset 0 0 20px rgba(203, 213, 225, 0.3),
              0 1px 2px rgba(255, 255, 255, 1),
              0 2px 4px rgba(0, 0, 0, 0.1),
              0 8px 16px rgba(0, 0, 0, 0.08),
              0 16px 32px rgba(0, 0, 0, 0.06),
              0 24px 48px rgba(0, 0, 0, 0.04)
            `,
          border: isDark
            ? "2px solid rgba(51, 65, 85, 0.6)"
            : "2px solid rgba(203, 213, 225, 0.6)",
        }}
        role="switch"
        aria-checked={isDark}
        aria-label={isDark ? "Açık temaya geç" : "Koyu temaya geç"}
        title={isDark ? "Açık temaya geç" : "Koyu temaya geç"}
        whileTap={{ scale: 0.98 }}
      >
        {/* Derin iç oluk / bilezik */}
        <div
          className="pointer-events-none absolute inset-[3px] rounded-full"
          style={{
            boxShadow: isDark
              ? "inset 0 2px 6px rgba(0, 0, 0, 0.9), inset 0 -1px 3px rgba(71, 85, 105, 0.3)"
              : "inset 0 2px 6px rgba(100, 116, 139, 0.4), inset 0 -1px 3px rgba(255, 255, 255, 0.8)",
          }}
        />

        {/* Çok katmanlı parlaklık */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            background: isDark
              ? `
                radial-gradient(ellipse at top, rgba(71, 85, 105, 0.15) 0%, transparent 50%),
                linear-gradient(to bottom, rgba(71, 85, 105, 0.2) 0%, transparent 30%, transparent 70%, rgba(0, 0, 0, 0.3) 100%)
              `
              : `
                radial-gradient(ellipse at top, rgba(255, 255, 255, 0.8) 0%, transparent 50%),
                linear-gradient(to bottom, rgba(255, 255, 255, 0.7) 0%, transparent 30%, transparent 70%, rgba(148, 163, 184, 0.15) 100%)
              `,
            mixBlendMode: "overlay",
          }}
        />

        {/* Ortam gölgelemesi (ambient occlusion) */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            boxShadow: isDark
              ? "inset 0 0 15px rgba(0, 0, 0, 0.5)"
              : "inset 0 0 15px rgba(148, 163, 184, 0.2)",
          }}
        />

        {/* Zemindeki iki ikon */}
        <div className="absolute inset-0 flex items-center justify-between px-4">
          <Sun
            size={20}
            className={isDark ? "text-yellow-100" : "text-amber-600"}
            aria-hidden
          />
          <Moon
            size={20}
            className={isDark ? "text-yellow-100" : "text-slate-700"}
            aria-hidden
          />
        </div>

        {/* Başlık (thumb) — yay fiziğiyle kayar */}
        <motion.div
          className="relative z-10 flex h-[44px] w-[44px] items-center justify-center overflow-hidden rounded-full"
          style={{
            background: isDark
              ? "linear-gradient(145deg, #64748b 0%, #475569 50%, #334155 100%)"
              : "linear-gradient(145deg, #ffffff 0%, #fefefe 50%, #f8fafc 100%)",
            boxShadow: isDark
              ? `
                inset 2px 2px 4px rgba(100, 116, 139, 0.4),
                inset -2px -2px 4px rgba(0, 0, 0, 0.8),
                inset 0 1px 1px rgba(255, 255, 255, 0.15),
                0 1px 2px rgba(255, 255, 255, 0.1),
                0 8px 32px rgba(0, 0, 0, 0.6),
                0 4px 12px rgba(0, 0, 0, 0.5),
                0 2px 4px rgba(0, 0, 0, 0.4)
              `
              : `
                inset 2px 2px 4px rgba(203, 213, 225, 0.3),
                inset -2px -2px 4px rgba(255, 255, 255, 1),
                inset 0 1px 2px rgba(255, 255, 255, 1),
                0 1px 2px rgba(255, 255, 255, 1),
                0 8px 32px rgba(0, 0, 0, 0.18),
                0 4px 12px rgba(0, 0, 0, 0.12),
                0 2px 4px rgba(0, 0, 0, 0.08)
              `,
            border: isDark
              ? "2px solid rgba(148, 163, 184, 0.3)"
              : "2px solid rgba(255, 255, 255, 0.9)",
          }}
          /**
           * `initial` = `animate`: bileşen doğru konumla DOĞSUN, ilk çizimde
           * kayarak gelmesin. Yer tutucu sayesinde bu değer daima doğru
           * (yukarıdaki `isHydrated` notu).
           */
          initial={{ x: isDark ? THUMB_TRAVEL_PX : 0 }}
          animate={{ x: isDark ? THUMB_TRAVEL_PX : 0 }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : {
                  type: "spring",
                  stiffness: 300, // Hızlı, tepkili hareket.
                  damping: 20, // Hafif taşmalı, zıplayan his.
                }
          }
        >
          {/* Başlığın üstündeki parlaklık */}
          <div
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{
              background:
                "linear-gradient(to bottom, rgba(255, 255, 255, 0.4) 0%, transparent 40%, rgba(0, 0, 0, 0.1) 100%)",
              mixBlendMode: "overlay",
            }}
          />

          {/* Parçacıklar — merkezden büyüyen grenli halkalar */}
          {particles.map((particle) => (
            <motion.div
              key={particle.id}
              className="pointer-events-none absolute rounded-full"
              style={{
                width: "10px",
                height: "10px",
                background: isDark
                  ? "radial-gradient(circle, rgba(147, 197, 253, 0.5) 0%, rgba(147, 197, 253, 0) 70%)"
                  : "radial-gradient(circle, rgba(251, 191, 36, 0.7) 0%, rgba(251, 191, 36, 0) 70%)",
              }}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: isDark ? 6 : 8, opacity: [0, 1, 0] }}
              transition={{
                duration: isDark ? 0.5 : particle.duration,
                delay: particle.delay,
                ease: "easeOut",
              }}
            >
              {/* Gren dokusu */}
              <div
                className="absolute inset-0 rounded-full opacity-40"
                style={{
                  backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
                  mixBlendMode: "overlay",
                }}
              />
            </motion.div>
          ))}

          {/* Başlığın üstündeki ikon */}
          <div className="relative z-10">
            {isDark ? (
              <Moon size={20} className="text-yellow-200" aria-hidden />
            ) : (
              <Sun size={20} className="text-amber-500" aria-hidden />
            )}
          </div>
        </motion.div>
      </motion.button>
      </div>
    </div>
  );
}

/** Kaynak bileşen varsayılan dışa aktarımla geliyordu; uyumluluk için korundu. */
export default CinematicThemeSwitcher;

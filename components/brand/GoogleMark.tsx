import { cn } from "@/lib/utils";

/**
 * ---------------------------------------------------------------------------
 * Google işareti
 * ---------------------------------------------------------------------------
 * BİZİM markamız değil, sağlayıcının markası — ama yeri burası: bu klasör
 * "işaretler" klasörü ve işaretin tek kaynağı olması, `Logo` ile aynı sebeple
 * önemli (bkz. ./Logo.tsx).
 *
 * SVG GÖMÜLÜ, uzak bir görsel değil. Uzaktan çekilseydi hem üçüncü taraf bir
 * isteğe (ve izlemeye) kapı açardı hem de o adres değiştiğinde düğme sessizce
 * ikonsuz kalırdı.
 *
 * Renkler SABİT ve tema token'ı DEĞİL: bu Google'ın kendi markası ve iki temada
 * da aynı görünmek zorunda. `currentColor`a çevirmek işareti tanınmaz kılardı —
 * kullanıcının "Google" diye tanıdığı şey tam olarak bu dört renk.
 *
 * Eskiden `WelcomeGate` içinde yerel bir kopya olarak duruyordu ve kenar
 * çubuğundaki giriş düğmesi bu yüzden jenerik bir "içeri gir" okuyla
 * çiziliyordu — aynı eylem, iki farklı yüz.
 * ---------------------------------------------------------------------------
 */

interface GoogleMarkProps {
  className?: string;
}

export function GoogleMark({ className }: GoogleMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("size-4 shrink-0", className)}
      aria-hidden
      focusable="false"
    >
      <path
        fill="#4285F4"
        d="M23.06 12.25c0-.85-.08-1.67-.22-2.45H12v4.63h6.2a5.3 5.3 0 0 1-2.3 3.48v2.89h3.72c2.18-2 3.44-4.96 3.44-8.55Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.11 0 5.72-1.03 7.62-2.8l-3.72-2.88c-1.03.69-2.35 1.1-3.9 1.1-3 0-5.54-2.02-6.45-4.74H1.7v2.98A11.5 11.5 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.55 14.68a6.9 6.9 0 0 1 0-4.4V7.3H1.7a11.5 11.5 0 0 0 0 10.36l3.85-2.98Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.69 0 3.21.58 4.4 1.72l3.3-3.3C17.72 1.24 15.11 0 12 0 7.5 0 3.62 2.58 1.7 6.34l3.85 2.98C6.46 6.6 9 4.75 12 4.75Z"
      />
    </svg>
  );
}

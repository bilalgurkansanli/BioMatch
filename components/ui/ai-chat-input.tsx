"use client";

import * as React from "react";
import { useRef, useState, useEffect, useCallback } from "react";

import { Bot, Brain, Cpu, Sparkles, Zap } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * ---------------------------------------------------------------------------
 * PromptInput — genişleyen sohbet giriş kutusu
 * ---------------------------------------------------------------------------
 * Dışarıdan alınan bir bileşen; API'si (props, davranış) korundu. Bu projeye
 * uyarlanırken ÜÇ yerde değiştirildi ve üçünün de sebebi var:
 *
 *   1. RENKLER — bileşen shadcn jetonlarıyla geliyordu (`bg-card`, `bg-muted`,
 *      `bg-primary`, `text-muted-foreground`, `bg-accent`). Bu projede o adlar
 *      ya yok ya da BAŞKA anlama geliyor. En kritiği `accent`: shadcn'de
 *      "sessiz vurgu zemini", burada AMBER (#f0b357) ve fiyat/performans
 *      çubuğunda kullanılıyor. Olduğu gibi bırakılsaydı her hover turuncuya
 *      dönerdi. Eşleme tablosu aşağıda.
 *
 *   2. MODEL SİMGELERİ — orijinali beş simgeyi Cloudinary'den `<img>` ile
 *      çekiyordu. Üçüncü taraf host'a istek hem izleme yüzeyi hem de o adres
 *      değiştiğinde sessizce kırılan bir bağımlılık; proje aynı sebeple Google
 *      logosunu da gömülü SVG olarak tutuyor. lucide-react ikonlarıyla
 *      değiştirildi.
 *
 *   3. SAHTE YAZMA SİMÜLASYONU KALDIRILDI — orijinal, mikrofon yoksa kullanıcı
 *      kutusuna İngilizce bir cümleyi harf harf yazıyordu ("Can you build a
 *      high fidelity Framer Motion layout..."). Demo için yazılmış bir davranış;
 *      gerçek üründe kullanıcının söylemediği bir metni yazıp göndermesine
 *      izin vermek olurdu. Artık ses tanıma yoksa kayıt hiç başlamıyor.
 *
 * RENK EŞLEMESİ (shadcn -> BioMatch):
 *   bg-card               -> bg-surface
 *   bg-muted              -> bg-surface-muted
 *   text-muted-foreground -> text-muted
 *   bg-accent (hover)     -> bg-surface-muted
 *   bg-primary            -> bg-brand
 *   text-primary-foreground -> text-brand-foreground
 *   ring                  -> brand
 *   border-border, text-foreground, bg-background -> aynı (jetonlar örtüşüyor)
 * ---------------------------------------------------------------------------
 */

// ----------------------------------------------------------------------
// Geçiş fiziği
// ----------------------------------------------------------------------
const SPRING_TRANSITION =
  "max-width 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275), height 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)";
const SMOOTH_HEIGHT_TRANSITION =
  "max-width 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275), height 0.15s ease-out";

// ----------------------------------------------------------------------
// Tipler
// ----------------------------------------------------------------------
interface Attachment {
  id: string;
  file: File;
  url: string;
  name: string;
  width?: number;
  height?: number;
}

// ----------------------------------------------------------------------
// Alt bileşenler
// ----------------------------------------------------------------------
function MorphingText({ text }: { text: string }) {
  const [width, setWidth] = useState<number | "auto">("auto");
  const spanRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (spanRef.current) setWidth(spanRef.current.offsetWidth);
  }, [text]);

  return (
    <span
      className="relative inline-flex items-center justify-center overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.175,0.885,0.32,1.275)]"
      style={{ width }}
    >
      <span ref={spanRef} className="invisible whitespace-nowrap px-1">
        {text}
      </span>
      <span
        key={text}
        className="animate-in fade-in zoom-in-95 absolute inset-0 flex items-center justify-center whitespace-nowrap duration-300"
      >
        {text}
      </span>
    </span>
  );
}

/**
 * Model simgesi — uzak görsel DEĞİL, lucide ikonu.
 *
 * Sıralama modelin listedeki yerine göre; ad eşleşmesi kullanılmıyor çünkü
 * `models` prop'u dışarıdan geliyor ve sabit bir ada bel bağlamak, listeyi
 * değiştiren her kullanımda simgeyi kaybettirirdi.
 */
const MODEL_ICONS = [Sparkles, Bot, Brain, Cpu, Zap] as const;

function ModelIcon({
  index,
  className,
}: {
  index: number;
  className?: string;
}) {
  const Icon = MODEL_ICONS[index % MODEL_ICONS.length];
  return <Icon className={className} aria-hidden />;
}

function ArrowUpIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path
        d="M7 12V2M7 2L2.5 6.5M7 2L11.5 6.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <rect x="5" y="1" width="4" height="7" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M2.75 6.5V7a4.25 4.25 0 0 0 8.5 0v-.5M7 11.25V13"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" fill="currentColor" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M7 2.5V11.5M2.5 7H11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="9" height="9" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M2.5 2.5L11.5 11.5M11.5 2.5L2.5 11.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function DynamicBarsIcon({ level, levels }: { level: string; levels: string[] }) {
  /**
   * Dolu çubuk sayısı SIRAYA göre; metne göre değil. Orijinali "Medium" /
   * "Max Effort" dizelerini arıyordu ve `efforts` prop'u değiştirildiği anda
   * (ör. Türkçe etiketler) gösterge sessizce hep tek çubukta kalıyordu.
   */
  const index = Math.max(0, levels.indexOf(level));

  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <rect x="1.5" y="8" width="2.5" height="4.5" rx="1" fill="currentColor" className="transition-opacity duration-300" opacity={1} />
      <rect x="5.75" y="5" width="2.5" height="7.5" rx="1" fill="currentColor" className="transition-opacity duration-300" opacity={index >= 1 ? 1 : 0.3} />
      <rect x="10" y="2" width="2.5" height="10.5" rx="1" fill="currentColor" className="transition-opacity duration-300" opacity={index >= 2 ? 1 : 0.3} />
    </svg>
  );
}

// ----------------------------------------------------------------------
// Ek küçük görseli
// ----------------------------------------------------------------------
function AttachmentThumb({
  attachment,
  index,
  onRemove,
  onOpen,
  registerRef,
}: {
  attachment: Attachment;
  index: number;
  onRemove: (id: string) => void;
  onOpen: (attachment: Attachment, rect: DOMRect) => void;
  registerRef: (id: string, el: HTMLButtonElement | null) => void;
}) {
  const [isHovered, setIsHovered] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  return (
    <button
      ref={(el) => {
        btnRef.current = el;
        registerRef(attachment.id, el);
      }}
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={(e) => {
        e.stopPropagation();
        if (btnRef.current) onOpen(attachment, btnRef.current.getBoundingClientRect());
      }}
      style={{ animationDelay: `${index * 35}ms`, animationFillMode: "backwards" }}
      className={cn(
        "group border-border bg-surface-muted relative size-12 shrink-0 overflow-hidden rounded-xl border outline-none",
        "transition-transform duration-200 ease-[cubic-bezier(0.175,0.885,0.32,1.275)] hover:scale-[1.04] active:scale-[0.96]",
        "animate-in fade-in slide-in-from-top-3 zoom-in-90 duration-500",
      )}
      aria-label={`${attachment.name} önizlemesini aç`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- blob: URL; next/image optimize edemez */}
      <img src={attachment.url} alt={attachment.name} className="size-full object-cover" draggable={false} />
      <span className={cn("absolute inset-0 flex items-start justify-end bg-black/0 transition-colors duration-200", isHovered && "bg-black/25")}>
        <span
          role="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(attachment.id);
          }}
          className={cn(
            "bg-background/90 text-foreground/70 hover:bg-background hover:text-foreground m-1 flex size-4 items-center justify-center rounded-full shadow-sm transition-all duration-200 ease-[cubic-bezier(0.175,0.885,0.32,1.275)] hover:scale-110",
            isHovered ? "scale-100 opacity-100" : "pointer-events-none scale-50 opacity-0",
          )}
          aria-label={`${attachment.name} ekini kaldır`}
        >
          <CloseIcon />
        </span>
      </span>
    </button>
  );
}

// ----------------------------------------------------------------------
// Paylaşılan öğe galerisi
// ----------------------------------------------------------------------
function AttachmentGalleryModal({
  attachment,
  originRect,
  onClose,
}: {
  attachment: Attachment;
  originRect: DOMRect;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<"opening" | "open" | "closing">("opening");

  /**
   * Hedef geometri TÜRETİLMİŞ bir değer, state değil.
   *
   * Orijinali bunu efekt içinde `setState` ile kuruyordu; bu hem fazladan bir
   * render turu hem de projedeki lint kuralının yasakladığı kalıp. Pencere
   * yalnızca kullanıcı tıklayınca monte olduğu için `window` burada her zaman
   * var — sunucuda hiç çizilmiyor.
   */
  const targetRect = React.useMemo(() => {
    const maxW = Math.min(window.innerWidth * 0.86, 560);
    const maxH = Math.min(window.innerHeight * 0.78, 720);

    const naturalW = attachment.width || 800;
    const naturalH = attachment.height || 600;
    const scale = Math.min(maxW / naturalW, maxH / naturalH, 1.6);

    const width = naturalW * scale;
    const height = naturalH * scale;

    return {
      top: (window.innerHeight - height) / 2,
      left: (window.innerWidth - width) / 2,
      width,
      height,
      radius: 20,
    };
  }, [attachment]);

  useEffect(() => {
    // `setState` doğrudan efekt gövdesinde değil, rAF geri çağrısında.
    const raf = requestAnimationFrame(() => setPhase("open"));
    return () => cancelAnimationFrame(raf);
  }, [attachment]);

  const handleClose = useCallback(() => setPhase("closing"), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [handleClose]);

  const isOpen = phase === "open";
  const isClosing = phase === "closing";

  const geometry =
    isOpen && targetRect
      ? targetRect
      : {
          top: originRect.top,
          left: originRect.left,
          width: originRect.width,
          height: originRect.height,
          radius: 12,
        };

  const animEasing = isClosing ? "ease-out" : "cubic-bezier(0.175, 0.885, 0.32, 1.275)";
  const animDur = isClosing ? "0.3s" : "0.45s";
  const flipTransition = `top ${animDur} ${animEasing}, left ${animDur} ${animEasing}, width ${animDur} ${animEasing}, height ${animDur} ${animEasing}, border-radius ${animDur} ${animEasing}`;

  return (
    <div className="fixed inset-0 z-[100]" onClick={handleClose} role="dialog" aria-modal="true">
      <div
        className="bg-background/70 absolute inset-0 backdrop-blur-md transition-opacity duration-500"
        style={{ opacity: isOpen ? 1 : 0 }}
      />
      <div
        style={{
          position: "fixed",
          top: geometry.top,
          left: geometry.left,
          width: geometry.width,
          height: geometry.height,
          borderRadius: geometry.radius,
          transition: flipTransition,
          overflow: "hidden",
          boxShadow: isOpen ? "0 24px 60px -12px rgb(0 0 0 / 0.35)" : "0 0px 0px 0px rgb(0 0 0 / 0)",
        }}
        className="bg-surface-muted"
        onTransitionEnd={() => {
          if (phase === "closing") onClose();
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- blob: URL */}
        <img src={attachment.url} alt={attachment.name} className="size-full object-cover" draggable={false} />
      </div>

      <button
        type="button"
        onClick={handleClose}
        style={{ opacity: isOpen ? 1 : 0, transform: isOpen ? "scale(1)" : "scale(0.7)" }}
        className={cn(
          "bg-surface/90 text-foreground/70 fixed right-4 top-4 flex size-9 items-center justify-center rounded-full shadow-md backdrop-blur-sm",
          "hover:bg-surface hover:text-foreground transition-all duration-300 ease-[cubic-bezier(0.175,0.885,0.32,1.275)]",
          !isOpen && "pointer-events-none",
        )}
        aria-label="Kapat"
      >
        <span className="scale-150">
          <CloseIcon />
        </span>
      </button>
    </div>
  );
}

// ----------------------------------------------------------------------
// Ana bileşen
// ----------------------------------------------------------------------

export interface PromptInputProps {
  onSubmit?: (value: string, meta: { model: string; effort: string; attachments: File[] }) => void;
  placeholder?: string;
  className?: string;
  models?: string[];
  efforts?: string[];
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  maxAttachments?: number;
}

export const PromptInput = React.forwardRef<HTMLDivElement, PromptInputProps>(
  (
    {
      onSubmit,
      placeholder = "Ne almak istiyorsun?",
      className,
      models = ["Hızlı", "Dengeli", "Detaylı"],
      efforts = ["Düşük", "Orta", "Yüksek"],
      defaultValue = "",
      value: controlledValue,
      onChange,
      maxAttachments = 6,
    },
    ref,
  ) => {
    const [expanded, setExpanded] = useState(false);
    const [isSmoothResize, setIsSmoothResize] = useState(false);
    const [localValue, setLocalValue] = useState(defaultValue);
    const [selectedModel, setSelectedModel] = useState(models[0]);
    const [effortIndex, setEffortIndex] = useState(1);
    const [isModelSelectOpen, setIsModelSelectOpen] = useState(false);

    const [attachments, setAttachments] = useState<Attachment[]>([]);
    const [activeAttachment, setActiveAttachment] = useState<{ attachment: Attachment; rect: DOMRect } | null>(null);

    const [isRecording, setIsRecording] = useState(false);
    const [audioData, setAudioData] = useState<number[]>(new Array(5).fill(0));

    const streamRef = useRef<MediaStream | null>(null);
    const audioContextRef = useRef<AudioContext | null>(null);
    const rafRef = useRef<number | null>(null);
    const recognitionRef = useRef<{ stop: () => void; start: () => void } | null>(null);

    const [hoverStyle, setHoverStyle] = useState({
      opacity: 0,
      transform: "translateY(0px) scale(0.95)",
      transition: "none",
    });
    const [textareaHeight, setTextareaHeight] = useState(68);
    const [isScrolling, setIsScrolling] = useState(false);

    const isControlled = controlledValue !== undefined;
    const value = isControlled ? controlledValue : localValue;
    const hasValue = value.trim() !== "" || attachments.length > 0;
    const hasAttachments = attachments.length > 0;

    /**
     * Açık mı? TÜRETİLMİŞ değer.
     *
     * Orijinali bunu bir efektle senkronluyordu: "değer doluysa ve kapalıysa aç".
     * Üç sorunu vardı — fazladan render turu, bir kare gecikme (metin görünüyor
     * ama kutu hâlâ kapalı) ve lint kuralının yasakladığı kalıp.
     *
     * `expanded` state'i KALIYOR çünkü kullanıcı boş kutuyu tıklayarak da
     * açabiliyor; türetme yalnızca "içerik varsa zaten açıktır" kısmını
     * üstleniyor.
     */
    const isOpen = expanded || hasValue;

    /** Kart yüksekliği de türetilmiş; metin alanı + alt eylem şeridi. */
    const containerHeight = Math.max(116, textareaHeight + 48);

    const valueRef = useRef(value);

    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const internalContainerRef = useRef<HTMLDivElement | null>(null);
    const topFadeRef = useRef<HTMLDivElement>(null);
    const bottomFadeRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const thumbRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());

    useEffect(() => {
      valueRef.current = value;
    }, [value]);

    const updateFades = () => {
      const el = textareaRef.current;
      if (!el) return;
      const { scrollTop, scrollHeight, clientHeight } = el;
      if (topFadeRef.current) {
        topFadeRef.current.style.opacity = Math.min(scrollTop / 20, 1).toString();
      }
      if (bottomFadeRef.current) {
        const bottomScroll = scrollHeight - clientHeight - scrollTop;
        bottomFadeRef.current.style.opacity = Math.min(Math.max(bottomScroll - 16, 0) / 10, 1).toString();
      }
    };

    const handleValueChange = useCallback(
      (val: string) => {
        setIsSmoothResize(true);
        if (!isControlled) setLocalValue(val);
        onChange?.(val);
      },
      [isControlled, onChange],
    );

    const expand = () => {
      setIsSmoothResize(false);
      setExpanded(true);
    };

    // --- Ses kaydı ---
    const stopRecording = useCallback(() => {
      recognitionRef.current?.stop();
      recognitionRef.current = null;

      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (audioContextRef.current) {
        void audioContextRef.current.close();
        audioContextRef.current = null;
      }

      setIsRecording(false);
      setAudioData(new Array(5).fill(0));
    }, []);

    const startRecording = useCallback(async () => {
      /**
       * Ses tanıma YOKSA kayıt hiç başlamaz.
       *
       * Orijinal bileşen bu durumda kullanıcının kutusuna sahte bir cümleyi
       * harf harf yazıyordu. Demo için yazılmış bir davranış; gerçek üründe
       * kullanıcının söylemediği bir metni yazıp göndermesine izin vermek olurdu.
       */
      const SpeechRecognition =
        (window as unknown as { SpeechRecognition?: new () => never; webkitSpeechRecognition?: new () => never })
          .SpeechRecognition ??
        (window as unknown as { webkitSpeechRecognition?: new () => never }).webkitSpeechRecognition;

      if (!SpeechRecognition || !navigator.mediaDevices?.getUserMedia) {
        console.warn("[PromptInput] Ses tanıma bu tarayıcıda yok; kayıt başlatılmadı.");
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        console.warn("[PromptInput] Mikrofon izni verilmedi.");
        return;
      }

      setIsSmoothResize(false);
      setExpanded(true);
      setIsRecording(true);
      streamRef.current = stream;

      // Görselleştirici
      const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioContextRef.current = audioCtx;

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      audioCtx.createMediaStreamSource(stream).connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const updateVisualizer = () => {
        analyser.getByteFrequencyData(dataArray);
        const bands = new Array(5).fill(0);
        const step = Math.floor(dataArray.length / 5);
        for (let i = 0; i < 5; i++) {
          let sum = 0;
          for (let j = 0; j < step; j++) sum += dataArray[i * step + j];
          bands[i] = sum / step / 255;
        }
        setAudioData(bands);
        rafRef.current = requestAnimationFrame(updateVisualizer);
      };
      updateVisualizer();

      // Ses tanıma
      const recognition = new (SpeechRecognition as unknown as new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: (event: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      })();

      recognition.continuous = true;
      recognition.interimResults = true;
      // Uygulama Türkçe; varsayılan tarayıcı dili İngilizce olabiliyor.
      recognition.lang = "tr-TR";

      let baseline = valueRef.current;

      recognition.onresult = (event) => {
        let interim = "";
        let final = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) final += result[0].transcript;
          else interim += result[0].transcript;
        }

        if (final) baseline += (baseline ? " " : "") + final;
        handleValueChange((baseline + (interim ? " " + interim : "")).trim());
      };

      recognition.onerror = stopRecording;
      recognition.onend = stopRecording;

      recognitionRef.current = recognition;
      recognition.start();
    }, [handleValueChange, stopRecording]);

    // Kayıt sürerken metin alanını en alta sabitle
    useEffect(() => {
      if (isRecording && textareaRef.current) {
        textareaRef.current.scrollTop = textareaRef.current.scrollHeight;
      }
    }, [value, isRecording]);

    // Sökülürken mikrofonu ve blob URL'lerini bırak
    useEffect(() => {
      return () => {
        stopRecording();
        attachments.forEach((a) => URL.revokeObjectURL(a.url));
      };
    }, [stopRecording, attachments]);

    useEffect(() => {
      if (!isOpen || isRecording) return;

      const timer = setTimeout(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }, 50);

      return () => clearTimeout(timer);
    }, [isOpen, isRecording]);

    // Yüksekliği YALNIZCA metin değişince güncelle; ek eklemek buraya dokunmaz.
    useEffect(() => {
      const el = textareaRef.current;
      if (!el) return;

      const currentHeight = el.style.height;
      el.style.transition = "none";
      el.style.height = "0px";
      const scrollHeight = el.scrollHeight;
      el.style.height = currentHeight;
      void el.offsetHeight;
      el.style.transition = "";

      const newHeight = Math.max(68, Math.min(scrollHeight, 160));
      el.style.height = `${newHeight}px`;

      setTextareaHeight(newHeight);
      setIsScrolling(scrollHeight > 160);

      setTimeout(updateFades, 0);
    }, [value, isOpen]);

    useEffect(() => {
      if (!isModelSelectOpen) return;

      const handleOutsideClick = (e: MouseEvent) => {
        if (internalContainerRef.current && !internalContainerRef.current.contains(e.target as Node)) {
          setIsModelSelectOpen(false);
        }
      };

      document.addEventListener("mousedown", handleOutsideClick);
      return () => document.removeEventListener("mousedown", handleOutsideClick);
    }, [isModelSelectOpen]);

    const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
      if (internalContainerRef.current?.contains(e.relatedTarget as Node)) return;
      if (value.trim() === "" && !hasAttachments && !isRecording) {
        setIsSmoothResize(false);
        setExpanded(false);
        setIsModelSelectOpen(false);
      }
    };

    const handleSubmit = () => {
      if (value.trim() === "" && !hasAttachments) return;

      setIsSmoothResize(false);
      onSubmit?.(value, {
        model: selectedModel,
        effort: efforts[effortIndex],
        attachments: attachments.map((a) => a.file),
      });

      handleValueChange("");
      attachments.forEach((a) => URL.revokeObjectURL(a.url));
      setAttachments([]);
      setExpanded(false);
      setIsModelSelectOpen(false);
    };

    const cycleEffort = (e: React.MouseEvent) => {
      e.stopPropagation();
      setEffortIndex((prev) => (prev + 1) % efforts.length);
    };

    const openFileChooser = (e: React.MouseEvent) => {
      e.stopPropagation();
      fileInputRef.current?.click();
    };

    const addAttachment = (file: File, url: string, width: number, height: number) => {
      const id = `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`;
      setAttachments((prev) => [...prev, { id, file, url, name: file.name, width, height }]);
    };

    const handleFilesChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/"));
      e.target.value = "";

      if (files.length === 0) return;

      const room = Math.max(0, maxAttachments - attachments.length);
      const accepted = files.slice(0, room);

      if (!isOpen) {
        setIsSmoothResize(false);
        setExpanded(true);
      } else {
        setIsSmoothResize(true);
      }

      for (const file of accepted) {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => addAttachment(file, url, img.naturalWidth, img.naturalHeight);
        img.onerror = () => addAttachment(file, url, 800, 600);
        img.src = url;
      }
    };

    const removeAttachment = (id: string) => {
      setIsSmoothResize(true);
      setAttachments((prev) => {
        const target = prev.find((a) => a.id === id);
        if (target) URL.revokeObjectURL(target.url);
        return prev.filter((a) => a.id !== id);
      });
      thumbRefs.current.delete(id);
    };

    const showArrow = hasValue && !isRecording;
    const showStop = isRecording;
    const showMic = !hasValue && !isRecording;

    const onActionButtonClick = (e: React.MouseEvent) => {
      e.preventDefault();
      if (isRecording) stopRecording();
      else if (hasValue) handleSubmit();
      else void startRecording();
    };

    return (
      <>
        <div
          ref={(node) => {
            if (typeof ref === "function") ref(node);
            else if (ref) ref.current = node;
            internalContainerRef.current = node;
          }}
          onBlur={handleBlur}
          className={cn("relative flex w-full flex-col", className)}
          style={{
            maxWidth: isOpen ? 480 : 320,
            transition: isSmoothResize
              ? "max-width 0.15s ease-out"
              : "max-width 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)",
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFilesChosen}
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
          />

          {/* Ek sekmesi — kutunun arkasından yukarı kayar */}
          <div
            aria-hidden={!hasAttachments}
            style={{
              height: hasAttachments && isOpen ? 68 : 0,
              transition: isSmoothResize
                ? "height 0.15s ease-out"
                : "height 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)",
            }}
            className="relative z-0 w-full overflow-hidden"
          >
            <div
              style={{
                position: "absolute",
                bottom: -8,
                left: 20,
                right: 20,
                height: 68,
                transform: hasAttachments && isOpen ? "translateY(0)" : "translateY(100%)",
                opacity: hasAttachments && isOpen ? 1 : 0,
                transition: isSmoothResize
                  ? "transform 0.15s ease-out, opacity 0.15s ease-out"
                  : "transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 0.3s ease-out",
              }}
              className="border-border bg-surface-muted scrollbar-thin flex items-start gap-2 overflow-x-auto rounded-t-2xl border border-b-0 px-2 pb-1 pt-2"
            >
              {attachments.map((attachment, index) => (
                <AttachmentThumb
                  key={attachment.id}
                  attachment={attachment}
                  index={index}
                  onRemove={removeAttachment}
                  onOpen={(a, rect) => setActiveAttachment({ attachment: a, rect })}
                  registerRef={(id, el) => thumbRefs.current.set(id, el)}
                />
              ))}
            </div>
          </div>

          {/* Ana kart */}
          <div
            onMouseDown={(e) => {
              const isTextarea = e.target === textareaRef.current;
              if (isOpen && !isTextarea && !isRecording) {
                e.preventDefault();
                textareaRef.current?.focus();
              }
            }}
            style={{
              borderRadius: 24,
              height: isOpen ? containerHeight : 48,
              transition: isSmoothResize ? SMOOTH_HEIGHT_TRANSITION : SPRING_TRANSITION,
              overflow: isOpen ? "visible" : "hidden",
            }}
            className={cn(
              "border-border bg-surface focus-within:border-brand/40 focus-within:ring-brand/20 hover:border-border/80 relative z-10 w-full border shadow-sm focus-within:ring-1",
              isOpen ? "cursor-text" : "cursor-default",
            )}
          >
            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => handleValueChange(e.target.value)}
              onScroll={updateFades}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
                if (e.key === "Escape" && value.trim() === "" && !hasAttachments) {
                  setIsSmoothResize(false);
                  setExpanded(false);
                  setIsModelSelectOpen(false);
                }
              }}
              placeholder={placeholder}
              aria-label="Mesajınız"
              disabled={isRecording}
              style={{
                transition: isSmoothResize
                  ? "height 0.15s ease-out"
                  : "opacity 0.3s ease-out, transform 0.3s ease-out, height 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)",
              }}
              className={cn(
                "scrollbar-thin text-foreground placeholder:text-muted absolute inset-x-0 top-0 z-[1] w-full resize-none bg-transparent py-3.5 pl-4 pr-12 text-sm leading-[22px] outline-none placeholder:font-medium",
                isOpen ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none -translate-y-1 scale-95 opacity-0",
                isScrolling ? "overflow-y-auto" : "overflow-y-hidden",
                isRecording && "pointer-events-none",
              )}
            />

            <div
              ref={topFadeRef}
              className="from-surface via-surface/90 pointer-events-none absolute left-4 right-12 top-0 z-[2] h-8 bg-gradient-to-b to-transparent"
            />
            <div
              ref={bottomFadeRef}
              className="from-surface via-surface/90 pointer-events-none absolute left-4 right-12 z-[2] h-8 bg-gradient-to-t to-transparent"
              style={{
                opacity: 0,
                top: `${textareaHeight - 32}px`,
                transition: isSmoothResize ? "top 0.15s ease-out" : "top 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)",
              }}
            />

            <button
              type="button"
              onClick={expand}
              style={{ transition: isSmoothResize ? "none" : "all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)" }}
              className={cn(
                "text-muted absolute inset-x-0 top-0 z-[1] cursor-text py-[15px] pl-4 pr-12 text-left text-sm font-medium leading-[17px] outline-none",
                !isOpen ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none translate-y-1 scale-105 opacity-0",
              )}
              aria-label="Yazmaya başla"
            >
              {placeholder}
            </button>

            {/* Alt eylemler — kayıt sırasında görselleştiriciye yer açmak için gizlenir */}
            <div
              className={cn(
                "absolute bottom-2 left-3 right-12 z-[10] flex items-center gap-0 transition-all duration-300 ease-[cubic-bezier(0.175,0.885,0.32,1.275)]",
                isOpen && !isRecording
                  ? "pointer-events-auto translate-y-0 opacity-100 blur-0"
                  : "pointer-events-none translate-y-2 opacity-0 blur-sm",
              )}
            >
              <div className="relative">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsModelSelectOpen((prev) => !prev);
                  }}
                  className={cn(
                    "group text-foreground/50 hover:bg-surface-muted hover:text-foreground flex cursor-default items-center gap-1 rounded-full px-2 py-1 outline-none transition-all duration-200",
                    isModelSelectOpen && "bg-surface-muted text-foreground",
                  )}
                  aria-label={`Mod seç. Şu an: ${selectedModel}`}
                >
                  <ModelIcon
                    index={models.indexOf(selectedModel)}
                    className="size-3.5 opacity-70 transition-opacity group-hover:opacity-100"
                  />
                  <span className="select-none text-xs font-semibold transition-colors">
                    <MorphingText text={selectedModel} />
                  </span>
                </button>

                <div
                  style={{ transformOrigin: "bottom left" }}
                  onMouseLeave={() => {
                    setHoverStyle((prev) => ({
                      ...prev,
                      opacity: 0,
                      transform: prev.transform.replace("scale(1)", "scale(0.95)"),
                      transition: "opacity 0.2s ease-in, transform 0.2s ease-out",
                    }));
                  }}
                  className={cn(
                    "border-border bg-surface/95 absolute bottom-full left-0 z-50 mb-2.5 flex w-44 cursor-default flex-col gap-0.5 rounded-2xl border p-1 shadow-xl backdrop-blur-md transition-all duration-500",
                    isModelSelectOpen
                      ? "pointer-events-auto translate-y-0 scale-100 opacity-100 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
                      : "pointer-events-none translate-y-3 scale-95 opacity-0 ease-[cubic-bezier(0.175,0.885,0.32,1.275)]",
                  )}
                >
                  <div className="relative flex flex-col gap-0.5">
                    <div style={hoverStyle} className="bg-surface-muted pointer-events-none absolute inset-x-0 top-0 -z-10 h-8 rounded-xl" />
                    {models.map((model, idx) => (
                      <button
                        key={model}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => {
                          setHoverStyle((prev) => ({
                            opacity: 1,
                            transform: `translateY(${idx * 34}px) scale(1)`,
                            transition:
                              prev.opacity === 0
                                ? "opacity 0.15s ease-out"
                                : "transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 0.15s ease",
                          }));
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedModel(model);
                          setIsModelSelectOpen(false);
                        }}
                        className="group text-foreground/80 relative flex h-8 w-full cursor-default items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs font-medium outline-none active:scale-[0.98]"
                      >
                        <span className="flex items-center gap-2">
                          <ModelIcon index={idx} className="size-3.5 opacity-85 transition-opacity group-hover:opacity-100" />
                          {model}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={cycleEffort}
                className="group text-foreground/50 hover:bg-surface-muted hover:text-foreground flex cursor-default items-center gap-1 rounded-full px-2 py-1 outline-none transition-all duration-200"
                aria-label={`Derinlik: ${efforts[effortIndex]}`}
              >
                <DynamicBarsIcon level={efforts[effortIndex]} levels={efforts} />
                <span className="select-none text-xs font-semibold transition-colors">
                  <MorphingText text={efforts[effortIndex]} />
                </span>
              </button>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={openFileChooser}
                disabled={attachments.length >= maxAttachments}
                className="text-foreground/50 hover:bg-surface-muted hover:text-foreground ml-auto flex size-7 cursor-default items-center justify-center rounded-full outline-none transition-all duration-200 disabled:pointer-events-none disabled:opacity-40"
                aria-label="Görsel ekle"
              >
                <PlusIcon />
              </button>
            </div>

            {/* Ses dalgası — mikrofon düğmesinin soluna hizalı */}
            <div
              className={cn(
                "absolute bottom-2 right-12 z-[10] flex h-8 items-center justify-end gap-[3px] transition-all duration-500 ease-[cubic-bezier(0.175,0.885,0.32,1.275)]",
                isRecording ? "w-16 translate-x-0 opacity-100" : "pointer-events-none w-0 translate-x-4 opacity-0",
              )}
            >
              {audioData.map((val, i) => (
                <div
                  key={i}
                  className="bg-brand w-1 rounded-full transition-[height] duration-75 ease-out"
                  style={{ height: `${Math.max(4, val * 24)}px` }}
                />
              ))}
            </div>

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={onActionButtonClick}
              aria-label={showArrow ? "Gönder" : showStop ? "Kaydı durdur" : "Sesle yaz"}
              style={{ borderRadius: 9999 }}
              className="bg-brand text-brand-foreground focus-visible:ring-brand absolute bottom-2 right-2 z-[10] flex h-8 w-8 cursor-default items-center justify-center outline-none transition-all duration-300 hover:opacity-90 focus-visible:ring-2"
            >
              <span className="relative flex h-full w-full items-center justify-center">
                <span
                  className={cn(
                    "absolute inset-0 flex items-center justify-center transition-all duration-300 ease-[cubic-bezier(0.175,0.885,0.32,1.275)]",
                    showArrow ? "rotate-0 scale-100 opacity-100 blur-none" : "pointer-events-none rotate-45 scale-50 opacity-0 blur-[1px]",
                  )}
                >
                  <ArrowUpIcon />
                </span>
                <span
                  className={cn(
                    "absolute inset-0 flex items-center justify-center transition-all duration-300 ease-[cubic-bezier(0.175,0.885,0.32,1.275)]",
                    showMic ? "rotate-0 scale-100 opacity-100 blur-none" : "pointer-events-none -rotate-45 scale-50 opacity-0 blur-[1px]",
                  )}
                >
                  <MicIcon />
                </span>
                <span
                  className={cn(
                    "absolute inset-0 flex items-center justify-center transition-all duration-300 ease-[cubic-bezier(0.175,0.885,0.32,1.275)]",
                    showStop ? "rotate-0 scale-100 opacity-100 blur-none" : "pointer-events-none rotate-45 scale-50 opacity-0 blur-[1px]",
                  )}
                >
                  <StopIcon />
                </span>
              </span>
            </button>
          </div>
        </div>

        {activeAttachment && (
          <AttachmentGalleryModal
            attachment={activeAttachment.attachment}
            originRect={activeAttachment.rect}
            onClose={() => setActiveAttachment(null)}
          />
        )}
      </>
    );
  },
);

PromptInput.displayName = "PromptInput";

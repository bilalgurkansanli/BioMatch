import { Logo } from "@/components/brand/Logo";
import type { ChatProgressPhase } from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * "Yazıyor" göstergesi
 * ---------------------------------------------------------------------------
 * Yalnızca üç zıplayan nokta vardı. Sorun şu: bir tavsiye turu 20-40 saniye
 * sürebiliyor ve o süre boyunca hareketsiz üç nokta, kullanıcıya "takıldı mı?"
 * dedirtiyor.
 *
 * Aşama metinleri o boşluğu dolduruyor. Metinler artık SUNUCUDAN geliyor
 * (bkz. types/chat.ts, `ChatProgressPhase`) — bileşen kendi zamanlayıcısıyla
 * ilerletmiyor.
 *
 * ÖNCEKİ HÂLİ NEDEN YETMİYORDU: aşamalar burada `setTimeout` ile
 * değiştiriliyordu, yani ekrandaki ilerleme sunucuda olan bitenle ilgisizdi.
 * Hızlı biten bir tur, kullanıcı hiç görmeden üç aşamayı da atlıyordu; takılan
 * bir tur ise son aşamada durup sonsuza kadar "Analiz ediliyor" diyordu.
 * Uydurulmuş bir kesinlik, kesinlik yokluğundan kötüdür.
 *
 * SUNUCU SESSİZ KALIRSA metin de değişmez ve bu doğru davranış: yalnızca bir
 * model çağrısından oluşan turlarda (soru yanıtlama) gerçekten tek bir aşama
 * var, üç tane varmış gibi göstermek kullanıcıya bilgi değil dekor olurdu.
 * ---------------------------------------------------------------------------
 */

interface TypingIndicatorProps {
  /** Sunucunun bildirdiği son aşama. */
  phase: ChatProgressPhase;
}

/**
 * Aşamaların kullanıcıya görünen karşılıkları.
 *
 * METİN BURADA, SUNUCUDA DEĞİL. Tel üzerinde yalnızca anahtar taşınıyor; ifadeyi
 * değiştirmek için sunucuya dokunmak gerekmiyor ve arayüz metni tek bir yerde
 * duruyor.
 *
 * Hiçbiri KAYNAK ADI ANMIYOR — ne hangi sitenin okunduğu ne hangi servisin
 * kullanıldığı. Kullanıcının kararına katkısı olmayan, üstelik altyapı
 * değiştiğinde sessizce yanlışa dönecek bir ayrıntı.
 */
const PHASE_LABELS: Record<ChatProgressPhase, string> = {
  thinking: "Düşünüyor",
  searching: "Araştırılıyor",
  comparing: "Karşılaştırılıyor",
};

export function TypingIndicator({ phase }: TypingIndicatorProps) {
  return (
    <div className="flex items-start gap-3">
      {/* Asistan avatarıyla aynı işaret; gösterge de asistanın konuşması. */}
      <Logo size={32} className="mt-0.5 shrink-0 rounded-full" />

      <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-border bg-surface px-4 py-3">
        {/*
          Ekran okuyucuya SABİT bir metin gidiyor, değişen aşama adı değil.
          Her aşama değişiminde konuşmanın kesilip "Araştırılıyor" duyurulması,
          ekran okuyucu kullanan biri için kesintiden başka bir şey değil.
        */}
        <span className="sr-only">Asistan yanıt hazırlıyor</span>

        <span
          /**
           * `key` aşamanın kendisi: React elemanı değiştirince giriş animasyonu
           * yeniden çalışıyor, yeni metin belirerek geliyor.
           */
          key={phase}
          aria-hidden
          className="animate-message-in text-sm text-muted"
        >
          {PHASE_LABELS[phase]}
        </span>

        <span className="flex items-center gap-1" aria-hidden>
          {[0, 1, 2].map((index) => (
            <span
              key={index}
              className="animate-typing-dot size-1.5 rounded-full bg-muted"
              // Noktaların dalga hâlinde hareket etmesi için kademeli gecikme.
              style={{ animationDelay: `${index * 0.16}s` }}
            />
          ))}
        </span>
      </div>
    </div>
  );
}

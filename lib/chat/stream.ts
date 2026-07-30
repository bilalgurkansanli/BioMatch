import type {
  ChatProgressPhase,
  ChatResponseBody,
  ChatStreamEvent,
} from "@/types/chat";

/**
 * ---------------------------------------------------------------------------
 * Sohbet turunun akış olarak yayınlanması
 * ---------------------------------------------------------------------------
 * Turun İŞİ değişmiyor; yalnızca sonucu tek parça hâlinde en sonda vermek
 * yerine, ilerledikçe yayınlıyoruz.
 *
 * Sözleşme types/chat.ts içinde (`ChatStreamEvent`): satır başına bir JSON
 * nesnesi, sonda tek bir `done` ya da `error`.
 *
 * BU DOSYA TURU BİLMİYOR. Aşamaların ne zaman yayınlanacağına çağıran taraf
 * karar veriyor (bkz. app/api/chat/route.ts); burada yalnızca taşıma katmanı
 * var. Ayrım sayesinde orkestrasyon kodu akışın nasıl kodlandığıyla, bu dosya
 * da sohbetin nasıl işlediğiyle ilgilenmek zorunda kalmıyor.
 *
 * PROTOKOLÜN İKİ YARISI DA BURADA: yazan taraf (`streamChatTurn`, sunucu) ve
 * okuyan taraf (`readChatStream`, tarayıcı). Ayrı dosyalara konsaydı satır
 * biçimine yapılan bir değişiklik iki yerden birinde unutulabilirdi — ve bu tür
 * bir uyumsuzluk derleme zamanında değil, ancak canlı bir turda görünür.
 * Yalnızca tipleri içe aktardığı için istemci paketine sızan bir sunucu
 * bağımlılığı yok.
 * ---------------------------------------------------------------------------
 */

/**
 * NDJSON. `application/json` DEĞİL: gövde tek bir JSON belgesi değil, arka
 * arkaya gelen bağımsız satırlar. Yanlış tip vermek, araya giren bir vekilin
 * ya da tarayıcı geliştirici araçlarının gövdeyi tek belge sanıp beklemesi
 * demek olurdu.
 */
export const CHAT_STREAM_CONTENT_TYPE = "application/x-ndjson";

/** Turun ilerleyişini bildiren kanca. Çağırmak zorunlu değil. */
export type EmitProgress = (phase: ChatProgressPhase) => void;

/**
 * Turu yürütür ve sonucunu akış olarak döndürür.
 *
 * @param run Turun kendisi. `emit` ile aşama bildirir, sonunda yanıt gövdesini
 *   döndürür. Fırlatırsa `error` olayına çevrilir.
 */
export function streamChatTurn(
  run: (emit: EmitProgress) => Promise<ChatResponseBody>,
): Response {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      /**
       * Karşı taraf hâlâ dinliyor mu?
       *
       * Kullanıcı sekmeyi kapattığında ya da isteği iptal ettiğinde
       * `enqueue` fırlatıyor. Bayrak olmadan bu, turun geri kalanını da
       * götürürdü: oysa tur burada bitmemeli — mesaj ve durum yazılması
       * gereken kayıtlar var (bkz. route.ts, 8. adım). Dinleyen kimse yoksa
       * yazmayı bırakıyoruz, çalışmayı bırakmıyoruz.
       */
      let listening = true;

      const write = (event: ChatStreamEvent) => {
        if (!listening) return;

        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          listening = false;
        }
      };

      try {
        const body = await run((phase) => write({ type: "progress", phase }));
        write({ type: "done", body });
      } catch (cause) {
        /**
         * Turun kendi içindeki her katmanın yedeği var (bkz. lib/chat/models.ts);
         * buraya düşen hata o yedeklerin de tutmadığı, beklenmeyen bir arıza.
         * Kullanıcıya giden metin akış öncesindeki 500 yanıtının AYNISI —
         * taşıma biçimi değişti, kullanıcının okuduğu şey değişmedi.
         */
        console.error("[chat/stream] Tur tamamlanamadı.", cause);

        write({
          type: "error",
          error: "Asistan şu an yanıt veremiyor. Lütfen tekrar deneyin.",
        });
      } finally {
        listening = false;

        // Karşı taraf gittiyse kapatma da fırlatabilir; turun sonucunu
        // değiştirmeyen bir gürültü.
        try {
          controller.close();
        } catch {
          /* akış zaten kapalı */
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": `${CHAT_STREAM_CONTENT_TYPE}; charset=utf-8`,
      /**
       * `no-transform` ŞART, `no-store`un yanında süs değil: araya giren
       * vekiller ve içerik ağları sıkıştırma/dönüştürme yaparken gövdeyi
       * TAMPONLAYABİLİYOR. Tamponlanan bir akış, akış olmaktan çıkıp en sonda
       * tek parça gelen bir yanıta dönüşür — yani bu işin tamamı sessizce
       * boşa gider.
       */
      "cache-control": "no-store, no-transform",
      /**
       * Nginx tabanlı vekiller için aynı şeyin ikinci söylenişi. Bizim
       * kurulumumuzda gerekmiyor ama gömülü kullanımda (bkz. app/embed) araya
       * kimin girdiğini bilmiyoruz ve tek satırlık bir başlık, teşhisi zor bir
       * "üretimde akmıyor" hatasından ucuz.
       */
      "x-accel-buffering": "no",
    },
  });
}

/**
 * ---------------------------------------------------------------------------
 * Okuyan taraf
 * ---------------------------------------------------------------------------
 * Akışı satır satır çözer, aşamaları bildirir ve turun sonucunu döndürür.
 *
 * @param onProgress Her `progress` olayında çağrılır.
 * @throws Sunucu `error` yayınlarsa onun metniyle; terminal olay hiç gelmezse
 *   "yarıda kesildi" ile. İkisi de arayüzde aynı yere düşüyor (hata + "tekrar
 *   dene"), ama metinleri farklı: biri sunucunun açıklaması, diğeri bağlantının
 *   koptuğunu söylüyor ve kullanıcı için ikisi farklı şeyler.
 */
export async function readChatStream(
  response: Response,
  onProgress: (phase: ChatProgressPhase) => void,
): Promise<ChatResponseBody> {
  if (!response.body) {
    throw new Error("Asistanın yanıtı okunamadı. Lütfen tekrar deneyin.");
  }

  const reader = response.body
    .pipeThrough(new TextDecoderStream())
    .getReader();

  let buffer = "";
  let result: ChatResponseBody | null = null;

  /**
   * Tek satırı çözer; `done` olayının gövdesini DÖNDÜRÜR, kendisi atama
   * yapmaz.
   *
   * Sonucu doğrudan `result`a yazmak daha kısa olurdu ama TypeScript'in akış
   * çözümlemesi iç fonksiyondaki atamayı görmez: `result` aşağıdaki kontrolde
   * `null` olarak daralır ve dönüş `never` sayılır. Değeri geri vermek bu
   * tuzağı tamamen atlıyor.
   */
  const consume = (line: string): ChatResponseBody | null => {
    if (line.trim().length === 0) return null;

    const event = JSON.parse(line) as ChatStreamEvent;

    if (event.type === "progress") {
      onProgress(event.phase);
      return null;
    }

    if (event.type === "error") throw new Error(event.error);

    return event.body;
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += value;

    /**
     * Parça sınırı satır sınırıyla ÖRTÜŞMEK ZORUNDA DEĞİL: tek bir okuma iki
     * buçuk olay getirebilir. Son parça tamamlanana kadar tamponda bekler;
     * yoksa yarım bir JSON çözülmeye çalışılır ve tur sağlamken hata verir.
     */
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) result = consume(line) ?? result;
  }

  /**
   * Kapanışta tamponda kalan varsa o da işlenir. Sunucu her olayı satır sonuyla
   * bitiriyor, yani normalde burada bir şey kalmaz; ama son satırın sonundaki
   * karakteri kırpan bir aracı, sağlam gelmiş bir yanıtı "yarıda kesildi"
   * hatasına çevirebilirdi.
   */
  result = consume(buffer) ?? result;

  if (!result) {
    throw new Error("Asistanın yanıtı yarıda kesildi. Lütfen tekrar deneyin.");
  }

  return result;
}

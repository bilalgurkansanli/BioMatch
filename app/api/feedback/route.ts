import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/supabase/server";

/**
 * ---------------------------------------------------------------------------
 * POST /api/feedback — kullanıcı geri bildirimi
 * ---------------------------------------------------------------------------
 * İki kapı var ve ikisi de SUNUCUDA:
 *
 *   1. GİRİŞ ZORUNLU — misafir gönderemez. Arayüz düğmeyi zaten gizliyor ama
 *      o yalnızca gösterim; `curl` ile atılan isteği bağlayan tek şey burası.
 *   2. GÜNDE 3 — sayaç ayrı bir tabloda değil, atılmış geri bildirimlerin
 *      KENDİSİNDE. Ayrı sayaç tutmak iki kaydın ayrışabildiği bir durum
 *      yaratırdı (satır silinir, sayaç kalır); satırları saymak her zaman
 *      doğru cevabı veriyor.
 *
 * Hız sınırı ayrıca kurulmadı: günlük 3'lük sınır zaten hem kötüye kullanımı
 * hem de veritabanı yükünü kapatıyor.
 * ---------------------------------------------------------------------------
 */

export const runtime = "nodejs";

/** Kullanıcı başına günlük geri bildirim hakkı. */
export const FEEDBACK_DAILY_LIMIT = 3;

/**
 * Mesajın azami uzunluğu.
 *
 * Sohbet mesajlarından (200/500) uzun, çünkü geri bildirim doğası gereği
 * anlatı: "şu ekranda şunu yaptım, şöyle oldu". Kısa tutmak kullanıcıyı
 * asıl anlatmak istediği şeyi kırpmaya zorlardı.
 */
const MAX_MESSAGE_CHARS = 1000;

const RequestSchema = z.object({
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
  /** Hangi sohbetteyken yazıldığı — bağlam için, zorunlu değil. */
  sessionId: z.string().uuid().nullable().optional(),
});

/** Bugünün başlangıcı (UTC) — günlük sayacın penceresi. */
function startOfToday(): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.json(
      { error: "Geri bildirim göndermek için giriş yapman gerekiyor." },
      { status: 401 },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON gövdesi." }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(payload);

  if (!parsed.success) {
    const tooLong =
      typeof (payload as { message?: unknown })?.message === "string" &&
      (payload as { message: string }).message.trim().length > MAX_MESSAGE_CHARS;

    return NextResponse.json(
      {
        error: tooLong
          ? `Mesajın çok uzun. En fazla ${MAX_MESSAGE_CHARS} karakter yazabilirsin.`
          : "Geri bildirim boş olamaz.",
      },
      { status: 400 },
    );
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { error: "Geri bildirim şu an kaydedilemiyor. Daha sonra tekrar dener misin?" },
      { status: 503 },
    );
  }

  try {
    const { prisma } = await import("@/lib/prisma");

    /**
     * Sınır kontrolü YAZMADAN ÖNCE. Sonra yapılsaydı dördüncü kayıt önce
     * yazılır, sonra reddedilirdi — kullanıcıya "gönderilmedi" derken satır
     * veritabanında dururdu.
     */
    const today = await prisma.feedback.count({
      where: { userId: user.id, createdAt: { gte: startOfToday() } },
    });

    if (today >= FEEDBACK_DAILY_LIMIT) {
      return NextResponse.json(
        {
          error:
            `Günde en fazla ${FEEDBACK_DAILY_LIMIT} geri bildirim ` +
            `gönderebilirsin. Yarın tekrar yazabilirsin.`,
        },
        { status: 429 },
      );
    }

    await prisma.feedback.create({
      data: {
        userId: user.id,
        sessionId: parsed.data.sessionId ?? null,
        message: parsed.data.message,
      },
    });

    return NextResponse.json({
      ok: true,
      remaining: FEEDBACK_DAILY_LIMIT - today - 1,
    });
  } catch (cause) {
    console.error("[feedback] Kaydedilemedi.", cause);

    return NextResponse.json(
      { error: "Geri bildirim kaydedilemedi. Lütfen tekrar deneyin." },
      { status: 500 },
    );
  }
}

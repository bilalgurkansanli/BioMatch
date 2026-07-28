"use client";

import { useCallback, useEffect, useState } from "react";

import type { SessionSummary } from "@/lib/chat/session-store";

/**
 * ---------------------------------------------------------------------------
 * Sohbet geçmişi — tarayıcı tarafı
 * ---------------------------------------------------------------------------
 * Oturumlar ANONİM: veritabanında `userId` boş. Dolayısıyla sunucu "bu
 * kullanıcının sohbetleri" diye bir sorgu yapamaz. Bunun yerine tarayıcı kendi
 * açtığı oturumların kimliklerini `localStorage`'da tutar ve sunucudan yalnızca
 * o kimliklerin özetini ister.
 *
 * Bunun doğrudan sonucu: geçmiş CİHAZA bağlıdır. Başka tarayıcıda ya da gizli
 * pencerede görünmez. Giriş özelliği eklendiğinde liste sunucudan `userId` ile
 * gelmeli; o zaman bu dosya sadeleşir.
 * ---------------------------------------------------------------------------
 */

const STORAGE_KEY = "biomatch.sessions";

/**
 * Saklanan en fazla oturum.
 *
 * Liste sınırsız büyürse hem `localStorage` şişer hem de her açılışta uzun bir
 * sorgu atılır. En yeniler tutulur.
 */
const MAX_STORED = 50;

function readIds(): string[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    // Bozuk kayıt geçmişi kaybettirir ama uygulamayı kırmamalı.
    return [];
  }
}

function writeIds(ids: string[]): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(ids.slice(0, MAX_STORED)),
    );
  } catch {
    // Kota dolu ya da depolama kapalı — geçmiş çalışmaz, sohbet çalışır.
  }
}

/**
 * Kimliklerin özetlerini sunucudan çeker.
 *
 * React'ten bağımsız tutuluyor: kanca bunu hem ilk yüklemede (efekt) hem de
 * her turdan sonra (olay işleyici) çağırıyor, ikisinde de aynı davranış.
 */
async function fetchSummaries(ids: string[]): Promise<SessionSummary[] | null> {
  try {
    const response = await fetch(`/api/sessions?ids=${ids.join(",")}`);
    if (!response.ok) return null;

    const data = (await response.json()) as { sessions: SessionSummary[] };

    /**
     * Sunucuda bulunamayan kimlikler listeden düşer — silinmiş oturumlar
     * geçmişte hayalet satır olarak durmasın.
     */
    const alive = new Set(data.sessions.map((session) => session.id));
    const pruned = ids.filter((id) => alive.has(id));
    if (pruned.length !== ids.length) writeIds(pruned);

    return data.sessions;
  } catch {
    // Ağ hatası: çağıran taraf eldeki listeyi korusun.
    return null;
  }
}

export function useSessionHistory() {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);

  /**
   * İlk yükleme.
   *
   * Kimlik yoksa hiç `setState` çağrılmaz — başlangıç durumu zaten boş liste.
   * Efekt içinde senkron `setState` cascading render'a yol açıyor (React
   * uyarısı); tek `setSessions` çağrısı `await`'ten SONRA.
   */
  useEffect(() => {
    const ids = readIds();
    if (ids.length === 0) return;

    let cancelled = false;

    void fetchSummaries(ids).then((result) => {
      if (!cancelled && result) setSessions(result);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  /** Sunucudan özetleri tazeler — olay işleyicilerden çağrılır. */
  const refresh = useCallback(async () => {
    const ids = readIds();
    if (ids.length === 0) {
      setSessions([]);
      return;
    }

    const result = await fetchSummaries(ids);
    if (result) setSessions(result);
  }, []);

  /** Yeni oturum kimliğini listenin başına ekler. */
  const remember = useCallback((id: string) => {
    const ids = readIds();
    if (ids[0] === id) return;

    writeIds([id, ...ids.filter((existing) => existing !== id)]);
  }, []);

  return { sessions, refresh, remember };
}

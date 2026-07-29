"use client";

import { useCallback, useEffect, useState } from "react";

import type { SessionSummary } from "@/lib/chat/session-store";

/**
 * ---------------------------------------------------------------------------
 * Sohbet geçmişi — tarayıcı tarafı
 * ---------------------------------------------------------------------------
 * Geçmiş YALNIZCA giriş yapmış kullanıcıya aittir ve sunucudan `userId` ile
 * gelir — yani cihaza değil hesaba bağlıdır. Misafirin geçmişi yoktur (açılış
 * ekranındaki vaat bu, bkz. components/chat/WelcomeGate.tsx) ve girişsiz
 * kullanıcı için hiç istek atılmaz.
 *
 * `localStorage` listesi neden hâlâ duruyor: kullanıcı giriş yapmadan ÖNCE bir
 * sohbet açmış olabilir. O oturum veritabanında sahipsizdir ve `userId`
 * sorgusuna düşmez; kimliği tarayıcıdan taşıyıp listeye katmasak, giriş yapan
 * kullanıcı az önceki sohbetini kaybederdi.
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

export function useSessionHistory(isSignedIn: boolean) {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  /**
   * Geçmiş OKUNAMADI mı?
   *
   * "Hiç sohbetin yok" ile "sohbetlerin okunamadı" ayrı şeyler ve ayrı
   * görünmeliler. İkisi aynı boş listeye düştüğü için bir şema uyumsuzluğu
   * VERİ KAYBI sanıldı (2026-07-29) — oysa 17 sohbet yerinde duruyordu.
   */
  const [failed, setFailed] = useState(false);

  /**
   * İlk yükleme.
   *
   * Girişsizken hiç istek atılmaz — misafirin geçmişi yok, sunucu da boş liste
   * dönerdi. Efekt içinde senkron `setState` cascading render'a yol açıyor
   * (React uyarısı); tek `setSessions` çağrısı `await`'ten SONRA.
   */
  useEffect(() => {
    if (!isSignedIn) return;

    let cancelled = false;

    void fetchSummaries(readIds()).then((result) => {
      if (cancelled) return;

      setFailed(result === null);
      if (result) setSessions(result);
    });

    return () => {
      cancelled = true;
    };
  }, [isSignedIn]);

  /** Sunucudan özetleri tazeler — olay işleyicilerden çağrılır. */
  const refresh = useCallback(async () => {
    if (!isSignedIn) return;

    const result = await fetchSummaries(readIds());

    setFailed(result === null);
    if (result) setSessions(result);
  }, [isSignedIn]);

  /** Yeni oturum kimliğini listenin başına ekler. */
  const remember = useCallback((id: string) => {
    const ids = readIds();
    if (ids[0] === id) return;

    writeIds([id, ...ids.filter((existing) => existing !== id)]);
  }, []);

  return { sessions, refresh, remember, failed };
}

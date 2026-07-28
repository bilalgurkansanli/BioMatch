"use client";

import { createBrowserClient } from "@supabase/ssr";

/**
 * ---------------------------------------------------------------------------
 * Supabase — tarayıcı istemcisi
 * ---------------------------------------------------------------------------
 * Yalnızca giriş akışını başlatmak için kullanılır (Google'a yönlendirme).
 * Veri okuma/yazma sunucu tarafında yapılır; tarayıcıya `anon` anahtardan
 * fazlası verilmez.
 * ---------------------------------------------------------------------------
 */

export function createSupabaseBrowserClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}

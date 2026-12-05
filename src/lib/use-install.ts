"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
export type Platform = "ios" | "android" | "desktop";

/*
 * `beforeinstallprompt` fires once per page load, often before React mounts,
 * so it is caught at module load and shared with every component.
 */
let deferred: BIP | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BIP;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    markInstalled();
    emit();
  });
}

let reported = false;
/** Tells the server this person has the home-screen app (once per page load). */
export function markInstalled() {
  if (reported) return;
  reported = true;
  void fetch("/api/v1/me/app-installed", { method: "POST" }).catch(() => {
    reported = false;
  });
}

export function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch points give it away.
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/i.test(ua) ? "android" : "desktop";
}

/** Platform, install state and the one-tap install prompt where the browser offers it. */
export function useInstall() {
  const [env, setEnv] = useState<{ platform: Platform; standalone: boolean } | null>(null);
  const canPrompt = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => deferred !== null,
    () => false,
  );

  useEffect(() => {
    const standalone = isStandalone();
    setEnv({ platform: detectPlatform(), standalone });
    if (standalone) markInstalled();
  }, []);

  const promptInstall = useCallback(async (): Promise<boolean> => {
    if (!deferred) return false;
    const e = deferred;
    deferred = null;
    emit();
    await e.prompt();
    const { outcome } = await e.userChoice;
    if (outcome === "accepted") markInstalled();
    return outcome === "accepted";
  }, []);

  return { ready: env !== null, platform: env?.platform ?? "desktop", standalone: env?.standalone ?? false, canPrompt, promptInstall };
}

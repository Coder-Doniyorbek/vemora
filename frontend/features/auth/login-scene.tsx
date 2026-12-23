"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n/client";
import type { LoginStage } from "./retro-scene";
import type { AuthResult } from "./retro-screen";

const EVENT = "vemora:auth";

/** Tell the scene how a sign-in ended: "ok" turns the room and the screen green, "fail" red. */
export function authSignal(result: AuthResult) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT, { detail: result }));
}

/**
 * Login scene: a 3D retro computer beside (on phones: above) the form. The form is usable at once; the 3D code is
 * fetched afterwards and fades in. Without WebGL the warm backdrop stays and nothing else changes.
 * The scene only learns how many characters were typed, never the text. Theme is forced dark inside it only.
 */
export function LoginScene({ children, caption }: { children: ReactNode; caption?: ReactNode }) {
  const { t } = useI18n();
  const text = t.auth.scene;
  const [shown, setShown] = useState<"loading" | "ready" | "none">("loading");
  const [result, setResult] = useState<AuthResult | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const scene = useRef<LoginStage | null>(null);

  useEffect(() => {
    let gone = false;
    const start = window.setTimeout(async () => {
      try {
        const { createStage } = await import("./retro-scene");
        if (gone || !host.current || !stage.current) return;
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const made = await createStage({ host: host.current, stage: stage.current, text, still, onReady: () => { if (!gone) setShown("ready"); } });
        if (gone) made.dispose(); else scene.current = made;
      } catch { if (!gone) setShown("none"); }
    }, 150);
    return () => { gone = true; window.clearTimeout(start); scene.current?.dispose(); scene.current = null; };
  }, [text]);

  useEffect(() => {
    let timer: number | undefined;
    const onAuth = (e: Event) => {
      const r = (e as CustomEvent<AuthResult>).detail;
      window.clearTimeout(timer); setResult(r); scene.current?.result(r);
      if (r === "fail") timer = window.setTimeout(() => setResult(null), 2400);
    };
    window.addEventListener(EVENT, onAuth);
    return () => { window.clearTimeout(timer); window.removeEventListener(EVENT, onAuth); };
  }, []);

  return (
    <div
      data-theme="dark"
      data-state={result ?? "idle"}
      onInputCapture={(e) => { const el = e.target; if (el instanceof HTMLInputElement) scene.current?.typing(el.value.length); }}
      className="dv-room relative isolate overflow-hidden rounded-[30px] border border-white/[0.06] bg-[#0b0707] text-fg shadow-[0_30px_80px_-30px_rgb(0_0_0/0.6)]"
    >
      <div className="absolute inset-x-0 top-0 -z-20 h-[345px] bg-[radial-gradient(60%_70%_at_45%_45%,rgb(190_80_25/0.28),transparent_75%)] lg:h-full lg:bg-[radial-gradient(45%_55%_at_27%_45%,rgb(190_80_25/0.28),transparent_75%)]" aria-hidden />
      <div ref={host} className={`dv-stage absolute inset-x-0 top-0 -z-10 h-[345px] transition-opacity duration-700 lg:h-full ${shown === "ready" ? "opacity-100" : "opacity-0"}`} aria-hidden />

      {/* the grid lets drags through to the computer behind it; only the card takes them back */}
      <div className="pointer-events-none grid grid-cols-1 lg:min-h-[640px] lg:grid-cols-[1fr_minmax(0,440px)]">
        <div className="relative">
          <div ref={stage} className={shown === "none" ? "h-[90px] lg:h-full" : "h-[300px] lg:h-full"} />
          <p className="sr-only" aria-live="polite">{result === "ok" ? text.welcome : result === "fail" ? text.fail : ""}</p>
          {shown === "ready" && (
            <a href="https://sketchfab.com/3d-models/retro-computer-f844c0357d284fd8baa1435e9ff31bb2" target="_blank" rel="noopener noreferrer" className="pointer-events-auto absolute right-5 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[10.5px] text-white/80 transition-colors hover:text-white lg:left-8 lg:right-auto lg:top-6">3D: “Retro computer” · Urpo · CC BY 4.0</a>
          )}
          {caption && <div className="absolute bottom-7 left-8 right-8 hidden lg:block">{caption}</div>}
        </div>
        <div className="flex items-center px-3 pb-4 sm:px-8 lg:py-10 lg:pl-0 lg:pr-9">
          <div className="dv-card pointer-events-auto w-full rounded-[26px] border bg-[#17110e]/95 px-6 py-7 sm:px-9 sm:py-8">{children}</div>
        </div>
      </div>
    </div>
  );
}

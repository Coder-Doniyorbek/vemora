"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n/client";

/** Fixed spots (no randomness: same markup on server and client). x/y in %, d = delay s, s = size px. */
const MOTES = [
  { x: 8, y: 22, d: 0, s: 3 }, { x: 18, y: 64, d: 1.4, s: 2 }, { x: 27, y: 38, d: 2.6, s: 4 }, { x: 34, y: 80, d: 0.8, s: 2 },
  { x: 44, y: 14, d: 3.1, s: 3 }, { x: 52, y: 58, d: 1.9, s: 2 }, { x: 61, y: 30, d: 0.3, s: 3 }, { x: 69, y: 86, d: 2.2, s: 2 },
  { x: 76, y: 10, d: 3.6, s: 2 }, { x: 84, y: 46, d: 1.1, s: 4 }, { x: 92, y: 72, d: 2.9, s: 2 }, { x: 13, y: 90, d: 3.4, s: 3 },
];
const EVENT = "vemora:auth";
const BOOT_MS = 2300;

/** Tell the screen how a sign-in ended: "ok" grants access, "fail" flashes a refusal. */
export function authSignal(result: "ok" | "fail") {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT, { detail: result }));
}

/** Loading bar share: an email that looks right is 45%, a filled password 45%, access granted fills the rest. */
export function progress(emailOk: boolean, emailTyped: boolean, passOk: boolean, granted: boolean): number {
  if (granted) return 100;
  return (emailOk ? 45 : emailTyped ? 15 : 0) + (passOk ? 45 : 0);
}

const isPassword = (el: HTMLInputElement) => el.type === "password" || el.autocomplete.includes("password");
const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const bar = (pct: number, w = 18) => "█".repeat(Math.round((pct / 100) * w)) + "░".repeat(w - Math.round((pct / 100) * w));

type State = "idle" | "fail" | "ok";
type Fields = { email: string; emailOk: boolean; dots: number; passOk: boolean };

/**
 * Login scene: a monitor in a dark room boots VEMORA OS when the page opens, then echoes the form as a console:
 * the email as the user line, the password as dots (only its length is read), and a loading bar that fills
 * as both are entered. A refused sign-in flashes red and glitches; a granted one fills the bar and greets you.
 * Theme is forced dark inside the scene only.
 */
export function BootScene({ children, caption }: { children: ReactNode; caption?: ReactNode }) {
  const { t } = useI18n();
  const B = t.auth.boot;
  const [on, setOn] = useState(false);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<State>("idle");
  const [f, setF] = useState<Fields>({ email: "", emailOk: false, dots: 0, passOk: false });
  const room = useRef<HTMLDivElement>(null);
  const failTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const a = window.setTimeout(() => setOn(true), 200);
    const b = window.setTimeout(() => setReady(true), 200 + BOOT_MS);
    const onAuth = (e: Event) => {
      window.clearTimeout(failTimer.current);
      setReady(true);
      if ((e as CustomEvent<"ok" | "fail">).detail === "ok") setState("ok");
      else { setState("fail"); failTimer.current = window.setTimeout(() => setState("idle"), 2200); }
    };
    window.addEventListener(EVENT, onAuth);
    return () => { window.clearTimeout(a); window.clearTimeout(b); window.clearTimeout(failTimer.current); window.removeEventListener(EVENT, onAuth); };
  }, []);

  function read() {
    const inputs = [...(room.current?.querySelectorAll("input") ?? [])];
    const email = inputs.find((i) => i.type === "email" || i.autocomplete === "email");
    const pass = inputs.find(isPassword);
    const need = pass && pass.minLength > 0 ? pass.minLength : 1;
    setF({ email: email?.value.trim() ?? "", emailOk: !!email && looksLikeEmail(email.value.trim()), dots: Math.min(pass?.value.length ?? 0, 16), passOk: !!pass && pass.value.length >= need });
    setReady(true);
    if (state === "ok") setState("idle");
  }

  const pct = progress(f.emailOk, f.email.length > 0, f.passOk, state === "ok");
  const boot = [B.l1, B.l2, B.l3];
  const line = (text: string, i: number): CSSProperties => ({ ["--n" as string]: text.length + 2, ["--d" as string]: `${0.35 + i * 0.6}s` });

  return (
    <div
      data-theme="dark"
      data-on={on ? "1" : "0"}
      data-state={state}
      ref={room}
      onInputCapture={read}
      onFocusCapture={read}
      className="dv-room relative isolate overflow-hidden rounded-[30px] border border-white/[0.06] bg-[#120f0c] text-fg shadow-[0_30px_80px_-30px_rgb(0_0_0/0.6)]"
    >
      <div className="bt-light pointer-events-none absolute inset-0 -z-10" aria-hidden />
      <div className="pointer-events-none absolute inset-0 -z-20 bg-[radial-gradient(60%_60%_at_85%_100%,rgb(122_78_45/0.2),transparent_70%)]" aria-hidden />
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
        {MOTES.map((m, i) => (
          <span key={i} className="dv-mote absolute rounded-full bg-[#ffd79a]" style={{ left: `${m.x}%`, top: `${m.y}%`, width: m.s, height: m.s, animationDelay: `${m.d}s, ${m.d / 2}s` }} />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:min-h-[620px] lg:grid-cols-[1fr_minmax(0,460px)]">
        <div className="relative flex flex-col items-center justify-center px-5 pb-4 pt-6 lg:px-8 lg:pb-24 lg:pt-10">
          {/* monitor */}
          <div className="bt-monitor w-full max-w-[330px] sm:max-w-[400px] lg:max-w-[470px]" aria-hidden>
            <div className="rounded-[18px] border border-[#5a4838] bg-gradient-to-b from-[#3a2f26] to-[#241d17] p-[10px] shadow-[0_30px_60px_-25px_rgb(0_0_0/0.8)] lg:rounded-[22px] lg:p-[14px]">
              <div className="bt-screen relative aspect-[16/10] overflow-hidden rounded-[10px] bg-[#0c0a08] lg:rounded-[12px]">
                <div className="bt-glass pointer-events-none absolute inset-0 z-10" />
                <div className="bt-text relative h-full px-3.5 py-3 font-mono text-[9.5px] leading-[1.7] sm:text-[11px] lg:px-5 lg:py-4 lg:text-[13px]">
                  <div className="mb-1.5 flex items-center justify-between text-[#ffcf8a]/70">
                    <span className="font-semibold tracking-[0.2em] text-[#ffcf8a]">VEMORA OS</span><span>v2.6</span>
                  </div>
                  {boot.map((l, i) => (
                    <div key={i} className="bt-line flex" style={line(l, i)}>
                      <span className="bt-type">{"> "}{l}</span>
                      <span className="bt-ok ml-auto pl-2 text-[#6fe0a0]">{i < 2 ? "✓" : ""}</span>
                    </div>
                  ))}
                  <div className={ready ? "bt-live" : "bt-live opacity-0"}>
                    <div className="truncate"><span className="text-white/45">{"> "}{B.user}: </span><span className={f.emailOk ? "text-[#ffe2b8]" : "text-[#ffe2b8]/70"}>{f.email.slice(0, 32) || "…"}</span>{f.emailOk && <span className="text-[#6fe0a0]"> ✓</span>}</div>
                    <div><span className="text-white/45">{"> "}{B.key}: </span><span className="tracking-[0.15em] text-[#ffe2b8]">{"•".repeat(f.dots) || "…"}</span>{f.passOk && <span className="text-[#6fe0a0]"> ✓</span>}</div>
                    <div className="mt-1.5 flex items-center gap-2 text-[#ffcf8a]">
                      <span className="bt-bar whitespace-pre">[{bar(pct)}]</span><span className="tabular-nums">{pct}%</span>
                    </div>
                    <div className="bt-status mt-1.5 min-h-[1.7em]">
                      {state === "ok" ? <span className="text-[#6fe0a0]">{"> "}{B.ok} ✓</span>
                        : state === "fail" ? <span className="text-[#ff7b6e]">{"> "}{B.fail} ✗</span>
                          : <span className="text-white/45">{"> "}<span className="bt-cursor inline-block h-[1.05em] w-[0.6em] translate-y-[0.15em] bg-[#ffcf8a]" /></span>}
                    </div>
                  </div>
                </div>
                {/* welcome card over the console once access is granted */}
                <div className="bt-welcome absolute inset-0 z-[5] grid place-items-center bg-[#0c0a08]/95 bg-[radial-gradient(circle_at_50%_45%,rgb(111_224_160/0.22),transparent_65%)] backdrop-blur-[3px]">
                  <div className="text-center">
                    <div className="bt-check mx-auto grid h-12 w-12 place-items-center rounded-full border-2 border-[#6fe0a0] text-[24px] text-[#6fe0a0] lg:h-16 lg:w-16 lg:text-[32px]">✓</div>
                    <p className="display mt-2 text-[18px] text-white lg:mt-3 lg:text-[26px]">{B.welcome}</p>
                  </div>
                </div>
              </div>
            </div>
            {/* stand */}
            <div className="mx-auto h-6 w-[16%] bg-gradient-to-b from-[#2a221b] to-[#3a2f26] lg:h-9" />
            <div className="mx-auto h-2.5 w-[38%] rounded-t-[10px] rounded-b-[4px] bg-gradient-to-b from-[#4a3c30] to-[#2a221b] lg:h-3" />
          </div>
          <div className="mt-1 h-4 w-[55%] max-w-[330px] rounded-[50%] bg-[radial-gradient(closest-side,rgb(0_0_0/0.55),transparent)]" aria-hidden />
          <p className="mt-2 text-center text-[12px] text-white/50" aria-live="polite">{state === "ok" ? B.welcome : state === "fail" ? B.fail : B.hint}</p>
          {caption && <div className="absolute bottom-7 left-8 right-8 hidden lg:block">{caption}</div>}
        </div>

        <div className="flex items-center px-4 pb-5 sm:px-8 lg:py-10 lg:pl-0 lg:pr-10">
          <div className="dv-card w-full rounded-[26px] border bg-[#1c1713]/85 px-6 py-7 backdrop-blur-md sm:px-9 sm:py-8">{children}</div>
        </div>
      </div>
    </div>
  );
}

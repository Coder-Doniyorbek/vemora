"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n/client";

/** Fixed spots (no randomness: same markup on server and client). x/y in %, d = delay s, s = size px. */
const MOTES = [
  { x: 8, y: 22, d: 0, s: 3 }, { x: 18, y: 64, d: 1.4, s: 2 }, { x: 27, y: 38, d: 2.6, s: 4 }, { x: 34, y: 80, d: 0.8, s: 2 },
  { x: 44, y: 14, d: 3.1, s: 3 }, { x: 52, y: 58, d: 1.9, s: 2 }, { x: 61, y: 30, d: 0.3, s: 3 }, { x: 69, y: 86, d: 2.2, s: 2 },
  { x: 76, y: 10, d: 3.6, s: 2 }, { x: 84, y: 46, d: 1.1, s: 4 }, { x: 92, y: 72, d: 2.9, s: 2 }, { x: 13, y: 90, d: 3.4, s: 3 },
  { x: 57, y: 94, d: 0.6, s: 2 }, { x: 96, y: 24, d: 1.7, s: 3 },
];
const TICKS = Array.from({ length: 40 }, (_, i) => i * 9);
const EVENT = "vemora:auth";

/** Tell the safe how a sign-in ended: "ok" swings the door open, "fail" shakes it. */
export function authSignal(result: "ok" | "fail") {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT, { detail: result }));
}

/** Dial angle after n password characters: like a real combination, it turns right, then left, every 3 clicks. */
export function dialAngle(n: number): number {
  let a = 0;
  for (let i = 0; i < Math.min(n, 64); i++) a += Math.floor(i / 3) % 2 ? -33 : 33;
  return a;
}

const isPassword = (el: HTMLInputElement) => el.type === "password" || el.autocomplete.includes("password");
const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

type State = "idle" | "fail" | "open";

/**
 * Login scene: a bank safe in a dark room. Typing a password turns the combination dial a click per
 * character; three lamps light as the email and password are filled in; a successful sign-in turns the handle
 * and swings the door open to a warm light. A failed one shakes the safe and flashes the lamps red.
 * Only reads field lengths and validity, never their values. Theme is forced dark inside the scene only.
 */
export function SafeScene({ children, caption }: { children: ReactNode; caption?: ReactNode }) {
  const { t } = useI18n();
  const S = t.auth.safe;
  const [on, setOn] = useState(false);
  const [state, setState] = useState<State>("idle");
  const [lamps, setLamps] = useState({ email: false, pass: false });
  const [angle, setAngle] = useState(0);
  const room = useRef<HTMLDivElement>(null);
  const failTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const id = window.setTimeout(() => setOn(true), 250);
    const onAuth = (e: Event) => {
      const r = (e as CustomEvent<"ok" | "fail">).detail;
      window.clearTimeout(failTimer.current);
      if (r === "ok") setState("open");
      else { setState("fail"); failTimer.current = window.setTimeout(() => setState("idle"), 900); }
    };
    window.addEventListener(EVENT, onAuth);
    return () => { window.clearTimeout(id); window.clearTimeout(failTimer.current); window.removeEventListener(EVENT, onAuth); };
  }, []);

  /** Re-reads the form's fields: which lamps are lit and how far the dial has turned. */
  function read() {
    const inputs = [...(room.current?.querySelectorAll("input") ?? [])];
    const email = inputs.find((i) => i.type === "email" || i.autocomplete === "email");
    const pass = inputs.find(isPassword);
    const need = pass && pass.minLength > 0 ? pass.minLength : 1;
    setLamps({ email: !!email && looksLikeEmail(email.value), pass: !!pass && pass.value.length >= need });
    setAngle(dialAngle(pass?.value.length ?? 0));
    if (state === "open") setState("idle");
  }

  const lit = [lamps.email, lamps.pass, state === "open"];
  return (
    <div
      data-theme="dark"
      data-on={on ? "1" : "0"}
      data-state={state}
      ref={room}
      onInputCapture={read}
      onFocusCapture={read}
      style={{ ["--sf-dial" as string]: `${angle}deg` }}
      className="dv-room relative isolate overflow-hidden rounded-[30px] border border-white/[0.06] bg-[#120f0c] text-fg shadow-[0_30px_80px_-30px_rgb(0_0_0/0.6)]"
    >
      <div className="dv-fade pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(55%_65%_at_26%_40%,rgb(246_200_140/0.12),transparent_70%)]" aria-hidden />
      <div className="sf-spill pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(45%_60%_at_26%_42%,rgb(255_200_120/0.38),transparent_70%)]" aria-hidden />
      <div className="pointer-events-none absolute inset-0 -z-20 bg-[radial-gradient(60%_60%_at_85%_100%,rgb(122_78_45/0.2),transparent_70%)]" aria-hidden />
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
        {MOTES.map((m, i) => (
          <span key={i} className="dv-mote absolute rounded-full bg-[#ffd79a]" style={{ left: `${m.x}%`, top: `${m.y}%`, width: m.s, height: m.s, animationDelay: `${m.d}s, ${m.d / 2}s` }} />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:min-h-[620px] lg:grid-cols-[1fr_minmax(0,460px)]">
        <div className="relative flex flex-col items-center justify-center px-6 pb-3 pt-7 lg:pb-24 lg:pt-10">
          <div className="sf-safe relative aspect-square w-[170px] max-w-full sm:w-[210px] lg:w-[300px]" aria-hidden>
            {/* spotlight from above */}
            <div className="dv-fade pointer-events-none absolute -inset-x-[40%] -top-[45%] bottom-[-10%] bg-[radial-gradient(40%_55%_at_50%_10%,rgb(255_220_170/0.16),transparent_70%)]" />
            {/* body */}
            <svg viewBox="0 0 300 300" className="absolute inset-0 h-full w-full overflow-visible">
              <defs>
                <linearGradient id="sf-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4b3d31" /><stop offset=".55" stopColor="#2d241d" /><stop offset="1" stopColor="#1f1914" /></linearGradient>
                <radialGradient id="sf-in" cx=".5" cy=".5" r=".7"><stop offset="0" stopColor="#fff1d6" /><stop offset=".45" stopColor="#f2c27e" /><stop offset="1" stopColor="#7a4e2d" /></radialGradient>
              </defs>
              <rect x="6" y="6" width="288" height="278" rx="26" fill="url(#sf-body)" stroke="#5e4b3a" strokeWidth="2" />
              <rect x="14" y="14" width="272" height="262" rx="20" fill="none" stroke="#000" strokeOpacity=".35" strokeWidth="2" />
              {[[26, 26], [274, 26], [26, 264], [274, 264]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4" fill="#6b5644" stroke="#2a211a" />)}
              {/* opening behind the door */}
              <rect x="34" y="34" width="232" height="222" rx="14" fill="#0b0907" />
              <rect className="sf-inside" x="34" y="34" width="232" height="222" rx="14" fill="url(#sf-in)" />
              <g className="sf-inside">
                <circle cx="150" cy="145" r="34" fill="none" stroke="#7a4e2d" strokeWidth="5" />
                <path d="M133 129 L150 162 L167 129" fill="none" stroke="#7a4e2d" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
              </g>
              {/* feet */}
              <rect x="40" y="284" width="34" height="10" rx="3" fill="#1a1511" /><rect x="226" y="284" width="34" height="10" rx="3" fill="#1a1511" />
            </svg>
            {/* door: an HTML layer so it can swing in 3D on its left hinges */}
            <div className="sf-door absolute left-[10.5%] top-[10.5%] h-[75%] w-[79%]">
              <svg viewBox="0 0 236 226" className="h-full w-full overflow-visible">
                <defs>
                  <linearGradient id="sf-door" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5a493a" /><stop offset="1" stopColor="#2f261f" /></linearGradient>
                  <radialGradient id="sf-dialg" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#d9b48a" /><stop offset="1" stopColor="#7a5a3e" /></radialGradient>
                </defs>
                <rect x="2" y="2" width="232" height="222" rx="14" fill="url(#sf-door)" stroke="#6d5847" strokeWidth="2" />
                <rect x="14" y="14" width="208" height="198" rx="10" fill="none" stroke="#000" strokeOpacity=".28" strokeWidth="2" />
                {/* hinges */}
                <rect x="-6" y="40" width="12" height="34" rx="4" fill="#6b5644" /><rect x="-6" y="152" width="12" height="34" rx="4" fill="#6b5644" />
                {/* lamps */}
                {lit.map((on, i) => (
                  <circle key={i} className="sf-lamp" data-lit={on ? "1" : "0"} cx={94 + i * 24} cy="34" r="5.5" />
                ))}
                {/* dial */}
                <circle cx="96" cy="124" r="54" fill="#1b1612" stroke="#7a5a3e" strokeWidth="2" />
                <g className="sf-dial" style={{ transformOrigin: "96px 124px" }}>
                  <circle cx="96" cy="124" r="46" fill="url(#sf-dialg)" />
                  {TICKS.map((a) => (
                    <line key={a} x1="96" y1={a % 45 === 0 ? 82 : 80} x2="96" y2={a % 45 === 0 ? 92 : 87} stroke="#2a1d12" strokeWidth={a % 45 === 0 ? 2.4 : 1.2} transform={`rotate(${a} 96 124)`} />
                  ))}
                  <circle cx="96" cy="124" r="22" fill="#5b4330" stroke="#2a1d12" strokeWidth="1.5" />
                  <path d="M96 106 L96 116" stroke="#ffd9a8" strokeWidth="3" strokeLinecap="round" />
                </g>
                <path d="M96 64 L90 54 H102 Z" fill="#ffcf8a" />
                {/* handle */}
                <g className="sf-handle" style={{ transformOrigin: "186px 124px" }}>
                  <circle cx="186" cy="124" r="11" fill="#6b5644" stroke="#2a211a" strokeWidth="1.5" />
                  {[0, 120, 240].map((a) => (
                    <g key={a} transform={`rotate(${a} 186 124)`}>
                      <rect x="183" y="88" width="6" height="30" rx="3" fill="#8a6d52" />
                      <circle cx="186" cy="88" r="6" fill="#a7855f" />
                    </g>
                  ))}
                </g>
              </svg>
            </div>
          </div>
          <div className="dv-fade mt-2 h-5 w-[60%] max-w-[330px] rounded-[50%] bg-[radial-gradient(closest-side,rgb(0_0_0/0.55),transparent)]" aria-hidden />
          <p className="mt-2 text-center text-[12px] text-white/50" aria-live="polite">{state === "open" ? S.open : state === "fail" ? S.fail : S.hint}</p>
          {caption && <div className="absolute bottom-7 left-8 right-8 hidden lg:block">{caption}</div>}
        </div>

        <div className="flex items-center px-4 pb-5 sm:px-8 lg:py-10 lg:pl-0 lg:pr-10">
          <div className="dv-card w-full rounded-[26px] border bg-[#1c1713]/85 px-6 py-7 backdrop-blur-md sm:px-9 sm:py-8">{children}</div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { Power } from "lucide-react";
import { useEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";

/** Fixed spots (no randomness: same markup on server and client). x/y in %, d = delay s, s = size px. */
const MOTES = [
  { x: 8, y: 22, d: 0, s: 3 }, { x: 18, y: 64, d: 1.4, s: 2 }, { x: 27, y: 38, d: 2.6, s: 4 }, { x: 34, y: 80, d: 0.8, s: 2 },
  { x: 44, y: 14, d: 3.1, s: 3 }, { x: 52, y: 58, d: 1.9, s: 2 }, { x: 61, y: 30, d: 0.3, s: 3 }, { x: 69, y: 86, d: 2.2, s: 2 },
  { x: 76, y: 10, d: 3.6, s: 2 }, { x: 84, y: 46, d: 1.1, s: 4 }, { x: 92, y: 72, d: 2.9, s: 2 }, { x: 13, y: 90, d: 3.4, s: 3 },
  { x: 57, y: 94, d: 0.6, s: 2 }, { x: 96, y: 24, d: 1.7, s: 3 },
];

type Look = "idle" | "look" | "shy";

/**
 * Login scene: a small laptop on a dark desk. Its power button wakes it; the screen shows a friendly face
 * that watches the form while you type and shuts its eyes while you type a password. The screen's glow lights
 * the card. It wakes by itself shortly after the page opens and whenever a field is focused, so the form is
 * never left dim. Theme is forced dark inside the scene only.
 */
export function BuddyScene({ children, caption }: { children: ReactNode; caption?: ReactNode }) {
  const { t } = useI18n();
  const B = t.auth.buddy;
  const [on, setOn] = useState(false);
  const [look, setLook] = useState<Look>("idle");
  const touched = useRef(false);
  const room = useRef<HTMLDivElement>(null);

  /** Eyes follow the text as it grows: -6px at an empty field to +9px at ~30 characters. */
  function follow(el: EventTarget | null) {
    if (!(el instanceof HTMLInputElement) || !room.current) return;
    const k = Math.min(el.value.length / 30, 1);
    room.current.style.setProperty("--dv-x", `${(-6 + 15 * k).toFixed(1)}px`);
  }

  useEffect(() => {
    const id = window.setTimeout(() => { if (!touched.current) setOn(true); }, 700);
    return () => window.clearTimeout(id);
  }, []);

  function onFocus(e: FocusEvent<HTMLDivElement>) {
    const el = e.target as HTMLElement;
    if (!(el instanceof HTMLInputElement)) return;
    touched.current = true;
    setOn(true);
    setLook(el.type === "password" || el.autocomplete?.includes("password") ? "shy" : "look");
    follow(el);
  }

  return (
    <div
      data-theme="dark"
      data-on={on ? "1" : "0"}
      data-look={look}
      className="dv-room relative isolate overflow-hidden rounded-[30px] border border-white/[0.06] bg-[#120f0c] text-fg shadow-[0_30px_80px_-30px_rgb(0_0_0/0.6)]"
      ref={room}
      onFocusCapture={onFocus}
      onInputCapture={(e) => follow(e.target)}
      onBlurCapture={() => setLook("idle")}
    >
      <div className="dv-fade pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_70%_at_26%_42%,rgb(246_200_140/0.14),transparent_70%)]" aria-hidden />
      <div className="pointer-events-none absolute inset-0 -z-20 bg-[radial-gradient(60%_60%_at_85%_100%,rgb(122_78_45/0.2),transparent_70%)]" aria-hidden />
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
        {MOTES.map((m, i) => (
          <span key={i} className="dv-mote absolute rounded-full bg-[#ffd79a]" style={{ left: `${m.x}%`, top: `${m.y}%`, width: m.s, height: m.s, animationDelay: `${m.d}s, ${m.d / 2}s` }} />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:min-h-[620px] lg:grid-cols-[1fr_minmax(0,460px)]">
        {/* laptop */}
        <div className="relative flex flex-col items-center justify-center px-6 pb-2 pt-7 lg:pb-24 lg:pt-10">
          <div className="relative w-[210px] max-w-full sm:w-[250px] lg:w-[330px]">
            <div className="dv-fade dv-glow pointer-events-none absolute -inset-x-16 -top-10 bottom-0" aria-hidden />
            <svg viewBox="0 0 320 200" className="relative block w-full overflow-visible" aria-hidden>
              <defs>
                <linearGradient id="dv-lid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3a2f26" /><stop offset="1" stopColor="#2a221b" /></linearGradient>
                <linearGradient id="dv-base" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4a3c30" /><stop offset="1" stopColor="#2a221b" /></linearGradient>
                <radialGradient id="dv-screen" cx=".5" cy=".42" r=".75"><stop offset="0" stopColor="#fff4e2" /><stop offset="1" stopColor="#f0d2a6" /></radialGradient>
              </defs>
              {/* lid */}
              <rect x="38" y="8" width="244" height="156" rx="14" fill="url(#dv-lid)" stroke="#5a4838" strokeWidth="1.5" />
              <circle cx="160" cy="15" r="2" fill="#16120e" />
              {/* screen: off glass, then warm when on */}
              <rect x="50" y="22" width="220" height="130" rx="7" fill="#0c0a08" />
              <rect className="dv-screen" x="50" y="22" width="220" height="130" rx="7" fill="url(#dv-screen)" />
              <path d="M58 30 L120 30 L80 144 L58 144 Z" fill="#fff" opacity=".035" />
              {/* boot logo */}
              <g className="dv-logo">
                <circle cx="160" cy="87" r="22" fill="none" stroke="#7a4e2d" strokeWidth="3" />
                <path d="M149 77 L160 99 L171 77" fill="none" stroke="#7a4e2d" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
              </g>
              {/* face */}
              <g className="dv-face">
                <g className="dv-eyes">
                  {/* each eye blinks as one piece, shine included, so the shine never sits outside it */}
                  {[136, 184].map((cx) => (
                    <g key={cx} className="dv-blink" style={{ transformOrigin: `${cx}px 82px` }}>
                      <ellipse cx={cx} cy="82" rx="7.5" ry="9" fill="#17201d" />
                      <circle cx={cx + 2.4} cy="78.6" r="2.4" fill="#fff" />
                      <circle cx={cx - 2.2} cy="85.4" r="1.1" fill="#fff" opacity=".7" />
                    </g>
                  ))}
                </g>
                <g className="dv-shut" fill="none" stroke="#17201d" strokeWidth="3.5" strokeLinecap="round">
                  <path d="M128 83 Q136 90 144 83" /><path d="M176 83 Q184 90 192 83" />
                </g>
                <circle cx="121" cy="99" r="6.5" fill="#d9a877" opacity=".5" /><circle cx="199" cy="99" r="6.5" fill="#d9a877" opacity=".5" />
                <path className="dv-mouth" d="M151 102 Q160 110 169 102" fill="none" stroke="#17201d" strokeWidth="3.5" strokeLinecap="round" />
              </g>
              {/* base */}
              <path d="M18 166 H302 L316 186 Q318 192 310 192 H10 Q2 192 4 186 Z" fill="url(#dv-base)" />
              <path d="M18 166 H302" stroke="#7a4e2d" strokeWidth="2" strokeLinecap="round" />
              <rect x="134" y="170" width="52" height="6" rx="3" fill="#221b15" />
            </svg>
            {/* power button on the base */}
            <button
              type="button"
              onClick={() => { touched.current = true; setOn((v) => !v); }}
              aria-pressed={on}
              aria-label={on ? B.off : B.on}
              className="dv-power absolute bottom-[1%] right-[9%] grid h-7 w-7 place-items-center rounded-full border outline-none transition-transform active:scale-90 focus-visible:ring-2 focus-visible:ring-[#d9a877] lg:h-8 lg:w-8"
            >
              <Power className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
          {/* desk shadow */}
          <div className="dv-fade mt-1 h-5 w-[70%] max-w-[380px] rounded-[50%] bg-[radial-gradient(closest-side,rgb(255_205_140/0.22),transparent)]" aria-hidden />
          <p className="dv-hint mt-2 text-center text-[12px] text-white/45">{B.hint}</p>
          {caption && <div className="absolute bottom-7 left-8 right-8 hidden lg:block">{caption}</div>}
        </div>

        {/* card, lit by the screen */}
        <div className="flex items-center px-4 pb-5 sm:px-8 lg:py-10 lg:pl-0 lg:pr-10">
          <div className={cn("dv-card w-full rounded-[26px] border bg-[#1c1713]/85 px-6 py-7 backdrop-blur-md sm:px-9 sm:py-8")}>{children}</div>
        </div>
      </div>
    </div>
  );
}

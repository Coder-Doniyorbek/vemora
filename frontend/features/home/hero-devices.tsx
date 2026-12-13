"use client";

import { Check, FileCode2, FileSpreadsheet, LayoutGrid, MessageCircle, MonitorCog, Package, PenTool, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Dict } from "@/lib/i18n";
import { cn } from "@/lib/format";

const STEP_MS = 1700;
export const LAST = 5;

/** Plays an order from request to result in steps; one still frame with reduced motion. */
export function usePlayback() {
  const [step, setStep] = useState(3);
  const [still, setStill] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setStill(true); setStep(4); return; }
    setStep(0);
    let s = 0;
    const id = setInterval(() => { s = s >= LAST + 2 ? 0 : s + 1; setStep(Math.min(s, LAST)); }, STEP_MS);
    return () => clearInterval(id);
  }, []);
  return { step, still };
}

function TypingDots() {
  return (
    <span className="flex h-[1.1em] items-center gap-1 py-1">
      {[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-[vimora-dot_1s_ease-in-out_infinite] rounded-full bg-muted" style={{ animationDelay: `${i * 0.15}s` }} />)}
    </span>
  );
}

/* ----------------------------------------------------------------- the app screen shown inside a device */

function OrderCard({ t, step, big }: { t: Dict; step: number; big?: boolean }) {
  const stages = t.stage;
  return (
    <div className={cn("rounded-[14px] bg-surface shadow-[var(--shadow-soft)]", big ? "p-4" : "p-3")}>
      <p className="eyebrow !text-[10px]">{t.home.mockOrder} · VM-2026-00125</p>
      <p className={cn("mt-1 font-[family-name:var(--font-display)] leading-tight text-ink", big ? "text-[18px]" : "text-[16px]")}>{t.home.mockService}</p>
      <div className="mt-2.5 grid grid-cols-6 gap-1">
        {stages.map((s, i) => (
          <span key={s} className="h-1 overflow-hidden rounded-full bg-raised">
            <span className={cn("block h-full rounded-full bg-accent transition-all duration-700 ease-out", i < step ? "w-full" : i === step ? "w-full opacity-45" : "w-0")} />
          </span>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px]">
        <span key={`st-${step}`} className="animate-[vimora-fade-up_.45s_ease-out] text-muted">{stages[step]}</span>
        <span key={`ch-${step}`} className={cn("animate-[vimora-pop_.4s_ease-out] rounded-full px-2 py-0.5 font-medium", step === LAST ? "bg-tint-1 text-ok" : "bg-tint-0 text-accent")}>{t.home.mockStatuses[step]}</span>
      </div>
    </div>
  );
}

function Bubble({ t, step }: { t: Dict; step: number }) {
  return (
    <div className={cn("flex items-start gap-2 transition-all duration-500 ease-out", step >= 3 ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0")}>
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-tint-1 text-ok"><MessageCircle className="h-3 w-3" /></span>
      <div className="rounded-[12px] rounded-tl-sm bg-surface px-2.5 py-1.5 text-[11px] leading-snug text-fg shadow-[var(--shadow-soft)]">{step === 3 ? <TypingDots /> : t.home.steps[3]?.d}</div>
    </div>
  );
}

function FileRow({ t, step }: { t: Dict; step: number }) {
  return (
    <div className={cn("flex items-center gap-2 rounded-[12px] border border-border bg-surface px-2.5 py-2 transition-all duration-500 ease-out", step >= 4 ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0")}>
      <span className="grid h-7 w-7 place-items-center rounded-lg bg-tint-2 text-[#3d5a80] dark:text-[#9fb8d8]"><FileCode2 className="h-3.5 w-3.5" /></span>
      <div className="min-w-0 flex-1"><p className="truncate text-[11.5px] font-medium text-ink">bot.py · README.md</p><p className="text-[10.5px] text-muted">{t.home.mockDone}</p></div>
      <span className={cn("grid h-5 w-5 place-items-center rounded-full bg-ok text-white transition-transform duration-300", step >= 4 ? "scale-100" : "scale-0")}><Check className="h-3 w-3" /></span>
    </div>
  );
}

function Cta({ t, step }: { t: Dict; step: number }) {
  return <div className={cn("rounded-full px-4 py-1.5 text-center text-[11.5px] font-semibold transition-colors duration-500", step === LAST ? "animate-[vimora-glow_1.6s_ease-in-out_infinite] bg-accent text-accent-fg" : "bg-accent/35 text-accent-fg/90")}>{t.home.mockCta}</div>;
}

/** Desktop-style VEMORA cabinet: browser bar, small sidebar, order, message and files. */
function DesktopScreen({ t, step }: { t: Dict; step: number }) {
  const side = [LayoutGrid, Package, MessageCircle, Wallet];
  return (
    <div className="flex h-full flex-col bg-bg antialiased [text-rendering:optimizeLegibility]">
      <div className="flex items-center gap-1.5 border-b border-border bg-raised/60 px-3 py-1.5">
        {["#e46a5b", "#e8b85a", "#6cb36f"].map((c) => <span key={c} className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />)}
        <span className="mx-auto rounded-full bg-surface px-3 py-0.5 text-[9.5px] text-muted">vemora.uz/dashboard</span>
        <span className="rounded-full bg-surface px-1.5 py-0.5 text-[9px] text-muted">{t.home.mockSample}</span>
      </div>
      <div className="grid flex-1 grid-cols-[42px_1fr]">
        <div className="flex flex-col items-center gap-2 border-r border-border bg-raised/40 pt-2.5">
          <span className="font-[family-name:var(--font-display)] text-[12.5px] font-semibold text-ink">V</span>
          {side.map((Icon, i) => <span key={i} className={cn("grid h-6 w-6 place-items-center rounded-md", i === 1 ? "bg-surface text-accent shadow-[var(--shadow-soft)]" : "text-muted")}><Icon className="h-3 w-3" /></span>)}
        </div>
        <div className="grid grid-cols-[1.25fr_1fr] gap-2.5 p-3">
          <div className="space-y-2.5"><OrderCard t={t} step={step} /><Bubble t={t} step={step} /></div>
          <div className="flex flex-col justify-end gap-2.5"><FileRow t={t} step={step} /><Cta t={t} step={step} /></div>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- devices */

function Laptop({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <div className="rounded-t-[18px] bg-[#1d2421] p-[9px] pb-[11px] ring-1 ring-black/10 dark:bg-[#0f0d0b] dark:ring-white/10">
        <span className="absolute left-1/2 top-[4px] h-1 w-1 -translate-x-1/2 rounded-full bg-white/20" />
        <div className="aspect-[16/10] overflow-hidden rounded-[6px]">{children}</div>
      </div>
      <div className="relative -mx-[7%] h-[16px] rounded-b-[16px] rounded-t-[3px] bg-gradient-to-b from-[#e4ded5] to-[#b9b2a8] shadow-[0_30px_60px_-24px_rgb(24_33_30/0.55)] dark:from-[#3a3530] dark:to-[#221f1b]">
        <span className="absolute left-1/2 top-0 h-[5px] w-[18%] -translate-x-1/2 rounded-b-[8px] bg-black/15" />
      </div>
    </div>
  );
}

function Monitor({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative">
      <div className="rounded-[16px] bg-[#1d2421] p-[8px] pb-[22px] ring-1 ring-black/10 shadow-[0_30px_60px_-28px_rgb(24_33_30/0.55)] dark:bg-[#0f0d0b] dark:ring-white/10">
        <div className="aspect-[16/10] overflow-hidden rounded-[6px]">{children}</div>
        <span className="absolute bottom-[8px] left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-white/25" />
      </div>
      <div className="mx-auto h-[46px] w-[64px] bg-gradient-to-b from-[#cfc8be] to-[#b4ada3] [clip-path:polygon(18%_0,82%_0,100%_100%,0_100%)] dark:from-[#35302b] dark:to-[#26221e]" />
      <div className="mx-auto h-[10px] w-[180px] rounded-full bg-gradient-to-b from-[#d8d2c9] to-[#aaa398] shadow-[0_14px_24px_-12px_rgb(24_33_30/0.5)] dark:from-[#3a3530] dark:to-[#221f1b]" />
      <div className="mt-5 flex items-end justify-center gap-4">
        <div className="grid w-[300px] grid-cols-12 gap-[3px] rounded-[10px] bg-[#e9e4dc] p-2 shadow-[0_12px_24px_-14px_rgb(24_33_30/0.5)] dark:bg-[#2b2723]">
          {Array.from({ length: 31 }).map((_, i) => <span key={i} className={cn("h-[9px] rounded-[2px] bg-surface shadow-[0_1px_0_rgb(0_0_0/0.08)]", i === 27 && "col-span-6")} />)}
        </div>
        <div className="h-[44px] w-[28px] rounded-[14px] bg-[#e9e4dc] shadow-[0_12px_20px_-12px_rgb(24_33_30/0.5)] dark:bg-[#2b2723]"><span className="mx-auto mt-2 block h-2 w-[2px] rounded-full bg-muted/40" /></div>
      </div>
    </div>
  );
}

function MiniPhone({ t, step }: { t: Dict; step: number }) {
  return (
    <div className="w-[150px] rotate-[6deg] rounded-[26px] bg-[#17201d] p-[6px] shadow-[0_30px_50px_-20px_rgb(24_33_30/0.6)] dark:bg-[#0f0d0b] dark:ring-1 dark:ring-white/10">
      <div className="space-y-2 overflow-hidden rounded-[21px] bg-bg px-2.5 pb-3 pt-3">
        <p className="text-center font-[family-name:var(--font-display)] text-[8px] font-semibold tracking-[0.2em] text-ink">VEMORA</p>
        <div key={`n-${step >= 4}`} className="animate-[vimora-pop_.4s_ease-out] rounded-[12px] bg-surface p-2 shadow-[var(--shadow-soft)]">
          <p className="flex items-center gap-1 text-[8.5px] font-semibold text-ink">
            <span className={cn("grid h-3.5 w-3.5 place-items-center rounded-full text-white", step >= 4 ? "bg-ok" : "bg-accent")}>{step >= 4 ? <Check className="h-2 w-2" /> : <Package className="h-2 w-2" />}</span>
            {t.home.mockStatuses[step]}
          </p>
          <p className="mt-0.5 truncate text-[8px] text-muted">{t.home.mockService}</p>
        </div>
        <div className="grid grid-cols-6 gap-0.5">{t.stage.map((s, i) => <span key={s} className={cn("h-1 rounded-full transition-colors duration-700", i <= step ? "bg-accent" : "bg-raised")} />)}</div>
      </div>
    </div>
  );
}

const CODE = [
  ["import", " telebot"],
  ["bot", " = telebot.TeleBot(TOKEN)"],
  ["", ""],
  ["@bot", ".message_handler(commands=['start'])"],
  ["def", " salom(m):"],
  ["    bot", ".reply_to(m, \"Xush kelibsiz!\")"],
  ["", ""],
  ["bot", ".infinity_polling()"],
];

function CodeScreen({ t, step }: { t: Dict; step: number }) {
  const shown = Math.min(CODE.length, Math.round(((step + 1) / (LAST + 1)) * CODE.length));
  return (
    <div className="flex h-full flex-col bg-[#1b221f] text-[9px] dark:bg-[#141210]">
      <div className="flex items-center gap-1.5 border-b border-white/10 px-3 py-1.5">
        {["#e46a5b", "#e8b85a", "#6cb36f"].map((c) => <span key={c} className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />)}
        <span className="ml-2 rounded-t-md bg-white/10 px-2 py-0.5 text-[8px] text-white/80">bot.py</span>
        <span className="ml-auto rounded-full bg-white/10 px-1.5 py-0.5 text-[7.5px] text-white/60">{t.home.mockSample}</span>
      </div>
      <div className="grid flex-1 grid-cols-[1.4fr_1fr]">
        <pre className="overflow-hidden px-3 py-2.5 font-mono leading-[1.7] text-white/85">
          {CODE.map(([k, r], i) => (
            <div key={i} className={cn("transition-opacity duration-500", i < shown ? "opacity-100" : "opacity-0")}>
              <span className="mr-2 inline-block w-3 text-right text-white/25">{i + 1}</span><span className="text-[#e8a87c]">{k}</span><span>{r}</span>
            </div>
          ))}
        </pre>
        <div className="space-y-2 border-l border-white/10 bg-bg p-2.5">
          <OrderCard t={t} step={step} />
          <FileRow t={t} step={step} />
        </div>
      </div>
    </div>
  );
}

const CHIPS = [
  { Icon: MonitorCog, label: "Windows", cls: "-left-10 top-[52%]" },
  { Icon: FileSpreadsheet, label: "Excel", cls: "-right-6 -top-5" },
  { Icon: PenTool, label: "Logo", cls: "left-[8%] -bottom-3" },
];

/* ----------------------------------------------------------------- variants */

/**
 * Renders children at a fixed design width and fits them to narrow columns with CSS zoom.
 * Unlike transform: scale, zoom lays the text out again at the real size, so it stays sharp.
 */
function FitWidth({ width, children }: { width: number; children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  useEffect(() => {
    const o = outer.current;
    if (!o || typeof ResizeObserver === "undefined") return;
    const fit = () => setK(Math.min(1, Math.round((o.clientWidth / width) * 1000) / 1000));
    const ro = new ResizeObserver(fit);
    ro.observe(o); fit();
    return () => ro.disconnect();
  }, [width]);
  return (
    <div ref={outer} className="w-full">
      <div style={{ width, zoom: k }}>{children}</div>
    </div>
  );
}

export type HeroDevice = "phone" | "laptop" | "monitor" | "laptop-phone" | "laptop-code";

export function DeviceHero({ t, variant }: { t: Dict; variant: Exclude<HeroDevice, "phone"> }) {
  const { step, still } = usePlayback();
  const float = !still && "animate-[vimora-float_7s_ease-in-out_infinite]";
  return (
    <div className="relative mx-auto w-full min-w-0 max-w-[540px] lg:-mr-6" aria-hidden>
      <div className="absolute -inset-12 -z-10 rounded-full bg-[radial-gradient(closest-side,var(--glow),transparent)] opacity-80" />
      {variant === "laptop" && <div className={cn(!still && "animate-[vimora-float-flat_7s_ease-in-out_infinite]")}><FitWidth width={540}><div className="px-[4%]"><Laptop><DesktopScreen t={t} step={step} /></Laptop></div></FitWidth></div>}
      {variant === "monitor" && <div className={cn(float, "mx-auto max-w-[480px]")}><Monitor><DesktopScreen t={t} step={step} /></Monitor></div>}
      {variant === "laptop-phone" && (
        <div className="relative pb-10">
          <div className={cn(float)}><Laptop className="mr-10"><DesktopScreen t={t} step={step} /></Laptop></div>
          <div className={cn("absolute -bottom-2 right-0", !still && "animate-[vimora-float_6s_ease-in-out_infinite_reverse]")}><MiniPhone t={t} step={step} /></div>
        </div>
      )}
      {variant === "laptop-code" && (
        <div className="relative">
          <div className={cn(float)}><Laptop><CodeScreen t={t} step={step} /></Laptop></div>
          {CHIPS.map(({ Icon, label, cls }, i) => (
            <span key={label} className={cn("absolute flex items-center gap-2 rounded-full bg-surface px-3 py-2 text-[12px] font-medium shadow-[var(--shadow-lift)]", cls, !still && "animate-[vimora-float_6s_ease-in-out_infinite]")} style={{ animationDelay: `${i * -2}s` }}>
              <span className="grid h-6 w-6 place-items-center rounded-full text-accent" style={{ background: `var(--tint-${i})` }}><Icon className="h-3.5 w-3.5" /></span>{label}
              <Check className="h-3.5 w-3.5 text-ok" />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

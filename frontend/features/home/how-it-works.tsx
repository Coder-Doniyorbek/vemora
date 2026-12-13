"use client";

import { Cpu, FileText, PackageCheck, Receipt, ShieldCheck, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Dict } from "@/lib/i18n";
import { cn } from "@/lib/format";

const ICONS = [FileText, Receipt, Wallet, Cpu, ShieldCheck, PackageCheck];
type Who = "you" | "vimora" | "ai" | "expert";
const WHO: Who[] = ["you", "vimora", "you", "ai", "expert", "you"];
export type HowVariant = "timeline" | "zigzag" | "bento";

function WhoChip({ t, who, dark }: { t: Dict; who: Who; dark?: boolean }) {
  const tone = who === "you" ? (dark ? "bg-white/10 text-white" : "bg-tint-0 text-accent") : who === "ai" ? (dark ? "bg-[#b7d3f2]/15 text-[#b7d3f2]" : "bg-tint-2 text-[#3d5a80] dark:text-[#9fb8d8]") : (dark ? "bg-[#a9d8b0]/15 text-[#a9d8b0]" : "bg-tint-1 text-ok");
  return <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-[11.5px] font-medium", tone)}>{t.hw.who[who]}</span>;
}

function Actions({ t, dark }: { t: Dict; dark?: boolean }) {
  return (
    <div className="mt-10 flex flex-wrap items-center gap-3">
      <Button asChild size="lg"><Link href="/services">{t.hw.start} <span aria-hidden>→</span></Link></Button>
      <Button asChild size="lg" variant="outline" className={dark ? "border-white/25 bg-transparent text-white hover:bg-white/10" : ""}><Link href="/custom-order">{t.hw.custom}</Link></Button>
      <p className={cn("flex items-center gap-2 text-[13.5px]", dark ? "text-white/70" : "text-muted")}><ShieldCheck className="h-4 w-4 text-accent" aria-hidden />{t.hw.pay}</p>
    </div>
  );
}

/** "How it works" section of the home page (three layouts to choose from). */
export function HowItWorks({ t, variant = "timeline" }: { t: Dict; variant?: HowVariant }) {
  const steps = t.home.steps;
  const [active, setActive] = useState(0);
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (variant !== "timeline" || !auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setActive((a) => (a + 1) % steps.length), 3200);
    return () => clearInterval(id);
  }, [variant, auto, steps.length]);

  if (variant === "timeline") {
    const s = steps[active]!;
    const Icon = ICONS[active]!;
    return (
      <section id="how" className="mt-24 scroll-mt-24 bg-raised/60 py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <p className="eyebrow">{t.hw.eyebrow}</p>
          <h2 className="display mt-3 max-w-[22ch] text-[34px] text-ink sm:text-[44px]">{t.hw.title}</h2>
          <p className="mt-3 max-w-[56ch] text-muted">{t.hw.sub}</p>
          <ol className="relative mt-12 grid grid-cols-3 gap-y-8 sm:grid-cols-6" role="tablist">
            <span className="absolute left-[8%] right-[8%] top-7 hidden h-[3px] rounded-full bg-border sm:block" aria-hidden />
            <span className="absolute left-[8%] top-7 hidden h-[3px] rounded-full bg-accent transition-all duration-700 sm:block" style={{ width: `${(active / (steps.length - 1)) * 84}%` }} aria-hidden />
            {steps.map((x, i) => {
              const I = ICONS[i]!;
              const on = i === active, done = i < active;
              return (
                <li key={x.t} className="relative flex flex-col items-center text-center">
                  <button type="button" role="tab" aria-selected={on} onClick={() => { setActive(i); setAuto(false); }} className="group flex flex-col items-center">
                    <span className={cn("relative grid h-14 w-14 place-items-center rounded-full border-[3px] transition-all duration-500",
                      on ? "scale-110 border-accent bg-accent text-accent-fg shadow-[0_10px_30px_-10px_var(--accent)]" : done ? "border-accent bg-surface text-accent" : "border-border bg-surface text-muted group-hover:border-accent/50")}>
                      <I className="h-5 w-5" aria-hidden />
                      {on && auto && <span className="absolute inset-[-7px] animate-ping rounded-full border-2 border-accent/30" aria-hidden />}
                    </span>
                    <span className={cn("mt-3 text-[12px] font-medium uppercase tracking-[0.1em]", on ? "text-accent" : "text-muted")}>{t.hw.step.replace("{n}", String(i + 1))}</span>
                    <span className={cn("mt-0.5 font-[family-name:var(--font-display)] text-[17px]", on ? "text-ink" : "text-fg/70")}>{x.t}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div key={active} className="mx-auto mt-10 flex max-w-[760px] animate-[vimora-fade-up_.45s_ease-out] items-start gap-5 rounded-[24px] border border-border bg-surface p-6 shadow-[var(--shadow-soft)] sm:p-8">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[18px] bg-tint-0 text-accent"><Icon className="h-6 w-6" aria-hidden /></span>
            <div>
              <div className="flex flex-wrap items-center gap-2"><h3 className="font-[family-name:var(--font-display)] text-[24px] text-ink">{s.t}</h3><WhoChip t={t} who={WHO[active]!} /></div>
              <p className="mt-2 text-[15.5px] leading-relaxed text-muted">{s.d}</p>
            </div>
          </div>
          <div className="flex justify-center"><Actions t={t} /></div>
        </div>
      </section>
    );
  }

  if (variant === "zigzag") {
    return (
      <section id="how" className="mt-24 scroll-mt-24 py-20">
        <div className="mx-auto max-w-[1040px] px-5 sm:px-8">
          <div className="text-center">
            <p className="eyebrow">{t.hw.eyebrow}</p>
            <h2 className="display mx-auto mt-3 max-w-[22ch] text-[34px] text-ink sm:text-[44px]">{t.hw.title}</h2>
            <p className="mx-auto mt-3 max-w-[56ch] text-muted">{t.hw.sub}</p>
          </div>
          <ol className="relative mt-14 space-y-6 sm:space-y-0">
            <span className="absolute bottom-6 left-[27px] top-6 w-[2px] bg-gradient-to-b from-accent via-accent/40 to-ok sm:left-1/2 sm:-translate-x-1/2" aria-hidden />
            {steps.map((x, i) => {
              const I = ICONS[i]!;
              const left = i % 2 === 0;
              return (
                <li key={x.t} className="relative grid items-center gap-4 pl-[76px] sm:grid-cols-2 sm:gap-16 sm:py-5 sm:pl-0">
                  <span className="absolute left-0 top-1/2 z-10 grid h-14 w-14 -translate-y-1/2 place-items-center rounded-full border-4 border-bg bg-accent font-[family-name:var(--font-display)] text-[20px] text-accent-fg shadow-[var(--shadow-soft)] sm:left-1/2 sm:-translate-x-1/2">{i + 1}</span>
                  <div className={cn("card group p-6 transition-transform hover:-translate-y-1", left ? "sm:col-start-1" : "sm:col-start-2")}>
                    <div className="flex items-center justify-between gap-3">
                      <span className="grid h-11 w-11 place-items-center rounded-[14px] text-accent" style={{ background: `var(--tint-${i % 6})` }}><I className="h-5 w-5" aria-hidden /></span>
                      <WhoChip t={t} who={WHO[i]!} />
                    </div>
                    <h3 className="mt-4 font-[family-name:var(--font-display)] text-[22px] text-ink">{x.t}</h3>
                    <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{x.d}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="flex justify-center"><Actions t={t} /></div>
        </div>
      </section>
    );
  }

  // bento on a dark band
  return (
    <section id="how" className="mt-24 scroll-mt-24 bg-[#18201d] py-20 text-white dark:border-y dark:border-white/10 dark:bg-[#120f0d]">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr] lg:items-end">
          <div>
            <p className="eyebrow !text-[#e8b98f]">{t.hw.eyebrow}</p>
            <h2 className="display mt-3 text-[34px] text-white sm:text-[44px]">{t.hw.title}</h2>
          </div>
          <p className="max-w-[52ch] text-white/65 lg:justify-self-end">{t.hw.sub}</p>
        </div>
        <ol className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((x, i) => {
            const I = ICONS[i]!;
            const wide = i === 0 || i === 5;
            return (
              <li key={x.t} className={cn("group relative overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.04] p-6 transition-colors hover:bg-white/[0.08]", wide && "lg:col-span-2")}>
                <span className="pointer-events-none absolute -right-2 -top-6 font-[family-name:var(--font-display)] text-[120px] leading-none text-white/[0.06]" aria-hidden>{i + 1}</span>
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-[14px] bg-accent text-accent-fg"><I className="h-5 w-5" aria-hidden /></span>
                  <WhoChip t={t} who={WHO[i]!} dark />
                </div>
                <h3 className="mt-5 font-[family-name:var(--font-display)] text-[22px]">{x.t}</h3>
                <p className="mt-1.5 text-[14.5px] leading-relaxed text-white/65">{x.d}</p>
              </li>
            );
          })}
        </ol>
        <Actions t={t} dark />
      </div>
    </section>
  );
}

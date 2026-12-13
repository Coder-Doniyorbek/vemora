"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/format";

/** Shared building blocks of the admin panel, sized for small laptop screens. */

export function AdminHeader({ title, sub, icon, actions, children }: { title: ReactNode; sub?: ReactNode; icon?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {icon && <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-tint-0 text-accent [&>svg]:h-5 [&>svg]:w-5">{icon}</span>}
          <div className="min-w-0">
            <h1 className="display truncate text-[26px] leading-tight sm:text-[28px]">{title}</h1>
            {sub && <p className="mt-0.5 text-[13.5px] text-muted">{sub}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </header>
  );
}

export function Kpi({ label, value, icon, tint = 0, hint, href, tone, compact }: { label: ReactNode; value: ReactNode; icon?: ReactNode; tint?: number; hint?: ReactNode; href?: string; tone?: "accent" | "warn" | "ok" | "danger"; compact?: boolean }) {
  const toneCls = tone === "accent" ? "border-accent/40 bg-tint-0/50" : tone === "warn" ? "border-warn/40 bg-tint-5/60" : tone === "danger" ? "border-danger/30 bg-danger/5" : "";
  const inner = (
    <>
      {icon && <span className={cn("grid shrink-0", compact ? "h-9 w-9" : "h-10 w-10", " place-items-center rounded-[12px] [&>svg]:h-[18px] [&>svg]:w-[18px]", tone === "accent" ? "bg-accent text-accent-fg" : tone === "danger" ? "bg-danger text-white" : "text-accent")} style={tone ? undefined : { background: `var(--tint-${tint})` }}>{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] text-muted">{label}</span>
        <span className={cn("mt-0.5 block font-semibold leading-tight tabular-nums tracking-tight", compact ? "whitespace-nowrap text-[18px]" : "text-[22px]")}>{value}</span>
        {hint && <span className="mt-0.5 block text-[11.5px] leading-snug text-muted">{hint}</span>}
      </span>
    </>
  );
  const cls = cn("flex items-center gap-3 rounded-[18px] border border-border bg-surface px-4 py-3 shadow-[var(--shadow-soft)]", toneCls, href && "transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-[var(--shadow-lift)]");
  return href ? <Link href={href} className={cls}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

export function Card({ title, icon, action, children, className, bodyClass }: { title?: ReactNode; icon?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn("overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
          <h2 className="flex items-center gap-2 text-[14.5px] font-semibold">{icon && <span className="text-accent [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}{title}</h2>
          {action}
        </div>
      )}
      <div className={cn("p-5", bodyClass)}>{children}</div>
    </section>
  );
}

export function SearchBox({ value, onChange, placeholder, className, onSubmit }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string; onSubmit?: () => void }) {
  return (
    <form role="search" className={cn("relative min-w-[200px] flex-1", className)} onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
        className="h-10 w-full rounded-full border border-border bg-surface pl-10 pr-9 text-[13.5px] shadow-[var(--shadow-soft)] focus:border-accent/60 focus:outline-none focus:ring-4 focus:ring-accent/10" />
      {value && <button type="button" onClick={() => { onChange(""); onSubmit?.(); }} aria-label="×" className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-bg"><X className="h-3.5 w-3.5" /></button>}
    </form>
  );
}

export type ChipItem<K extends string> = { key: K; label: ReactNode; count?: number; icon?: ReactNode; tone?: "accent" };
export function Chips<K extends string>({ items, value, onChange, label }: { items: ChipItem<K>[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="tablist" aria-label={label}>
      {items.map((i) => {
        const on = i.key === value;
        return (
          <button key={i.key} type="button" role="tab" aria-selected={on} onClick={() => onChange(i.key)}
            className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] transition-all [&>svg]:h-3.5 [&>svg]:w-3.5",
              on ? (i.tone === "accent" ? "border-accent bg-accent text-accent-fg" : "border-ink bg-ink text-ink-fg") : "border-border bg-surface hover:border-accent/50")}>
            {i.icon}{i.label}
            {i.count !== undefined && <span className={cn("rounded-full px-1.5 text-[11px] tabular-nums", on ? "bg-white/20" : i.tone === "accent" && i.count > 0 ? "bg-accent text-accent-fg" : "bg-raised text-muted")}>{i.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Pill({ children, tone = "muted", className }: { children: ReactNode; tone?: "muted" | "accent" | "ok" | "warn" | "danger" | "info"; className?: string }) {
  const t = { muted: "bg-raised text-muted", accent: "bg-tint-0 text-accent", ok: "bg-tint-1 text-ok", warn: "bg-tint-5 text-warn", danger: "bg-danger/10 text-danger", info: "bg-tint-2 text-[#3d5a80] dark:text-[#9fb8d8]" }[tone];
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-medium [&>svg]:h-3 [&>svg]:w-3", t, className)}>{children}</span>;
}

export function Empty({ icon, title, sub, action }: { icon?: ReactNode; title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[20px] border border-dashed border-border bg-surface/60 px-6 py-10 text-center">
      {icon && <span className="grid h-12 w-12 place-items-center rounded-full bg-tint-0 text-accent [&>svg]:h-5 [&>svg]:w-5">{icon}</span>}
      <p className="mt-3 font-semibold">{title}</p>
      {sub && <p className="mt-1 max-w-[46ch] text-[13.5px] text-muted">{sub}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** "$0" / "$0.0123" / "$12.40" — no long tails of zeros. */
export function usd(v: string | number) {
  const n = Number(v) || 0;
  if (n === 0) return "$0";
  return n < 1 ? `$${n.toFixed(4).replace(/0+$/, "")}` : `$${n.toFixed(2)}`;
}

export function Bars({ data, height = 120, label }: { data: { label: string; value: number }[]; height?: number; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div role="img" aria-label={label} className="flex items-end gap-1.5" style={{ height }}>
      {data.map((d, i) => (
        <div key={i} className="group relative flex h-full flex-1 flex-col justify-end">
          <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-1.5 py-0.5 text-[10.5px] text-ink-fg group-hover:block">{d.label}: {d.value}</span>
          <span className={cn("block rounded-t-[6px] transition-all", d.value ? "bg-accent/80 group-hover:bg-accent" : "bg-raised")} style={{ height: `${Math.max(d.value ? 8 : 4, (d.value / max) * 100)}%` }} />
        </div>
      ))}
    </div>
  );
}

/** Human label for an audit action code ("area.updated" → "Hudud o'zgartirildi"). */
export function actionLabel(acts: Record<string, string>, action: string) {
  return acts[action] ?? action.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

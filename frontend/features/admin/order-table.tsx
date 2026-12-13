"use client";

import { Bot, ChevronRight, MapPin, PenLine, Store, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Money, StatusBadge } from "@/components/domain";
import { Pill } from "@/components/admin/kit";
import { cn, date } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { OrderSummary } from "@/types/api";

const AVATAR = ["bg-tint-0", "bg-tint-1", "bg-tint-2", "bg-tint-3", "bg-tint-4", "bg-tint-5"];
function avatarOf(email = "") {
  let h = 0;
  for (const ch of email) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR[h % AVATAR.length]!;
}

/** "5 min", "3 h", "2 d" — compact age, falls back to the date. */
export function useAgo() {
  const { t, locale } = useI18n();
  return (iso: string | null | undefined) => {
    if (!iso) return "—";
    const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (m < 1) return t.ad.ago.now;
    if (m < 60) return t.ad.ago.m.replace("{n}", String(m));
    if (m < 60 * 24) return t.ad.ago.h.replace("{n}", String(Math.round(m / 60)));
    if (m < 60 * 24 * 14) return t.ad.ago.d.replace("{n}", String(Math.round(m / 1440)));
    return date(iso, locale);
  };
}

export function PayBar({ o }: { o: Pick<OrderSummary, "paid_minor" | "total_minor" | "payment_status"> }) {
  const { t } = useI18n();
  const pct = o.total_minor > 0 ? Math.min(100, Math.round((o.paid_minor / o.total_minor) * 100)) : 0;
  const refunded = o.payment_status.includes("REFUND");
  return (
    <span className="block w-full min-w-[96px]">
      <span className="flex items-center justify-between text-[11.5px]">
        <span className={cn(refunded ? "text-danger" : pct === 100 ? "text-ok" : "text-muted")}>{(t.ax.pay as Record<string, string>)[o.payment_status] ?? o.payment_status}</span>
        {o.total_minor > 0 && <span className="tabular-nums text-muted">{pct}%</span>}
      </span>
      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-raised">
        <span className={cn("block h-full rounded-full", refunded ? "bg-danger/60" : pct === 100 ? "bg-ok" : "bg-accent")} style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
}

/** One list used by Orders, Local orders, the overview and customer pages. */
export function OrderTable({ items, compact, showCustomer = true, hideLocal }: { items: OrderSummary[]; compact?: boolean; showCustomer?: boolean; hideLocal?: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const ago = useAgo();
  return (
    <div className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
      {!compact && (
        <div className="hidden grid-cols-[minmax(0,1fr)_170px_150px_130px_20px] gap-4 border-b border-border bg-raised/30 px-5 py-2.5 text-[11.5px] font-medium uppercase tracking-[0.08em] text-muted lg:grid">
          <span>{t.ax.cols.order}</span><span>{t.ax.cols.status}</span><span>{t.ax.cols.pay}</span><span className="text-right">{t.ax.cols.sum}</span><span />
        </div>
      )}
      <ul className="divide-y divide-border">
        {items.map((o) => {
          const email = o.customer_email ?? "";
          return (
            <li key={o.id} onClick={() => router.push(`/admin/orders/${o.id}`)}
              className={cn("group grid cursor-pointer items-center gap-x-4 gap-y-2 px-5 transition-colors hover:bg-tint-0/30", compact ? "grid-cols-[minmax(0,1fr)_auto] py-3" : "grid-cols-[minmax(0,1fr)_auto] py-3.5 lg:grid-cols-[minmax(0,1fr)_170px_150px_130px_20px]")}>
              <div className="flex min-w-0 items-center gap-3">
                {showCustomer && (
                  <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full text-[13px] font-semibold uppercase text-fg/80", avatarOf(email))} aria-hidden>
                    {(email[0] ?? "?")}
                  </span>
                )}
                <div className="min-w-0">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Link href={`/admin/orders/${o.id}`} onClick={(e) => e.stopPropagation()} className="truncate text-[14px] font-medium group-hover:text-accent">{o.title}</Link>
                    {o.is_local && !hideLocal && <Pill tone="accent" className="shrink-0">{o.handover_method === "MEETUP" ? <Users /> : <Store />}{t.ax.local}</Pill>}
                    {o.is_custom && <Pill tone="info" className="shrink-0"><PenLine />{t.admin.custom}</Pill>}
                    {o.ai_status && <Pill className="shrink-0"><Bot />AI</Pill>}
                    {o.is_local && o.handover_status === "PROPOSED_BY_CUSTOMER" && <Pill tone="warn" className="shrink-0"><MapPin />{t.ad.meetupProposed}</Pill>}
                  </span>
                  <span className="mt-0.5 flex min-w-0 items-center gap-x-1.5 overflow-hidden whitespace-nowrap text-[12px] text-muted">
                    <span className="shrink-0 tabular-nums">#{o.order_number}</span>
                    {showCustomer && email && <><span aria-hidden className="hidden sm:inline">·</span><span className="hidden min-w-0 truncate sm:inline">{email}</span></>}
                    <span aria-hidden>·</span><span className="shrink-0" title={date(o.created_at, "uz", true)}>{ago(o.created_at)}</span>
                  </span>
                </div>
              </div>
              {compact ? (
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge status={o.status} staff />
                  {o.total_minor > 0 && <Money minor={o.total_minor} currency={o.currency} className="text-[12.5px] font-semibold" />}
                </div>
              ) : (
                <>
                  <div className="justify-self-end lg:justify-self-start"><StatusBadge status={o.status} staff /></div>
                  <div className="col-span-2 lg:col-span-1"><PayBar o={o} /></div>
                  <div className="hidden text-right lg:block">
                    {o.total_minor > 0 ? <Money minor={o.total_minor} currency={o.currency} className="text-[14px] font-semibold" /> : <span className="text-[12.5px] text-muted">{t.ad.noPrice}</span>}
                  </div>
                  <ChevronRight className="hidden h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent lg:block" aria-hidden />
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

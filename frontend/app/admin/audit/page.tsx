"use client";

import { useQuery } from "@tanstack/react-query";
import { Bot, ChevronDown, CreditCard, KeyRound, Package, ScrollText, Settings2, ShieldAlert, ShieldCheck, Users, Wrench } from "lucide-react";
import { useState } from "react";
import { AdminHeader, actionLabel } from "@/components/admin/kit";
import { ErrorState, LoadingRows, Pager } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";

type Log = {
  id: number; action: string; actor_id: number | null; actor_type: string; actor_email?: string | null; entity_type: string | null; entity_id: string | null;
  ip: string | null; success: boolean; data: Record<string, unknown>; created_at: string;
};
type Data = { items: Log[]; total: number; page: number; page_size: number };
const SIZE = 15;
const ICONS: Record<string, typeof Package> = { auth: KeyRound, order: Package, quotation: Package, deliverable: Package, payment: CreditCard, refund: CreditCard, webhook: CreditCard,
  service: Wrench, category: Wrench, area: Wrench, promo: Wrench, ai: Bot, customer: Users, staff: Users, settings: Settings2, telegram: Settings2, page: Settings2 };
const TINT: Record<string, number> = { auth: 2, order: 0, payment: 3, refund: 3, webhook: 3, service: 1, category: 1, ai: 4, customer: 5, staff: 5, settings: 2 };

export default function Audit() {
  const { t, locale } = useI18n();
  const [group, setGroup] = useState("all");
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ page: String(page), page_size: String(SIZE) });
  if (group !== "all") qs.set("action", group);
  if (failed) qs.set("success", "false");
  const q = useQuery({ queryKey: ["audit", qs.toString()], queryFn: () => api<Data>(`/admin/audit-logs?${qs}`) });
  const loc = locale === "en" ? "en-GB" : locale === "ru" ? "ru-RU" : "uz-UZ";
  const dayKey = (iso: string) => new Date(iso).toDateString();
  const dayLabel = (iso: string) => {
    const d = new Date(iso); const today = new Date(); const y = new Date(Date.now() - 86400_000);
    if (d.toDateString() === today.toDateString()) return t.ax.today;
    if (d.toDateString() === y.toDateString()) return t.ax.yesterday;
    return d.toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" });
  };
  const days: { key: string; label: string; rows: Log[] }[] = [];
  (q.data?.items ?? []).forEach((l) => {
    const k = dayKey(l.created_at);
    const last = days[days.length - 1];
    if (last && last.key === k) last.rows.push(l); else days.push({ key: k, label: dayLabel(l.created_at), rows: [l] });
  });
  const actor = (l: Log) => l.actor_email ?? (l.actor_type === "SYSTEM" ? t.ax.system : l.actor_type === "CUSTOMER" ? t.ax.customerActor : l.actor_type === "ADMIN" ? t.ax.adminActor : l.actor_type);

  return (
    <>
      <AdminHeader icon={<ScrollText />} title={t.admin.audit} sub={t.ax.auditSub} />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="-mx-1 flex flex-1 gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label={t.admin.audit}>
          {(Object.keys(t.ax.auditGroups) as (keyof typeof t.ax.auditGroups)[]).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={group === k} onClick={() => { setGroup(k); setPage(1); }}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] transition-all ${group === k ? "border-ink bg-ink text-ink-fg" : "border-border bg-surface hover:border-accent/50"}`}>{t.ax.auditGroups[k]}</button>
          ))}
        </div>
        <button type="button" aria-pressed={failed} onClick={() => { setFailed(!failed); setPage(1); }}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] ${failed ? "border-danger bg-danger text-white" : "border-border bg-surface text-danger hover:border-danger/50"}`}>
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden />{t.ax.failedOnly}
        </button>
      </div>

      {q.isLoading ? <LoadingRows rows={8} /> : q.error ? <ErrorState message={errorMessage(q.error, t)} /> : days.length === 0 ? (
        <p className="card px-6 py-10 text-center text-muted">{t.common.empty}</p>
      ) : (
        <div className="space-y-5">
          {days.map((d) => (
            <section key={d.key}>
              <h2 className="mb-2 px-1 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">{d.label}</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--shadow-soft)]">
                {d.rows.map((l) => {
                  const area = l.action.split(".")[0] ?? "";
                  const Icon = l.success ? ICONS[area] ?? ShieldCheck : ShieldAlert;
                  const hasData = l.data && Object.keys(l.data).length > 0;
                  return (
                    <li key={l.id}>
                      <details className="group">
                        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 transition-colors hover:bg-tint-0/30 [&::-webkit-details-marker]:hidden">
                          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${l.success ? "text-accent" : "bg-danger/10 text-danger"}`} style={l.success ? { background: `var(--tint-${TINT[area] ?? 0})` } : undefined}>
                            <Icon className="h-4 w-4" aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={`block truncate text-[13px] font-medium ${l.success ? "" : "text-danger"}`} title={l.action}>{actionLabel(t.ad.acts as Record<string, string>, l.action)}</span>
                            <span className="block truncate text-[12px] text-muted">{actor(l)}{l.entity_type ? ` · ${l.entity_type} #${l.entity_id}` : ""}{l.ip ? ` · ${l.ip}` : ""}</span>
                          </span>
                          <time className="shrink-0 text-[12.5px] tabular-nums text-muted" dateTime={l.created_at}>{new Date(l.created_at).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" })}</time>
                          <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-label={t.ax.details} />
                        </summary>
                        <div className="border-t border-border bg-bg/60 px-4 py-3 pl-[60px]">
                          {hasData ? <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-[12px] text-muted">{JSON.stringify(l.data, null, 2)}</pre>
                            : <p className="text-[12.5px] text-muted">{t.ax.noData}</p>}
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <Pager page={page} total={q.data?.total ?? 0} size={SIZE} onPage={setPage} />
        </div>
      )}
    </>
  );
}

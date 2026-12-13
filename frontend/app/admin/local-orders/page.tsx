"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarClock, CheckCircle2, Hammer, Inbox, MapPin, PackageCheck, Receipt, Store, Users, Wallet, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AdminHeader, Chips, Empty } from "@/components/admin/kit";
import { ErrorState, LoadingRows, Pager } from "@/components/ui/misc";
import { OrderTable } from "@/features/admin/order-table";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { AdminArea, OrderSummary, Paged } from "@/types/api";

type Stage = "new" | "awaiting_quote" | "awaiting_payment" | "in_progress" | "ready" | "arranging" | "completed" | "cancelled";
const FLOW: { key: Stage; icon: ReactNode }[] = [
  { key: "new", icon: <Inbox /> }, { key: "awaiting_quote", icon: <Receipt /> }, { key: "awaiting_payment", icon: <Wallet /> },
  { key: "in_progress", icon: <Hammer /> }, { key: "ready", icon: <PackageCheck /> },
];

export default function LocalOrdersPage() {
  return <Suspense><LocalOrders /></Suspense>;
}

function LocalOrders() {
  const { t, locale } = useI18n();
  const L = t.biz.adminLocal;
  const sp = useSearchParams();
  const router = useRouter();
  const stage = (sp.get("stage") ?? "") as Stage | "";
  const method = (sp.get("method") ?? "") as "" | "PICKUP" | "MEETUP";
  const page = Number(sp.get("page") ?? 1);
  const set = (patch: Record<string, string>) => {
    const p = new URLSearchParams(sp.toString());
    Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    if (!("page" in patch)) p.delete("page");
    router.replace(`/admin/local-orders?${p}`);
  };
  const summary = useQuery({ queryKey: ["local-summary"], queryFn: () => api<Record<Stage, number>>("/admin/orders/local-summary"), refetchInterval: 30_000 });
  const areas = useQuery({ queryKey: ["admin-areas"], queryFn: () => api<{ items: AdminArea[] }>("/admin/areas") });
  const qs = new URLSearchParams({ local: "true", page: String(page), page_size: "12", lang: locale });
  if (stage) qs.set("local_stage", stage);
  if (method) qs.set("handover_method", method);
  const data = useQuery({ queryKey: ["admin-local-orders", qs.toString()], queryFn: () => api<Paged<OrderSummary>>(`/admin/orders?${qs}`), refetchInterval: 30_000 });
  const s = summary.data;
  const open = s ? s.new + s.awaiting_quote + s.awaiting_payment + s.in_progress + s.ready : 0;
  const liveAreas = (areas.data?.items ?? []).filter((a) => a.is_active && a.local_services_enabled);
  const toggle = (k: Stage) => set({ stage: stage === k ? "" : k });

  return (
    <>
      <AdminHeader icon={<MapPin />} title={L.title} sub={t.ad.localSub.replace("{n}", String(open))}
        actions={<Link href="/admin/areas" className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-2 text-[13px] shadow-[var(--shadow-soft)] hover:border-accent/50">
          <MapPin className="h-3.5 w-3.5 text-accent" aria-hidden />{liveAreas.length ? liveAreas.map((a) => a.name[locale] || a.name.uz).join(", ") : t.ad.noLiveArea}
        </Link>} />

      <div className="mb-4 grid gap-2.5 2xl:grid-cols-[1fr_auto]">
        <div className="grid grid-cols-2 overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--shadow-soft)] sm:grid-cols-5">
          {FLOW.map((f, i) => {
            const on = stage === f.key;
            return (
              <button key={f.key} type="button" onClick={() => toggle(f.key)} aria-pressed={on}
                className={cn("relative flex flex-col gap-1 px-4 py-3 text-left transition-colors", i > 0 && "sm:border-l border-border", on ? "bg-ink text-ink-fg" : "hover:bg-tint-0/40")}>
                <span className={cn("flex items-center gap-1.5 text-[12px] [&>svg]:h-3.5 [&>svg]:w-3.5", on ? "text-ink-fg/75" : "text-muted")}>{f.icon}<span className="truncate">{L.stages[f.key]}</span></span>
                <span className="text-[22px] font-semibold leading-none tabular-nums">{s?.[f.key] ?? "—"}</span>
                {i < FLOW.length - 1 && <span className={cn("absolute -right-[7px] top-1/2 z-10 hidden h-3 w-3 -translate-y-1/2 rotate-45 border-r border-t border-border sm:block", on ? "bg-ink" : "bg-surface")} aria-hidden />}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-3 gap-2.5 2xl:w-[380px]">
          {([["arranging", <CalendarClock key="a" />, "warn"], ["completed", <CheckCircle2 key="c" />, "ok"], ["cancelled", <XCircle key="x" />, "muted"]] as const).map(([k, icon, tone]) => {
            const on = stage === k;
            const n = s?.[k] ?? 0;
            return (
              <button key={k} type="button" onClick={() => toggle(k)} aria-pressed={on}
                className={cn("flex flex-col gap-1 rounded-[18px] border px-3.5 py-3 text-left transition-all",
                  on ? "border-ink bg-ink text-ink-fg" : tone === "warn" && n > 0 ? "border-warn/50 bg-tint-5/60 hover:border-warn" : "border-border bg-surface hover:border-accent/50")}>
                <span className={cn("flex items-center gap-1.5 text-[12px] [&>svg]:h-3.5 [&>svg]:w-3.5", on ? "text-ink-fg/75" : "text-muted")}>{icon}<span className="truncate">{L.stages[k]}</span></span>
                <span className="text-[20px] font-semibold leading-none tabular-nums">{s ? n : "—"}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <Chips label={t.biz.handover} value={method || "all"} onChange={(k) => set({ method: k === "all" ? "" : k })}
          items={[{ key: "all", label: L.all }, { key: "PICKUP", label: L.pickup, icon: <Store /> }, { key: "MEETUP", label: L.meetup, icon: <Users /> }]} />
        {stage && <button type="button" onClick={() => set({ stage: "" })} className="text-[13px] text-accent hover:underline">{t.ad.showAll}</button>}
      </div>

      {data.isLoading ? <LoadingRows /> : data.error ? <ErrorState message={errorMessage(data.error, t)} onRetry={() => data.refetch()} />
        : data.data?.items.length ? <><OrderTable items={data.data.items} hideLocal /><Pager page={page} total={data.data.total} size={12} onPage={(p) => set({ page: String(p) })} /></>
        : <Empty icon={<MapPin />} title={stage || method ? t.ad.noMatch : t.ad.noLocal} sub={stage || method ? t.ad.noMatchSub : t.ad.noLocalSub} />}
    </>
  );
}

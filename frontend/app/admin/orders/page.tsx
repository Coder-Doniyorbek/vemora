"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, CircleDashed, Hammer, Inbox, Package, Receipt, Sparkles, Truck, XCircle } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { AdminHeader, Chips, Empty, SearchBox } from "@/components/admin/kit";
import { ErrorState, LoadingRows, Pager } from "@/components/ui/misc";
import { PrettySelect } from "@/components/ui/pretty-select";
import { OrderTable } from "@/features/admin/order-table";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { OrderSummary, Paged } from "@/types/api";

const SIZE = 12;
type Tab = "all" | "needs" | "new" | "quote" | "work" | "delivery" | "done" | "cancelled";
type Counts = Record<Exclude<Tab, "needs">, number>;
const FLOW: { key: Exclude<Tab, "all" | "needs">; icon: ReactNode }[] = [
  { key: "new", icon: <Inbox /> }, { key: "quote", icon: <Receipt /> }, { key: "work", icon: <Hammer /> },
  { key: "delivery", icon: <Truck /> }, { key: "done", icon: <CheckCircle2 /> }, { key: "cancelled", icon: <XCircle /> },
];

export default function AdminOrdersPage() {
  return <Suspense><AdminOrders /></Suspense>;
}

function AdminOrders() {
  const { t, locale } = useI18n();
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const tab = (sp.get("tab") as Tab) || (sp.get("needs_action") === "1" ? "needs" : "all");
  const pay = sp.get("payment_status") ?? "";
  const kind = (sp.get("kind") ?? "all") as "all" | "online" | "local";
  const page = Number(sp.get("page") ?? 1);
  const set = (patch: Record<string, string>) => {
    const p = new URLSearchParams(sp.toString());
    Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    if (!("page" in patch)) p.delete("page");
    p.delete("needs_action");
    router.replace(`/admin/orders?${p}`);
  };
  const qs = new URLSearchParams({ page: String(page), page_size: String(SIZE), lang: locale });
  if (sp.get("q")) qs.set("q", sp.get("q")!);
  if (tab === "needs") qs.set("needs_action", "true");
  else if (tab !== "all") qs.set("group", tab);
  if (sp.get("status")) qs.set("status", sp.get("status")!);
  if (pay) qs.set("payment_status", pay);
  if (kind !== "all") qs.set("local", String(kind === "local"));
  if (sp.get("customer_id")) qs.set("customer_id", sp.get("customer_id")!);
  if (sp.get("service_id")) qs.set("service_id", sp.get("service_id")!);
  const data = useQuery({ queryKey: ["admin-orders", qs.toString()], queryFn: () => api<Paged<OrderSummary>>(`/admin/orders?${qs}`), refetchInterval: 30_000 });
  const counts = useQuery({ queryKey: ["admin-order-counts"], queryFn: () => api<Counts>("/admin/orders/counts"), staleTime: 30_000 });
  const needs = useQuery({ queryKey: ["admin-order-needs"], queryFn: () => api<Paged<OrderSummary>>("/admin/orders?needs_action=true&page_size=1"), staleTime: 30_000 });
  const needN = needs.data?.total ?? 0;
  const filtered = !!(sp.get("q") || pay || kind !== "all" || sp.get("status"));

  return (
    <>
      <AdminHeader icon={<Package />} title={t.admin.orders}
        sub={counts.data ? t.ad.ordersSub.replace("{n}", String(counts.data.all)).replace("{m}", String(needN)) : t.ad.loading} />

      {/* pipeline */}
      <div className="mb-4 grid gap-2.5 lg:grid-cols-[220px_1fr]">
        <button type="button" onClick={() => set({ tab: tab === "needs" ? "" : "needs", status: "" })} aria-pressed={tab === "needs"}
          className={cn("flex items-center gap-3 rounded-[18px] border px-4 py-3 text-left transition-all",
            tab === "needs" ? "border-accent bg-accent text-accent-fg shadow-[var(--shadow-lift)]" : needN > 0 ? "border-accent/50 bg-tint-0/60 hover:border-accent" : "border-border bg-surface hover:border-accent/50")}>
          <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-[12px]", tab === "needs" ? "bg-white/20" : "bg-accent text-accent-fg")}><Sparkles className="h-[18px] w-[18px]" /></span>
          <span className="min-w-0">
            <span className={cn("block text-[12.5px]", tab === "needs" ? "text-accent-fg/80" : "text-muted")}>{t.ax.tabs.needs}</span>
            <span className="block text-[24px] font-semibold leading-tight tabular-nums">{needN}</span>
          </span>
        </button>
        <div className="grid grid-cols-3 overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--shadow-soft)] sm:grid-cols-6">
          {FLOW.map((f, i) => {
            const on = tab === f.key;
            const n = counts.data?.[f.key];
            return (
              <button key={f.key} type="button" onClick={() => set({ tab: on ? "" : f.key, status: "" })} aria-pressed={on}
                className={cn("relative flex flex-col gap-1 px-3.5 py-3 text-left transition-colors", i > 0 && "border-l border-border", on ? "bg-ink text-ink-fg" : "hover:bg-tint-0/40")}>
                <span className={cn("flex items-center gap-1.5 text-[12px] [&>svg]:h-3.5 [&>svg]:w-3.5", on ? "text-ink-fg/75" : "text-muted")}>{f.icon}<span className="truncate">{t.ax.tabs[f.key]}</span></span>
                <span className="text-[20px] font-semibold leading-none tabular-nums">{n ?? "—"}</span>
                {i < FLOW.length - 2 && <span className={cn("absolute -right-[7px] top-1/2 z-10 hidden h-3 w-3 -translate-y-1/2 rotate-45 border-r border-t border-border sm:block", on ? "bg-ink" : "bg-surface")} aria-hidden />}
              </button>
            );
          })}
        </div>
      </div>

      {/* toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <SearchBox value={q} onChange={setQ} onSubmit={() => set({ q })} placeholder={t.admin.searchOrders} className="max-w-[420px]" />
        <Chips label={t.ad.kind} value={kind} onChange={(k) => set({ kind: k === "all" ? "" : k })}
          items={[{ key: "all", label: t.ad.kinds.all }, { key: "online", label: t.ad.kinds.online }, { key: "local", label: t.ad.kinds.local }]} />
        <div className="ml-auto w-full sm:w-[210px]">
          <PrettySelect value={pay || "all"} onValueChange={(v) => set({ payment_status: v === "all" ? "" : v })} aria-label={t.admin.payment}
            options={[{ value: "all", label: t.ax.payAll }, ...(Object.keys(t.ax.pay) as (keyof typeof t.ax.pay)[]).map((k) => ({ value: k, label: t.ax.pay[k] }))]} />
        </div>
      </div>
      {tab !== "all" && (
        <p className="mb-3 flex items-center gap-2 text-[13px] text-muted">
          <CircleDashed className="h-3.5 w-3.5" aria-hidden />{t.ad.showingTab.replace("{tab}", t.ax.tabs[tab])}
          <button type="button" className="text-accent hover:underline" onClick={() => set({ tab: "", status: "" })}>{t.ad.showAll}</button>
        </p>
      )}

      {data.isLoading ? <LoadingRows rows={8} /> : data.error ? <ErrorState message={errorMessage(data.error, t)} onRetry={() => data.refetch()} /> : !data.data?.items.length ? (
        <Empty icon={<Package />} title={filtered || tab !== "all" ? t.ad.noMatch : t.ad.noOrders} sub={filtered || tab !== "all" ? t.ad.noMatchSub : t.ad.noOrdersSub}
          action={(filtered || tab !== "all") && <button type="button" className="text-[13.5px] font-medium text-accent hover:underline" onClick={() => { setQ(""); router.replace("/admin/orders"); }}>{t.ad.resetFilters}</button>} />
      ) : (
        <>
          <OrderTable items={data.data.items} />
          <Pager page={page} total={data.data.total} size={SIZE} onPage={(p) => set({ page: String(p) })} />
        </>
      )}
    </>
  );
}

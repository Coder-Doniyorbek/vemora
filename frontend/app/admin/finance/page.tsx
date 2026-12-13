"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownLeft, Bot, CalendarRange, CheckCircle2, CircleDollarSign, Download, Hourglass, Landmark, ListChecks, PieChart, Receipt, RotateCcw, Wallet } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AdminHeader, Card, Chips, Empty, Kpi, Pill, usd } from "@/components/admin/kit";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Dialog, ErrorState, LoadingRows, Pager } from "@/components/ui/misc";
import { useAgo } from "@/features/admin/order-table";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { Payment } from "@/types/api";

type Summary = { currencies: Record<string, { gross_minor: number; deposits_minor: number; final_minor: number; full_minor: number; payments: number; refunded_minor: number; outstanding_minor: number; net_minor: number }>;
  ai_expenses_usd: string; net_estimate_note: string; by_service: { service: string; currency: string; amount_minor: number }[] };
type Refund = { id: number; order_id: number; order_number: string; payment_id: number; amount_minor: number; currency: string; status: string; reason: string; provider_refund_id: string | null; created_at: string };
type Tab = "payments" | "refunds" | "services" | "recon";
const PAY_TONE: Record<string, "ok" | "danger" | "warn" | "muted" | "info"> = { SUCCEEDED: "ok", FAILED: "danger", CANCELLED: "muted", REFUNDED: "warn", PROCESSING: "info", PENDING: "muted" };
const iso = (d: string) => (d ? new Date(d).toISOString() : "");

export default function Finance() {
  const { t } = useI18n();
  const F = t.ad.fi;
  const ago = useAgo();
  const { data: me } = useMe();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tab, setTab] = useState<Tab>("payments");
  const [status, setStatus] = useState("all");
  const [pg, setPg] = useState(1);
  const range = `${from ? `&date_from=${iso(from)}` : ""}${to ? `&date_to=${iso(to)}` : ""}`;
  const sum = useQuery({ queryKey: ["fin-sum", range], queryFn: () => api<Summary>(`/admin/finance/summary?x=1${range}`) });
  const pays = useQuery({ queryKey: ["fin-pay", status], queryFn: () => api<{ items: Payment[] }>(`/admin/finance/payments?page_size=100${status !== "all" ? `&status=${status}` : ""}`) });
  const refunds = useQuery({ queryKey: ["fin-ref"], queryFn: () => api<{ items: Refund[] }>("/admin/finance/refunds") });
  const recon = useQuery({ queryKey: ["fin-recon"], queryFn: () => api<{ stale_processing: Payment[]; amount_mismatches: unknown[]; ledger_drift: unknown[] }>("/admin/finance/reconciliation"), enabled: tab === "recon" });
  const [complete, setComplete] = useState<Refund | null>(null);
  const [refId, setRefId] = useState("");
  const openRefunds = (refunds.data?.items ?? []).filter((r) => ["REQUESTED", "APPROVED"].includes(r.status)).length;
  const ccys = Object.entries(sum.data?.currencies ?? {});
  const maxSvc = Math.max(1, ...(sum.data?.by_service ?? []).map((b) => b.amount_minor));

  return (
    <>
      <AdminHeader icon={<Wallet />} title={t.admin.finance} sub={F.sub}
        actions={<>
          <div className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 shadow-[var(--shadow-soft)]">
            <CalendarRange className="h-4 w-4 text-muted" aria-hidden />
            <Input type="date" aria-label={t.common.from} value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 w-[132px] border-0 bg-transparent px-1 text-[12.5px] focus:ring-0" />
            <span className="text-muted">—</span>
            <Input type="date" aria-label="—" value={to} onChange={(e) => setTo(e.target.value)} className="h-8 w-[132px] border-0 bg-transparent px-1 text-[12.5px] focus:ring-0" />
          </div>
          <Button asChild variant="outline" size="sm"><a href={`/api/v1/admin/finance/export.csv?x=1${range}`}><Download className="h-4 w-4" aria-hidden />CSV</a></Button>
        </>} />

      {sum.isLoading ? <LoadingRows /> : sum.error || !sum.data ? <ErrorState message={errorMessage(sum.error, t)} onRetry={() => sum.refetch()} /> : (
        <>
          {ccys.length === 0 && (
            <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
              <Kpi icon={<CircleDollarSign />} label={t.admin.gross} value="0" hint={F.noMoney} />
              <Kpi icon={<Hourglass />} compact tint={5} label={t.admin.outstanding} value="0" />
              <Kpi icon={<RotateCcw />} tint={2} label={t.admin.refunded} value="0" />
              <Kpi icon={<Bot />} tint={1} label={t.admin.aiExpenses} value={usd(sum.data.ai_expenses_usd)} />
            </div>
          )}
          {ccys.map(([ccy, m]) => (
            <div key={ccy} className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
              <Kpi icon={<CircleDollarSign />} compact tone="accent" label={`${t.admin.gross} · ${ccy}`} value={<Money minor={m.gross_minor} currency={ccy} />} hint={F.payments.replace("{n}", String(m.payments))} />
              <Kpi icon={<Landmark />} compact tint={3} label={t.admin.net} value={<Money minor={m.net_minor} currency={ccy} />} />
              <Kpi icon={<ArrowDownLeft />} compact tint={2} label={t.admin.deposits} value={<Money minor={m.deposits_minor} currency={ccy} />} />
              <Kpi icon={<Hourglass />} tint={5} label={t.admin.outstanding} value={<Money minor={m.outstanding_minor} currency={ccy} />} />
              <Kpi icon={<RotateCcw />} compact tint={4} label={t.admin.refunded} value={<Money minor={m.refunded_minor} currency={ccy} />} />
            </div>
          ))}
          {ccys.length > 0 && (
            <p className="mb-4 flex items-center gap-2 text-[12.5px] text-muted"><Bot className="h-3.5 w-3.5 text-accent" aria-hidden />{t.admin.aiExpenses}: <b className="text-fg">{usd(sum.data.ai_expenses_usd)}</b> · {F.netNote}</p>
          )}
        </>
      )}

      <div className="mb-3">
        <Chips label={t.admin.finance} value={tab} onChange={setTab} items={[
          { key: "payments", label: t.dash.payments, icon: <Receipt /> },
          { key: "refunds", label: t.admin.refund, icon: <RotateCcw />, count: openRefunds || undefined, tone: openRefunds ? "accent" : undefined },
          { key: "services", label: t.admin.byService, icon: <PieChart /> },
          { key: "recon", label: t.admin.reconciliation, icon: <ListChecks /> },
        ]} />
      </div>

      {tab === "payments" && (
        <>
          <div className="mb-3">
            <Chips label={t.common.status} value={status} onChange={(v) => { setStatus(v); setPg(1); }}
              items={["all", "SUCCEEDED", "PROCESSING", "PENDING", "FAILED", "REFUNDED"].map((k) => ({ key: k, label: k === "all" ? t.common.all : (F.st as Record<string, string>)[k] ?? k }))} />
          </div>
          {pays.isLoading ? <LoadingRows /> : !pays.data?.items.length ? <Empty icon={<Receipt />} title={F.noPayments} /> : (<>
            <ul className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
              {pays.data.items.slice((pg - 1) * 12, pg * 12).map((p) => (
                <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3 md:grid-cols-[minmax(0,1fr)_150px_130px_110px]">
                  <span className="min-w-0">
                    <Link href={`/admin/orders/${p.order_id}`} className="text-[13.5px] font-medium hover:text-accent">#{p.order_number}</Link>
                    <span className="block truncate text-[12px] text-muted">{p.customer_email} · {ago(p.created_at)}</span>
                  </span>
                  <span className="hidden text-[12.5px] md:block"><span className="font-medium capitalize">{p.provider.toLowerCase()}</span> <span className="text-muted">· {(F.kinds as Record<string, string>)[p.kind] ?? p.kind}</span></span>
                  <span className="text-right"><Money minor={p.amount_minor} currency={p.currency} className="text-[14px] font-semibold" /></span>
                  <span className="hidden justify-self-end md:block"><Pill tone={PAY_TONE[p.status] ?? "muted"}>{(F.st as Record<string, string>)[p.status] ?? p.status}</Pill></span>
                </li>
              ))}
            </ul>
            <Pager page={pg} total={pays.data.items.length} size={12} onPage={setPg} />
          </>)}
        </>
      )}

      {tab === "refunds" && (refunds.isLoading ? <LoadingRows /> : !refunds.data?.items.length ? <Empty icon={<RotateCcw />} title={F.noRefunds} /> : (
        <ul className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
          {refunds.data.items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
              <span className="min-w-0 flex-1">
                <Link href={`/admin/orders/${r.order_id}`} className="text-[13.5px] font-medium hover:text-accent">#{r.order_number}</Link>
                <span className="block truncate text-[12px] text-muted">{r.reason || "—"} · {ago(r.created_at)}{r.provider_refund_id ? ` · ${r.provider_refund_id}` : ""}</span>
              </span>
              <Money minor={r.amount_minor} currency={r.currency} className="font-semibold" />
              <Pill tone={r.status === "COMPLETED" ? "ok" : r.status === "REJECTED" ? "danger" : "accent"}>{r.status}</Pill>
              {me?.permissions.includes("finance.manage") && ["REQUESTED", "APPROVED"].includes(r.status) && <Button size="sm" variant="outline" onClick={() => setComplete(r)}>{t.admin.completeRefund}</Button>}
            </li>
          ))}
        </ul>
      ))}

      {tab === "services" && (
        <Card title={t.admin.byService} icon={<PieChart />}>
          {sum.data?.by_service.length ? (
            <ul className="space-y-3">
              {sum.data.by_service.map((b, i) => (
                <li key={i}>
                  <div className="flex justify-between gap-3 text-[13px]"><span className="truncate">{b.service}</span><Money minor={b.amount_minor} currency={b.currency} className="font-semibold" /></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent" style={{ width: `${(b.amount_minor / maxSvc) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          ) : <p className="text-[13.5px] text-muted">{F.noMoney}</p>}
        </Card>
      )}

      {tab === "recon" && (recon.isLoading ? <LoadingRows /> : recon.data && (
        <div className="grid gap-3 md:grid-cols-3">
          <ReconTile ok={!recon.data.stale_processing.length} title={F.stale} n={recon.data.stale_processing.length} hint={F.staleHint} />
          <ReconTile ok={!recon.data.amount_mismatches.length} title={F.mismatch} n={recon.data.amount_mismatches.length} hint={F.mismatchHint} />
          <ReconTile ok={!recon.data.ledger_drift.length} title={F.drift} n={recon.data.ledger_drift.length} hint={F.driftHint} />
          {(recon.data.stale_processing.length + recon.data.amount_mismatches.length + recon.data.ledger_drift.length) > 0 && (
            <details className="rounded-[16px] border border-border bg-surface p-4 md:col-span-3">
              <summary className="cursor-pointer text-[13px] font-medium">{F.details}</summary>
              <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap text-[11.5px] text-muted">{JSON.stringify(recon.data, null, 2)}</pre>
            </details>
          )}
        </div>
      ))}

      <Dialog open={!!complete} onOpenChange={(o) => !o && setComplete(null)} title={t.admin.completeRefund}
        footer={<Button onClick={async () => { try { await api(`/admin/orders/${complete!.order_id}/refunds/${complete!.id}/complete`, { body: { provider_refund_id: refId } }); setComplete(null); setRefId(""); void refunds.refetch(); void sum.refetch(); toast.success(t.common.saved); } catch (e) { toast.error(errorMessage(e, t)); } }} disabled={!refId}>{t.common.confirm}</Button>}>
        <p className="mb-3 text-[13.5px] text-muted">{F.refundHelp}</p>
        <Input aria-label={t.admin.providerRefId} placeholder={t.admin.providerRefId} value={refId} onChange={(e) => setRefId(e.target.value)} />
      </Dialog>
    </>
  );
}

function ReconTile({ ok, title, n, hint }: { ok: boolean; title: string; n: number; hint: string }) {
  const icon: ReactNode = ok ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />;
  return (
    <div className={cn("rounded-[18px] border p-4", ok ? "border-ok/30 bg-tint-1/40" : "border-warn/40 bg-tint-5/60")}>
      <p className={cn("flex items-center gap-2 font-semibold", ok ? "text-ok" : "text-warn")}>{icon}{title}<span className="ml-auto text-[20px] tabular-nums text-fg">{n}</span></p>
      <p className="mt-1 text-[12.5px] text-muted">{hint}</p>
    </div>
  );
}

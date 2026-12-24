"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Money } from "@/components/domain";
import { BarChart3, Bot, CalendarRange, Clock, Package, TrendingUp, XCircle } from "lucide-react";
import { AdminHeader, Card, Chips, Kpi } from "@/components/admin/kit";
import { Input } from "@/components/ui/field";
import { ErrorState, LoadingRows, Notice } from "@/components/ui/misc";
import { AdsCard } from "@/features/admin/ads-card";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";

type A = { orders: { date: string; count: number }[]; revenue: { date: string; currency: string; amount_minor: number }[]; popular_services: { slug: string; name: string; orders: number }[];
  orders_total: number; cancellation_rate: number | null; avg_completion_hours: number | null; outstanding: { currency: string; amount_minor: number }[];
  ai: { success_rate: number | null; fallback_rate: number | null; cost_usd: string; cost_per_ai_order_usd: string | null }; profit_note: string };

const axis = { stroke: "var(--muted)", fontSize: 12, tickLine: false, axisLine: false } as const;
const tip = { contentStyle: { background: "var(--raised)", border: "1px solid var(--border)", borderRadius: 8, color: "var(--fg)" } };

export default function Analytics() {
  const { t } = useI18n();
  const [g, setG] = useState("day");
  const [ccy, setCcy] = useState("UZS");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const range = `${from ? `&date_from=${new Date(from).toISOString()}` : ""}${to ? `&date_to=${new Date(to).toISOString()}` : ""}`;
  const q = useQuery({ queryKey: ["analytics", g, ccy, range], queryFn: () => api<A>(`/admin/analytics?granularity=${g}&currency=${ccy}${range}`) });
  const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
  return (
    <>
      <AdminHeader icon={<BarChart3 />} title={t.admin.analytics} sub={t.ad.an.sub}
        actions={<div className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 shadow-[var(--shadow-soft)]">
          <CalendarRange className="h-4 w-4 text-muted" aria-hidden />
          <Input type="date" aria-label={t.common.from} value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 w-[132px] border-0 bg-transparent px-1 text-[12.5px] focus:ring-0" />
          <span className="text-muted">—</span>
          <Input type="date" aria-label="—" value={to} onChange={(e) => setTo(e.target.value)} className="h-8 w-[132px] border-0 bg-transparent px-1 text-[12.5px] focus:ring-0" />
        </div>} />
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <Chips label={t.admin.granularity} value={g} onChange={setG} items={[{ key: "day", label: t.admin.day }, { key: "week", label: t.admin.week }, { key: "month", label: t.admin.month }]} />
        <Chips label={t.admin.currency} value={ccy} onChange={setCcy} items={[{ key: "UZS", label: "UZS" }, { key: "USD", label: "USD" }]} />
      </div>
      {q.isLoading ? <LoadingRows rows={6} /> : q.error || !q.data ? <ErrorState message={errorMessage(q.error, t)} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            <Kpi icon={<Package />} label={t.admin.totalOrders} value={q.data.orders_total} />
            <Kpi icon={<XCircle />} tint={4} label={t.admin.cancellationRate} value={pct(q.data.cancellation_rate)} />
            <Kpi icon={<Clock />} tint={2} label={t.admin.avgCompletion} value={q.data.avg_completion_hours !== null ? t.admin.hours.replace("{n}", String(q.data.avg_completion_hours)) : "—"} />
            <Kpi icon={<TrendingUp />} tint={3} label={t.admin.successRate} value={pct(q.data.ai.success_rate)} hint={`${t.admin.fallbackRate}: ${pct(q.data.ai.fallback_rate)}`} />
            <Kpi icon={<Bot />} tint={5} label={t.admin.costPerOrder} value={q.data.ai.cost_per_ai_order_usd ? `$${q.data.ai.cost_per_ai_order_usd}` : "—"} hint={`Σ $${q.data.ai.cost_usd}`} />
          </div>
          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <Card title={t.admin.ordersChart}>
              {q.data.orders.length ? (
                <div className="h-56" role="img" aria-label={t.admin.ordersChart}>
                  <ResponsiveContainer><BarChart data={q.data.orders}><CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="date" {...axis} /><YAxis allowDecimals={false} {...axis} width={32} /><Tooltip {...tip} cursor={{ fill: "var(--raised)" }} /><Bar dataKey="count" fill="var(--accent)" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>
                </div>
              ) : <p className="py-10 text-center text-[13.5px] text-muted">{t.ad.an.noData}</p>}
            </Card>
            <Card title={`${t.admin.revenueChart} · ${ccy}`}>
              {q.data.revenue.length ? (
                <div className="h-56" role="img" aria-label={t.admin.revenueChart}>
                  <ResponsiveContainer><LineChart data={q.data.revenue.map((r) => ({ date: r.date, amount: r.amount_minor / 100 }))}><CartesianGrid stroke="var(--border)" vertical={false} /><XAxis dataKey="date" {...axis} /><YAxis {...axis} width={70} /><Tooltip {...tip} /><Line type="monotone" dataKey="amount" stroke="var(--accent)" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>
                </div>
              ) : <p className="py-10 text-center text-[13.5px] text-muted">{t.ad.an.noData}</p>}
            </Card>
            <Card title={t.admin.popular}>
              {q.data.popular_services.length ? <ul className="space-y-2 text-[14px]">{q.data.popular_services.map((s) => {
                const max = q.data.popular_services[0]!.orders;
                return <li key={s.slug}><div className="flex justify-between"><span>{s.name}</span><span className="tabular-nums">{s.orders}</span></div><div className="mt-1 h-1.5 rounded-full bg-raised"><div className="h-full rounded-full bg-accent" style={{ width: `${(s.orders / max) * 100}%` }} /></div></li>;
              })}</ul> : <p className="py-10 text-center text-[13.5px] text-muted">{t.ad.an.noData}</p>}
            </Card>
            <Card title={t.admin.outstanding}>
              {q.data.outstanding.length ? q.data.outstanding.map((o) => <p key={o.currency} className="text-[20px] font-semibold"><Money minor={o.amount_minor} currency={o.currency} /></p>) : <p className="text-muted">—</p>}
              <div className="mt-4"><Notice>{q.data.profit_note}</Notice></div>
            </Card>
          </div>
          <AdsCard range={range} currency={ccy} />
        </>
      )}
    </>
  );
}

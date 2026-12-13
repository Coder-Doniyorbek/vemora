"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Bot, CheckCircle2, CircleDollarSign, Coins, Inbox, MapPin, Package, Plus, Sparkles, Truck, Users, Wrench } from "lucide-react";
import Link from "next/link";
import { Bars, Card, Kpi, Pill, usd } from "@/components/admin/kit";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingRows } from "@/components/ui/misc";
import { OrderTable } from "@/features/admin/order-table";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { cn, date } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { OrderSummary } from "@/types/api";

type Overview = {
  customers: number; orders_total: number; orders_new_24h: number; awaiting_review: number; processing: number; completed: number; cancelled: number; ready_for_delivery: number;
  ai_jobs_running: number; ai_failures_7d: number; ai_spent_today_usd: string; integrations: Record<string, boolean>;
  needs_action: number; local_open: number; services_active: number; services_unpriced: number; contact_new_7d: number; orders_by_day: { date: string; count: number }[];
  finance?: { by_currency: Record<string, { revenue_minor: number; deposits_minor: number; outstanding_minor: number; refunded_minor: number }>; ai_expenses_total_usd: string };
  recent_orders: { id: number; order_number: string; title: string; status: string; customer_email: string; created_at: string; total_minor: number; currency: string }[];
};

export default function AdminOverview() {
  const { t, locale } = useI18n();
  const O = t.ad.ov;
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["admin-overview"], queryFn: () => api<Overview>("/admin/overview"), refetchInterval: 30_000 });
  if (q.isLoading) return <LoadingRows rows={6} />;
  if (q.error || !q.data) return <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} />;
  const d = q.data;
  const hour = new Date().getHours();
  const hello = hour < 11 ? O.morning : hour < 18 ? O.day : O.evening;
  const name = (me?.user.full_name || "").split(" ")[0];
  const days = d.orders_by_day.map((x) => ({ label: `${x.date.slice(8, 10)}.${x.date.slice(5, 7)}`, value: x.count }));
  const twoWeeks = d.orders_by_day.reduce((a, x) => a + x.count, 0);
  const attention = d.needs_action;
  const fin = d.finance ? Object.entries(d.finance.by_currency) : [];
  const recent: OrderSummary[] = d.recent_orders.slice(0, 6).map((o) => ({ ...o, is_custom: false, service_name: null, deposit_minor: 0, paid_minor: 0, remaining_minor: 0, payment_status: "UNPAID",
    deadline: null, updated_at: o.created_at, is_local: false, handover_method: null, handover_status: null }));
  const integrations = Object.entries(d.integrations);
  const okInt = integrations.filter(([, v]) => v).length;

  return (
    <>
      {/* greeting */}
      <section className="relative mb-5 overflow-hidden rounded-[24px] bg-[#18201d] px-6 py-5 text-white dark:bg-[#120f0d]">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-accent/25 blur-3xl" aria-hidden />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[12.5px] text-white/60">{date(new Date().toISOString(), locale)}</p>
            <h1 className="display mt-0.5 text-[26px] leading-tight">{hello}{name ? `, ${name}` : ""}</h1>
            <p className="mt-1 text-[13.5px] text-white/70">{attention > 0 ? O.attention.replace("{n}", String(attention)) : O.calm}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" className="bg-accent text-accent-fg hover:bg-accent/90"><Link href="/admin/orders?tab=needs"><Sparkles className="h-4 w-4" aria-hidden />{O.openQueue}</Link></Button>
            <Button asChild size="sm" variant="outline" className="border-white/20 bg-white/5 text-white hover:bg-white/10"><Link href="/admin/services/new"><Plus className="h-4 w-4" aria-hidden />{t.admin.newService}</Link></Button>
          </div>
        </div>
      </section>

      {/* attention */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi href="/admin/orders?tab=needs" icon={<Inbox />} label={t.ax.tabs.needs} value={d.needs_action} tone={d.needs_action ? "accent" : undefined} hint={O.newToday.replace("{n}", String(d.orders_new_24h))} />
        <Kpi href="/admin/orders?tab=delivery" icon={<Truck />} tint={2} label={t.admin.readyDelivery} value={d.ready_for_delivery} hint={O.inWork.replace("{n}", String(d.processing))} />
        <Kpi href="/admin/local-orders" icon={<MapPin />} tint={3} label={O.localOpen} value={d.local_open} hint={t.admin.localOrders} />
        <Kpi href="/admin/pricing" icon={<Coins />} tint={5} label={O.unpriced} value={d.services_unpriced} tone={d.services_unpriced ? "warn" : undefined} hint={O.activeServices.replace("{n}", String(d.services_active))} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <Card title={O.ordersTitle} icon={<Package />} action={<span className="text-[12.5px] text-muted">{O.twoWeeks.replace("{n}", String(twoWeeks))}</span>}>
          <Bars data={days} height={128} label={O.ordersTitle} />
          <div className="mt-2 flex justify-between text-[11px] text-muted"><span>{days[0]?.label}</span><span>{days[days.length - 1]?.label}</span></div>
          <dl className="mt-4 grid grid-cols-4 gap-2 border-t border-border pt-4 text-center">
            {([[t.admin.totalOrders, d.orders_total], [t.admin.completed, d.completed], [t.admin.cancelled, d.cancelled], [t.admin.customersCount, d.customers]] as const).map(([k, v]) => (
              <div key={k}><dt className="truncate text-[11.5px] text-muted">{k}</dt><dd className="text-[18px] font-semibold tabular-nums">{v}</dd></div>
            ))}
          </dl>
        </Card>

        <div className="grid gap-4">
          {d.finance && (
            <Card title={t.admin.finance} icon={<CircleDollarSign />} action={<Link href="/admin/finance" className="text-[12.5px] text-accent hover:underline">{O.more}</Link>}>
              {fin.length === 0 ? <p className="text-[13.5px] text-muted">{O.noPayments}</p> : fin.map(([ccy, m]) => (
                <div key={ccy} className="flex items-end justify-between gap-3 [&+&]:mt-3 [&+&]:border-t [&+&]:border-border [&+&]:pt-3">
                  <div><p className="text-[12px] text-muted">{t.admin.revenue} · {ccy}</p><Money minor={m.revenue_minor} currency={ccy} className="text-[22px] font-semibold" /></div>
                  <div className="text-right text-[12px] text-muted">
                    <p>{t.admin.outstanding}: <Money minor={m.outstanding_minor} currency={ccy} className="text-fg" /></p>
                    {m.refunded_minor > 0 && <p>{t.admin.refunded}: <Money minor={m.refunded_minor} currency={ccy} className="text-danger" /></p>}
                  </div>
                </div>
              ))}
            </Card>
          )}
          <Card title={t.admin.ai} icon={<Bot />} action={<Link href="/admin/ai" className="text-[12.5px] text-accent hover:underline">{O.more}</Link>}>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div><p className="text-[11.5px] text-muted">{O.aiRunning}</p><p className="text-[18px] font-semibold tabular-nums">{d.ai_jobs_running}</p></div>
              <div><p className="text-[11.5px] text-muted">{O.aiFailed}</p><p className={cn("text-[18px] font-semibold tabular-nums", d.ai_failures_7d > 0 && "text-danger")}>{d.ai_failures_7d}</p></div>
              <div><p className="text-[11.5px] text-muted">{O.aiToday}</p><p className="text-[18px] font-semibold tabular-nums">{usd(d.ai_spent_today_usd)}</p></div>
            </div>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <div>
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-[14.5px] font-semibold">{t.admin.recentOrders}</h2>
            <Link href="/admin/orders" className="inline-flex items-center gap-1 text-[12.5px] text-accent hover:underline">{O.allOrders}<ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
          </div>
          {recent.length ? <OrderTable items={recent} compact /> : <p className="rounded-[20px] border border-dashed border-border p-6 text-center text-[13.5px] text-muted">{t.ad.noOrders}</p>}
        </div>
        <div className="grid content-start gap-4">
          <Card title={O.shortcuts} icon={<Sparkles />} bodyClass="p-2">
            <ul className="grid grid-cols-2 gap-1">
              {([["/admin/services", <Wrench key="s" />, t.admin.services], ["/admin/pricing", <Coins key="p" />, t.admin.prices], ["/admin/customers", <Users key="c" />, t.admin.customers], ["/admin/inbox", <Inbox key="i" />, `${t.ad.ib.title}${d.contact_new_7d ? ` · ${d.contact_new_7d}` : ""}`]] as const).map(([href, icon, label]) => (
                <li key={href}><Link href={href} className="flex items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-[13px] hover:bg-tint-0/50 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:text-accent">{icon}<span className="truncate">{label}</span></Link></li>
              ))}
            </ul>
          </Card>
          <Card title={t.admin.integrations} icon={<CheckCircle2 />} action={<Pill tone={okInt === integrations.length ? "ok" : "muted"}>{okInt}/{integrations.length}</Pill>}>
            <ul className="flex flex-wrap gap-1.5">
              {integrations.map(([k, v]) => (
                <li key={k}><Pill tone={v ? "ok" : "muted"}><span className={cn("h-1.5 w-1.5 rounded-full", v ? "bg-ok" : "bg-muted/50")} />{(O.int as Record<string, string>)[k] ?? k}</Pill></li>
              ))}
            </ul>
            {okInt < integrations.length && <p className="mt-3 text-[12px] text-muted">{O.intHint}</p>}
          </Card>
        </div>
      </div>
    </>
  );
}

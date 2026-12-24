"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowLeft, CreditCard, Package, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { contactLine, telegramUrl } from "@/features/admin/contact";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { Card, Empty, Kpi, Pill, actionLabel } from "@/components/admin/kit";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { Confirm, ErrorState, LoadingRows } from "@/components/ui/misc";
import { OrderTable, useAgo } from "@/features/admin/order-table";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { date } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { OrderSummary, Payment } from "@/types/api";

type Detail = { id: number; email: string; telegram_only?: boolean; telegram_username?: string | null; full_name: string; is_active: boolean; email_verified: boolean; roles: string[]; created_at: string; last_login_at: string | null; phone: string | null; company: string | null; language: string; mfa_enabled: boolean;
  orders: OrderSummary[]; payments?: Payment[]; activity: { action: string; ip: string | null; success: boolean; created_at: string }[] };

export default function CustomerDetail() {
  const { t, locale } = useI18n();
  const C = t.ad.cu;
  const ago = useAgo();
  const { id } = useParams<{ id: string }>();
  const { data: me } = useMe();
  const can = (p: string) => !!me?.permissions.includes(p);
  const q = useQuery({ queryKey: ["customer", id], queryFn: () => api<Detail>(`/admin/customers/${id}`) });
  if (q.isLoading) return <LoadingRows />;
  if (q.error || !q.data) return <ErrorState message={errorMessage(q.error, t)} />;
  const c = q.data;
  const run = async (path: string, body: unknown = {}) => { try { await api(path, { body }); void q.refetch(); toast.success(t.common.saved); } catch (e) { toast.error(errorMessage(e, t)); } };
  const paid = (c.payments ?? []).filter((p) => p.status === "SUCCEEDED").reduce((a, p) => a + (p.currency === "UZS" ? p.amount_minor : 0), 0);
  const initials = (c.full_name || contactLine(c)).split(/[\s@.]+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const staffRoles = c.roles.filter((r) => r !== "CUSTOMER");
  return (
    <>
      <Link href="/admin/customers" className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" aria-hidden />{t.admin.customers}</Link>
      <section className="mb-4 flex flex-wrap items-center gap-4 rounded-[20px] border border-border bg-surface p-5 shadow-[var(--shadow-soft)]">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-accent text-[18px] font-semibold text-accent-fg">{initials}</span>
        <div className="min-w-0 flex-1">
          <h1 className="display truncate text-[24px] leading-tight">{c.full_name || contactLine(c)}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-muted">{telegramUrl(c) ? <a href={telegramUrl(c)!} target="_blank" rel="noopener noreferrer" className="text-accent underline-offset-4 hover:underline">{contactLine(c)}</a> : contactLine(c)}
            {staffRoles.map((r) => <Pill key={r} tone="info">{r}</Pill>)}
            {!c.is_active ? <Pill tone="danger">{t.admin.disabledLabel}</Pill> : c.email_verified ? <Pill tone="ok">✓ {t.admin.emailVerified}</Pill> : <Pill tone="warn">{t.admin.unverified}</Pill>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!c.email_verified && can("customers.manage") && <Button size="sm" variant="outline" onClick={() => run(`/admin/customers/${c.id}/verify-email`)}>{t.admin.verifyEmail}</Button>}
          {can("customers.manage") && (c.is_active
            ? <Confirm danger title={t.admin.disable} body={c.email} confirmLabel={t.admin.disable} onConfirm={() => run(`/admin/customers/${c.id}/disable`)} trigger={<Button size="sm" variant="danger">{t.admin.disable}</Button>} />
            : <Button size="sm" variant="outline" onClick={() => run(`/admin/customers/${c.id}/restore`)}>{t.admin.enable}</Button>)}
        </div>
      </section>

      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi icon={<Package />} label={t.admin.orders} value={c.orders.length} />
        <Kpi icon={<CreditCard />} tint={3} label={t.common.paid} value={paid ? <Money minor={paid} currency="UZS" /> : "—"} />
        <Kpi icon={<UserRound />} tint={2} label={C.joined} value={<span className="text-[17px]">{date(c.created_at, locale)}</span>} />
        <Kpi icon={<Activity />} tint={5} label={t.admin.lastLogin} value={<span className="text-[17px]">{c.last_login_at ? ago(c.last_login_at) : "—"}</span>} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_320px] xl:items-start">
        <div className="space-y-4">
          {c.orders.length ? <OrderTable items={c.orders.map((o) => ({ ...o, customer_email: c.email }))} showCustomer={false} compact /> : <Empty icon={<Package />} title={C.noOrders} />}
          {c.payments && c.payments.length > 0 && (
            <Card title={t.dash.payments} icon={<CreditCard />} bodyClass="p-0">
              <ul className="divide-y divide-border text-[13px]">
                {c.payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <span className="min-w-0"><span className="font-medium capitalize">{p.provider.toLowerCase()}</span> <span className="text-muted">· {p.reference} · {date(p.created_at, locale)}</span></span>
                    <span className="flex items-center gap-2"><Money minor={p.amount_minor} currency={p.currency} className="font-semibold" /><Pill tone={p.status === "SUCCEEDED" ? "ok" : p.status === "FAILED" ? "danger" : "muted"}>{(t.ad.fi.st as Record<string, string>)[p.status] ?? p.status}</Pill></span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <aside className="space-y-4">
          <Card title={t.dash.profile} icon={<UserRound />}>
            <dl className="space-y-2 text-[13px]">
              {([[t.dash.phone, c.phone], [t.dash.company, c.company], [t.dash.language, c.language], [t.dash.mfa, c.mfa_enabled ? t.dash.mfaOn : t.dash.mfaOff]] as [string, string | null][]).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="truncate text-right">{v || "—"}</dd></div>
              ))}
            </dl>
            <p className="mt-3 text-[11.5px] text-muted">{t.admin.secretsNote}</p>
          </Card>
          {can("staff.manage") && (
            <Card title={t.admin.staffRole} icon={<ShieldCheck />}>
              <div className="flex flex-wrap gap-2">
                {(["SUPPORT", "ADMIN", "SUPER_ADMIN"] as const).map((r) => {
                  const has = c.roles.includes(r);
                  return <Confirm key={r} danger={has} title={`${has ? t.admin.revokeRole : t.admin.grant} ${r}`} confirmLabel={t.common.confirm} onConfirm={() => run(`/admin/customers/${c.id}/roles`, { role: r, grant: !has })}
                    trigger={<Button size="sm" variant={has ? "secondary" : "outline"}>{has ? "✓ " : ""}{r}</Button>} />;
                })}
              </div>
            </Card>
          )}
          <Card title={t.admin.activity} icon={<Activity />}>
            {c.activity.length ? (
              <ul className="space-y-2 text-[12.5px]">{c.activity.slice(0, 10).map((a, i) => (
                <li key={i} className="flex items-center justify-between gap-2"><span className={a.success ? "" : "text-danger"} title={a.action}>{actionLabel(t.ad.acts as Record<string, string>, a.action)}</span><span className="shrink-0 text-muted">{ago(a.created_at)}</span></li>
              ))}</ul>
            ) : <p className="text-[13px] text-muted">—</p>}
          </Card>
        </aside>
      </div>
    </>
  );
}

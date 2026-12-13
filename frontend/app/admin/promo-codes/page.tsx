"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { CalendarClock, Copy, Plus, Tag, Users } from "lucide-react";
import { AdminHeader, Empty, Pill } from "@/components/admin/kit";
import { Dialog, LoadingRows, Switch } from "@/components/ui/misc";
import { cn } from "@/lib/format";
import { MoneyInput } from "@/features/admin/money-input";
import { api, errorMessage } from "@/lib/api";
import { date } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";

type Promo = { id: number; code: string; percent_off: number | null; amount_off_minor: number | null; currency: string | null; max_uses: number | null; max_uses_per_user: number; min_order_minor: number; valid_from: string | null; valid_until: string | null; is_active: boolean; service_ids: number[]; uses: number };
const blank: Promo = { id: 0, code: "", percent_off: 10, amount_off_minor: null, currency: null, max_uses: null, max_uses_per_user: 1, min_order_minor: 0, valid_from: null, valid_until: null, is_active: true, service_ids: [], uses: 0 };

export default function Promos() {
  const { t, locale } = useI18n();
  const q = useQuery({ queryKey: ["promos"], queryFn: () => api<{ items: Promo[] }>("/admin/promo-codes") });
  const [p, setP] = useState<Promo | null>(null);
  const [kind, setKind] = useState<"pct" | "amt">("pct");
  async function save() {
    if (!p) return;
    const { id, uses, ...body } = p; void uses;
    if (kind === "pct") { body.amount_off_minor = null; body.currency = null; } else { body.percent_off = null; body.currency = body.currency ?? "UZS"; }
    try { await api(id ? `/admin/promo-codes/${id}` : "/admin/promo-codes", { method: id ? "PUT" : "POST", body }); setP(null); void q.refetch(); } catch (e) { toast.error(errorMessage(e, t)); }
  }
  return (
    <>
      <AdminHeader icon={<Tag />} title={t.admin.promos} sub={t.ad.pm.sub}
        actions={<Button onClick={() => { setKind("pct"); setP(blank); }}><Plus className="h-4 w-4" aria-hidden />{t.admin.newPromo}</Button>} />
      {q.isLoading ? <LoadingRows /> : !q.data?.items.length ? (
        <Empty icon={<Tag />} title={t.ad.pm.empty} sub={t.ad.pm.emptySub} action={<Button size="sm" onClick={() => { setKind("pct"); setP(blank); }}><Plus className="h-4 w-4" />{t.admin.newPromo}</Button>} />
      ) : (
        <ul className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {q.data.items.map((x) => {
            const expired = !!x.valid_until && new Date(x.valid_until) < new Date();
            const live = x.is_active && !expired;
            const used = x.max_uses ? Math.min(100, Math.round((x.uses / x.max_uses) * 100)) : null;
            return (
              <li key={x.id}>
                <button type="button" onClick={() => { setKind(x.percent_off ? "pct" : "amt"); setP(x); }}
                  className={cn("relative flex w-full overflow-hidden rounded-[20px] border bg-surface text-left shadow-[var(--shadow-soft)] transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]", live ? "border-accent/40" : "border-border opacity-75")}>
                  <span className={cn("flex w-[104px] shrink-0 flex-col items-center justify-center border-r border-dashed px-3 py-4", live ? "border-accent/40 bg-tint-0/60" : "border-border bg-raised/50")}>
                    <span className="text-[26px] font-semibold leading-none tabular-nums">{x.percent_off ? `${x.percent_off}%` : Math.round((x.amount_off_minor ?? 0) / 100).toLocaleString("ru-RU")}</span>
                    <span className="mt-1 text-[11px] text-muted">{x.percent_off ? t.ad.pm.off : x.currency}</span>
                  </span>
                  <span className="min-w-0 flex-1 p-4">
                    <span className="flex items-center gap-2"><code className="truncate text-[15px] font-bold tracking-wider">{x.code}</code><Copy className="h-3.5 w-3.5 text-muted" aria-hidden /></span>
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      <Pill tone={live ? "ok" : expired ? "danger" : "muted"}>{live ? t.admin.active : expired ? t.ad.pm.expired : t.ad.pm.paused}</Pill>
                      {x.valid_until && <Pill><CalendarClock />{date(x.valid_until, locale)}</Pill>}
                      <Pill><Users />{x.max_uses_per_user}×</Pill>
                    </span>
                    <span className="mt-3 block text-[12px] text-muted">{t.admin.uses}: <b className="tabular-nums text-fg">{x.uses}{x.max_uses ? ` / ${x.max_uses}` : ""}</b></span>
                    {used !== null && <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-raised"><span className="block h-full rounded-full bg-accent" style={{ width: `${used}%` }} /></span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {p && (
        <Dialog open onOpenChange={(o) => !o && setP(null)} title={p.id ? p.code : t.admin.newPromo} footer={<Button onClick={save}>{t.common.save}</Button>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.admin.code} className="sm:col-span-2">{(id) => <Input id={id} value={p.code} onChange={(e) => setP({ ...p, code: e.target.value.toUpperCase() })} />}</Field>
            <Field label={t.dash.discount}>{(id) => <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as "pct" | "amt")}><option value="pct">{t.admin.percentOff}</option><option value="amt">{t.admin.amountOff}</option></Select>}</Field>
            {kind === "pct" ? <Field label="%">{(id) => <Input id={id} type="number" min={1} max={100} value={p.percent_off ?? ""} onChange={(e) => setP({ ...p, percent_off: Number(e.target.value) })} />}</Field>
              : <Field label={`${t.common.amount} (${p.currency ?? "UZS"})`}>{(id) => <MoneyInput id={id} value={p.amount_off_minor ?? 0} onChange={(m) => setP({ ...p, amount_off_minor: m })} />}</Field>}
            {kind === "amt" && <Field label={t.admin.currency}>{(id) => <Select id={id} value={p.currency ?? "UZS"} onChange={(e) => setP({ ...p, currency: e.target.value })}><option>UZS</option><option>USD</option></Select>}</Field>}
            <Field label={t.admin.maxUses}>{(id) => <Input id={id} type="number" min={1} value={p.max_uses ?? ""} onChange={(e) => setP({ ...p, max_uses: e.target.value ? Number(e.target.value) : null })} />}</Field>
            <Field label={t.admin.perUser}>{(id) => <Input id={id} type="number" min={1} value={p.max_uses_per_user} onChange={(e) => setP({ ...p, max_uses_per_user: Number(e.target.value) })} />}</Field>
            <Field label={t.admin.validFrom}>{(id) => <Input id={id} type="date" value={p.valid_from?.slice(0, 10) ?? ""} onChange={(e) => setP({ ...p, valid_from: e.target.value ? new Date(e.target.value).toISOString() : null })} />}</Field>
            <Field label={t.admin.validUntil}>{(id) => <Input id={id} type="date" value={p.valid_until?.slice(0, 10) ?? ""} onChange={(e) => setP({ ...p, valid_until: e.target.value ? new Date(e.target.value).toISOString() : null })} />}</Field>
            <div className="sm:col-span-2"><Switch label={t.admin.active} checked={p.is_active} onCheckedChange={(v) => setP({ ...p, is_active: v })} /></div>
          </div>
        </Dialog>
      )}
    </>
  );
}

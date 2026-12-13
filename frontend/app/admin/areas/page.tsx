"use client";

import { useQuery } from "@tanstack/react-query";
import { Info, Lock, Map as MapIcon, MapPin, Pencil, Plus, Store, Users, Wrench } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AdminHeader, Empty, Pill } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Dialog, ErrorState, LoadingRows, Switch } from "@/components/ui/misc";
import { PrettySelect } from "@/components/ui/pretty-select";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { AdminArea, Translatable } from "@/types/api";

type Form = {
  id?: number; slug: string; kind: AdminArea["kind"]; name: Translatable; region: string; district: string; locality: string; is_active: boolean;
  local_services_enabled: boolean; provider_id: number | null; rules: Translatable; pickup_address: string; sort_order: number;
};
const EMPTY: Form = { slug: "", kind: "LOCALITY", name: { uz: "", en: "", ru: "" }, region: "Jizzax viloyati", district: "", locality: "", is_active: true,
  local_services_enabled: false, provider_id: null, rules: { uz: "", en: "", ru: "" }, pickup_address: "", sort_order: 50 };
const toForm = (a: AdminArea): Form => ({ id: a.id, slug: a.slug, kind: a.kind, name: a.name, region: a.region, district: a.district, locality: a.locality, is_active: a.is_active,
  local_services_enabled: a.local_services_enabled, provider_id: a.provider_id, rules: a.rules, pickup_address: a.pickup_address ?? "", sort_order: a.sort_order });

export default function AreasPage() {
  const { t, locale } = useI18n();
  const A = t.biz.areas;
  const Z = t.ad.ar;
  const { data: me } = useMe();
  const canEdit = !!me?.permissions.includes("settings.manage");
  const q = useQuery({ queryKey: ["admin-areas"], queryFn: () => api<{ items: AdminArea[] }>("/admin/areas") });
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const items = q.data?.items ?? [];
  const live = items.filter((a) => a.is_active && a.local_services_enabled);

  async function put(f: Form, quiet = false) {
    const { id, ...body } = f;
    await api(id ? `/admin/areas/${id}` : "/admin/areas", { method: id ? "PUT" : "POST", body: { ...body, pickup_address: body.pickup_address ?? "" } });
    if (!quiet) toast.success(t.common.saved);
    await q.refetch();
  }
  async function save() {
    if (!form) return;
    setBusy(true);
    try { await put(form); setForm(null); } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }
  async function quick(a: AdminArea, patch: Partial<Form>) {
    try { await put({ ...toForm(a), ...patch }, true); toast.success(t.common.saved); } catch (e) { toast.error(errorMessage(e, t)); }
  }

  return (
    <>
      <AdminHeader icon={<MapIcon />} title={A.title} sub={Z.sub.replace("{n}", String(items.length)).replace("{m}", String(live.length))}
        actions={canEdit && <Button onClick={() => setForm({ ...EMPTY })}><Plus className="h-4 w-4" aria-hidden />{A.add}</Button>} />

      <div className="grid gap-4 xl:grid-cols-[1fr_300px] xl:items-start">
        <div className="min-w-0">
          {q.isLoading ? <LoadingRows /> : q.error ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} /> : !items.length ? (
            <Empty icon={<MapPin />} title={Z.empty} sub={Z.emptySub} action={canEdit && <Button size="sm" onClick={() => setForm({ ...EMPTY })}><Plus className="h-4 w-4" />{A.add}</Button>} />
          ) : (
            <ul className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
              {items.map((a) => {
                const on = a.is_active && a.local_services_enabled;
                return (
                  <li key={a.id} className={cn("flex min-w-0 flex-col rounded-[20px] border bg-surface shadow-[var(--shadow-soft)]", on ? "border-accent/40" : "border-border")}>
                    <div className="flex items-start gap-3 p-4">
                      <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-[14px]", on ? "bg-accent text-accent-fg" : "bg-raised text-muted")}><MapPin className="h-5 w-5" aria-hidden /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[16px] font-semibold" title={a.name[locale] || a.name.uz}>{a.name[locale] || a.name.uz}</p>
                        <div className="mt-1 flex min-w-0 items-center gap-2">
                          <Pill tone={on ? "ok" : a.is_active ? "warn" : "muted"} className="shrink-0">{on ? Z.live : a.is_active ? Z.onlyListed : A.inactive}</Pill>
                          <p className="min-w-0 truncate text-[12.5px] text-muted">{A.kinds[a.kind]}{[a.locality, a.district, a.region].some(Boolean) ? ` · ${[a.locality, a.district, a.region].filter(Boolean).join(", ")}` : ""}</p>
                        </div>
                      </div>
                      {canEdit && <button type="button" onClick={() => setForm(toForm(a))} className="grid h-9 w-9 place-items-center rounded-[10px] text-muted hover:bg-raised hover:text-accent" aria-label={A.edit} title={A.edit}><Pencil className="h-4 w-4" /></button>}
                    </div>
                    <dl className="grid grid-cols-3 border-y border-border text-center">
                      <Fact icon={<Wrench />} label={Z.factSvc} value={a.service_count} />
                      <Fact icon={<Store />} label={Z.pickup} value={a.pickup_address ? <Lock className="mx-auto h-4 w-4 text-ok" aria-label={Z.pickupSet} /> : "—"} />
                      <Fact icon={<Users />} label={Z.factOwner} value={a.provider_id ? Z.staff : Z.you} />
                    </dl>
                    <div className="space-y-1 px-4 py-2.5">
                      <Switch label={A.active} checked={a.is_active} disabled={!canEdit} onCheckedChange={(v) => quick(a, { is_active: v })} />
                      <Switch label={A.local} checked={a.local_services_enabled} disabled={!canEdit} onCheckedChange={(v) => quick(a, { local_services_enabled: v })} />
                    </div>
                    {(a.rules[locale] || a.rules.uz) && <p className="mx-4 mb-3 rounded-[12px] bg-bg/70 px-3 py-2 text-[12.5px] text-muted">{a.rules[locale] || a.rules.uz}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside className="rounded-[20px] border border-border bg-surface p-5 shadow-[var(--shadow-soft)]">
          <p className="flex items-center gap-2 font-semibold"><Info className="h-4 w-4 text-accent" aria-hidden />{Z.howTitle}</p>
          <ol className="mt-3 space-y-3 text-[13px] leading-relaxed text-muted">
            {Z.how.map((x, i) => (
              <li key={i} className="flex gap-2.5"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-tint-0 text-[11px] font-semibold text-accent">{i + 1}</span><span>{x}</span></li>
            ))}
          </ol>
          <Link href="/admin/local-orders" className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-accent hover:underline"><MapPin className="h-3.5 w-3.5" aria-hidden />{t.admin.localOrders} →</Link>
        </aside>
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)} title={form?.id ? A.edit : A.add} wide
        footer={<><Button variant="ghost" onClick={() => setForm(null)}>{t.common.cancel}</Button><Button onClick={save} loading={busy}>{t.common.save}</Button></>}>
        {form && (
          <div className="space-y-5">
            <Section title={Z.secName}>
              <div className="grid gap-3 sm:grid-cols-3">
                {(["uz", "en", "ru"] as const).map((l) => (
                  <Field key={l} label={l.toUpperCase()}>{(id) => <Input id={id} value={form.name[l]} onChange={(e) => set("name", { ...form.name, [l]: e.target.value })} maxLength={120} />}</Field>
                ))}
              </div>
            </Section>
            <Section title={Z.secPlace}>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={A.region}>{(id) => <Input id={id} value={form.region} onChange={(e) => set("region", e.target.value)} maxLength={120} />}</Field>
                <Field label={A.district}>{(id) => <Input id={id} value={form.district} onChange={(e) => set("district", e.target.value)} maxLength={120} />}</Field>
                <Field label={A.locality}>{(id) => <Input id={id} value={form.locality} onChange={(e) => set("locality", e.target.value)} maxLength={120} />}</Field>
                <Field label={A.kind}>{(id) => <PrettySelect id={id} value={form.kind} onValueChange={(v) => set("kind", v as Form["kind"])} options={(Object.keys(A.kinds) as Form["kind"][]).map((k) => ({ value: k, label: A.kinds[k] }))} />}</Field>
                <Field label={A.slug}>{(id) => <Input id={id} value={form.slug} onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} maxLength={80} />}</Field>
                <Field label={A.provider}>{(id) => <PrettySelect id={id} value={form.provider_id ? String(form.provider_id) : "owner"} onValueChange={(v) => set("provider_id", v === "owner" ? null : Number(v))}
                  options={[{ value: "owner", label: A.owner }, ...(me ? [{ value: String(me.user.id), label: me.user.full_name || me.user.email }] : [])]} />}</Field>
              </div>
            </Section>
            <Section title={Z.secWork}>
              <div className="grid gap-1 sm:grid-cols-2">
                <Switch label={A.active} checked={form.is_active} onCheckedChange={(v) => set("is_active", v)} />
                <Switch label={A.local} checked={form.local_services_enabled} onCheckedChange={(v) => set("local_services_enabled", v)} />
              </div>
              <Field label={`${A.rules} (uz)`} optional={t.common.optional} className="mt-2">{(id) => <Input id={id} value={form.rules.uz} onChange={(e) => set("rules", { ...form.rules, uz: e.target.value })} maxLength={300} />}</Field>
            </Section>
            <Section title={<span className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" aria-hidden />{A.pickup}</span>}>
              <Textarea aria-label={A.pickup} value={form.pickup_address} onChange={(e) => set("pickup_address", e.target.value)} maxLength={1000} className="min-h-[68px]" />
              <p className="mt-1.5 text-[12.5px] text-muted">{A.pickupHint}</p>
            </Section>
          </div>
        )}
      </Dialog>
    </>
  );
}

function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="px-2 py-2.5 [&+&]:border-l [&+&]:border-border">
      <dt className="flex items-center justify-center gap-1 whitespace-nowrap text-[11.5px] text-muted [&>svg]:h-3.5 [&>svg]:w-3.5 [&>svg]:shrink-0">{icon}{label}</dt>
      <dd className="mt-0.5 text-[15px] font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function Section({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">{title}</h3>
      {children}
    </section>
  );
}

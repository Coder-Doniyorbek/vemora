"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Bell, Building2, Cog, CreditCard, Plug, Save, Smartphone } from "lucide-react";
import { AdminHeader, Card, Pill } from "@/components/admin/kit";
import { ErrorState, LoadingRows, Notice, Switch } from "@/components/ui/misc";
import { TInput, emptyT } from "@/features/admin/translatable";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";
import type { Translatable } from "@/types/api";

type S = { values: Record<string, unknown>; integrations: Record<string, boolean>; environment: Record<string, unknown>; production_problems: string[] };
const ADMIN_EVENTS = ["order.created", "custom_request.created", "quotation.accepted", "payment.deposit_received", "payment.failed", "ai.started", "ai.completed", "ai.failed", "review.required", "message.received", "revision.requested", "payment.final_received", "order.cancelled"];

export default function Settings() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ["settings"], queryFn: () => api<S>("/admin/settings") });
  const [v, setV] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  useEffect(() => { if (q.data) setV(q.data.values); }, [q.data]);
  if (q.isLoading) return <LoadingRows rows={6} />;
  if (q.error || !q.data) return <ErrorState message={errorMessage(q.error, t)} />;
  const set = (k: string, val: unknown) => { setV({ ...v, [k]: val }); setDirty(new Set(dirty).add(k)); };
  const b = (k: string) => Boolean(v[k]);
  const s = (k: string) => String(v[k] ?? "");
  const tr = (k: string) => ({ ...emptyT(), ...((v[k] as Translatable) ?? {}) });
  async function save() {
    const values = Object.fromEntries([...dirty].map((k) => [k, v[k]]));
    try { await api("/admin/settings", { method: "PATCH", body: { values } }); setDirty(new Set()); toast.success(t.common.saved); void q.refetch(); } catch (e) { toast.error(errorMessage(e, t)); }
  }
  const test = async (path: string) => { try { const r = await api<{ ok: boolean; error?: string; result?: string }>(path, { method: "POST" }); r.ok ? toast.success("OK") : toast.error(r.error ?? r.result ?? "Failed"); } catch (e) { toast.error(errorMessage(e, t)); } };
  const events = (v["notifications.telegram_admin_events"] as string[]) ?? [];
  const S = t.ad.st;
  return (
    <>
      <AdminHeader icon={<Cog />} title={t.admin.settings} sub={t.ad.st.sub} actions={<Button onClick={save} disabled={!dirty.size}><Save className="h-4 w-4" aria-hidden />{t.common.save}{dirty.size ? ` (${dirty.size})` : ""}</Button>} />
      {q.data.production_problems.length > 0 && <div className="mb-6"><Notice tone="warn"><p className="font-medium">{t.admin.productionProblems}</p><ul className="mt-1 list-disc pl-5">{q.data.production_problems.map((p) => <li key={p}>{p}</li>)}</ul></Notice></div>}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title={t.admin.platform} icon={<Building2 />}>
          <div className="space-y-4">
            <Field label={t.admin.name}>{(id) => <Input id={id} value={s("platform.name")} onChange={(e) => set("platform.name", e.target.value)} />}</Field>
            <TInput label={S.tagline} value={tr("platform.tagline")} onChange={(x) => set("platform.tagline", x)} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={t.dash.language}>{(id) => <Select id={id} value={s("platform.default_language")} onChange={(e) => set("platform.default_language", e.target.value)}><option value="uz">{"O'zbekcha"}</option><option value="en">English</option><option value="ru">Русский</option></Select>}</Field>
              <Field label={t.admin.currency}>{(id) => <Select id={id} value={s("platform.default_currency")} onChange={(e) => set("platform.default_currency", e.target.value)}><option>UZS</option><option>USD</option></Select>}</Field>
              <Field label={t.dash.timezone}>{(id) => <Input id={id} value={s("platform.timezone")} onChange={(e) => set("platform.timezone", e.target.value)} />}</Field>
              <Field label={S.contactEmail}>{(id) => <Input id={id} type="email" value={s("platform.contact_email")} onChange={(e) => set("platform.contact_email", e.target.value)} />}</Field>
              <Field label={S.contactTelegram}>{(id) => <Input id={id} value={s("platform.contact_telegram")} onChange={(e) => set("platform.contact_telegram", e.target.value)} />}</Field>
              <Field label={S.uploadMb}>{(id) => <Input id={id} type="number" min={1} value={s("uploads.max_mb")} onChange={(e) => set("uploads.max_mb", Number(e.target.value))} />}</Field>
            </div>
            <Field label={S.retention}>{(id) => <Input id={id} type="number" min={1} value={s("files.retention_days")} onChange={(e) => set("files.retention_days", Number(e.target.value))} />}</Field>
            <Switch label={t.admin.registration} checked={b("auth.registration_enabled")} onCheckedChange={(x) => set("auth.registration_enabled", x)} />
            <Switch label={t.admin.maintenanceMode} checked={b("platform.maintenance_mode")} onCheckedChange={(x) => set("platform.maintenance_mode", x)} />
            {b("platform.maintenance_mode") && <TInput label={t.pages.maintenance} value={tr("platform.maintenance_message")} onChange={(x) => set("platform.maintenance_message", x)} />}
          </div>
        </Card>
        <div className="space-y-4">
          <Card title={t.admin.payment} icon={<CreditCard />}>
            <Field label={t.admin.releasePolicy}>{(id) => <Select id={id} value={s("orders.release_policy")} onChange={(e) => set("orders.release_policy", e.target.value)}><option value="AFTER_FULL_PAYMENT">{t.admin.afterFull}</option><option value="ON_APPROVAL">{t.admin.onApproval}</option></Select>}</Field>
            <Field label={S.autoClose} className="mt-3">{(id) => <Input id={id} type="number" min={1} value={s("orders.auto_close_days")} onChange={(e) => set("orders.auto_close_days", Number(e.target.value))} />}</Field>
            <div className="mt-3"><Switch label={t.admin.manualPayments} checked={b("payments.manual_enabled")} onCheckedChange={(x) => set("payments.manual_enabled", x)} /></div>
            {b("payments.manual_enabled") && <div className="mt-2"><TInput label={t.admin.manualInstr} value={tr("payments.manual_instructions")} onChange={(x) => set("payments.manual_instructions", x)} multiline /></div>}
            <p className="mt-4 rounded-[12px] bg-raised/60 px-3 py-2 text-[12.5px] text-muted">{S.envNote}</p>
          </Card>
          <Card title={t.ad.mob.title} icon={<Smartphone />}>
            <p className="mb-3 text-[13px] text-muted">{t.ad.mob.hint}</p>
            <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
              <Field label={t.ad.mob.url}>{(id) => <Input id={id} type="url" value={s("app.android_url")} placeholder="https://" onChange={(e) => set("app.android_url", e.target.value.trim())} />}</Field>
              <Field label={t.ad.mob.version}>{(id) => <Input id={id} value={s("app.android_version")} placeholder="1.0.0" maxLength={20} onChange={(e) => set("app.android_version", e.target.value.trim())} />}</Field>
            </div>
          </Card>
          <Card title={t.admin.integrations} icon={<Plug />}>
            <ul className="mb-4 flex flex-wrap gap-1.5">{Object.entries(q.data.integrations).map(([k, ok]) => <li key={k}><Pill tone={ok ? "ok" : "muted"}><span className={ok ? "h-1.5 w-1.5 rounded-full bg-ok" : "h-1.5 w-1.5 rounded-full bg-muted/50"} />{(t.ad.ov.int as Record<string, string>)[k] ?? k}</Pill></li>)}</ul>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => test("/admin/email/test")}>{t.admin.testEmail}</Button>
              <Button size="sm" variant="outline" onClick={() => test("/admin/telegram/test")}>{t.admin.testTelegram}</Button>
              {me?.permissions.includes("secrets.manage") && <Button size="sm" variant="outline" onClick={() => test("/admin/telegram/setup-webhook")}>{t.admin.setupWebhook}</Button>}
            </div>
          </Card>
          <Card title={t.admin.telegramEvents} icon={<Bell />}>
            <Switch label={`Email ${t.dash.notifications.toLowerCase()}`} checked={b("notifications.email_enabled")} onCheckedChange={(x) => set("notifications.email_enabled", x)} />
            <p className="mt-3 border-t border-border pt-3 text-[12.5px] text-muted">{S.eventsHint}</p>
            <div className="mt-1 grid gap-x-6 sm:grid-cols-2">
              {ADMIN_EVENTS.map((e) => <Switch key={e} label={<span className="text-[13.5px]">{(S.ev as Record<string, string>)[e] ?? e}</span>} checked={events.includes(e)} onCheckedChange={(x) => set("notifications.telegram_admin_events", x ? [...events, e] : events.filter((y) => y !== e))} />)}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

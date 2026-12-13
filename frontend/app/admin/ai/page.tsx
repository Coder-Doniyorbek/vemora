"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, Bot, CheckCircle2, FileStack, Sparkles, ChevronRight, Circle, Cpu, Gauge, KeyRound, MessageCircleQuestion, Plug, Plus, ShieldCheck, Trash2, Wallet, Zap } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AdminHeader, Card, Chips, Empty, Pill, usd } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Dialog, ErrorState, LoadingRows, Switch } from "@/components/ui/misc";
import { PrettySelect } from "@/components/ui/pretty-select";
import { useAgo } from "@/features/admin/order-table";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { Execution } from "@/types/api";

type Overview = {
  enabled: boolean; configured: boolean; env_provider_configured: boolean; spent_today_usd: string; daily_budget_usd: string; per_execution_budget_usd: string; max_retries: number;
  max_executions_per_day: number; executions_today: number; tokens_today: { input: number; output: number }; by_status: Record<string, number>;
  last_30_days: { finished: number; success_rate: number | null; fallback_rate: number | null }; sandbox_enabled: boolean;
  support_enabled: boolean; support_daily_limit_per_ip: number; assistant_enabled: boolean;
  auto_start: boolean; auto_start_custom: boolean; delivery_mode: "REVIEW" | "AUTO" | "PER_SERVICE"; self_fix_rounds: number; ai_services: { eligible: number; total: number };
};
type Provider = { id: number; key: string; display_name: string; base_url: string | null; has_api_key: boolean; api_key_hint: string | null; is_enabled: boolean; last_health_ok: boolean | null; last_error: string | null };
type Model = { id: number; provider_id: number; purpose: string; model_identifier: string; input_cost_per_mtok: string; output_cost_per_mtok: string; max_tokens: number; is_active: boolean };
type Tab = "runs" | "automation" | "providers" | "limits" | "support";
const PURPOSES = ["default", "router", "planner", "executor", "validator", "assistant", "support", "transcription"];
const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const STATUS_TONE: Record<string, "accent" | "ok" | "warn" | "danger" | "muted" | "info"> = {
  PENDING: "muted", PLANNING: "info", RUNNING: "info", VALIDATING: "info", REVIEW_REQUIRED: "accent", APPROVED: "ok", REJECTED: "warn", FAILED: "danger", CANCELLED: "muted",
};

export default function AIControl() {
  const { t } = useI18n();
  const A = t.ad.ai;
  const { data: me } = useMe();
  const canConfigure = !!me?.permissions.includes("ai.configure");
  const canSettings = !!me?.permissions.includes("settings.manage");
  const [tab, setTab] = useState<Tab>("runs");
  const [quick, setQuick] = useState(false);
  const ov = useQuery({ queryKey: ["ai-ov"], queryFn: () => api<Overview>("/admin/ai/overview"), refetchInterval: 20_000 });
  const prov = useQuery({ queryKey: ["ai-prov"], queryFn: () => api<{ providers: Provider[]; models: Model[] }>("/admin/ai/providers"), enabled: canConfigure });
  if (ov.isLoading) return <LoadingRows rows={6} />;
  if (ov.error || !ov.data) return <ErrorState message={errorMessage(ov.error, t)} onRetry={() => ov.refetch()} />;
  const o = ov.data;
  async function setSettings(values: Record<string, unknown>) {
    try { await api("/admin/settings", { method: "PATCH", body: { values } }); await ov.refetch(); toast.success(t.common.saved); } catch (e) { toast.error(errorMessage(e, t)); }
  }
  const spent = Number(o.spent_today_usd) || 0;
  const budget = Number(o.daily_budget_usd) || 0;
  const providers = prov.data?.providers ?? [];
  const models = prov.data?.models ?? [];
  const steps = [
    { done: providers.length > 0 || o.env_provider_configured, label: A.step1 },
    { done: providers.some((p) => p.has_api_key) || o.env_provider_configured, label: A.step2 },
    { done: models.length > 0 || o.env_provider_configured, label: A.step3 },
    { done: o.enabled, label: A.step4 },
  ];
  const review = o.by_status.REVIEW_REQUIRED ?? 0;

  return (
    <>
      <AdminHeader icon={<Bot />} title={t.admin.ai} sub={A.sub}
        actions={<div className={cn("inline-flex items-center gap-3 rounded-full border px-4 py-2 text-[13.5px] font-medium shadow-[var(--shadow-soft)]", o.enabled && o.configured ? "border-ok/40 bg-tint-1/60" : "border-border bg-surface")}>
          <span className={cn("h-2 w-2 rounded-full", o.enabled && o.configured ? "bg-ok" : o.enabled ? "bg-warn" : "bg-muted/60")} aria-hidden />
          {o.enabled ? (o.configured ? A.on : A.onNotReady) : A.off}
          <button type="button" role="switch" aria-checked={o.enabled} aria-label={t.admin.aiEnabled} disabled={!canSettings} onClick={() => setSettings({ "ai.enabled": !o.enabled })}
            className={cn("relative h-6 w-11 rounded-full transition-colors disabled:opacity-50", o.enabled ? "bg-accent" : "bg-border")}>
            <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", o.enabled ? "left-[22px]" : "left-0.5")} />
          </button>
        </div>} />

      {!o.configured && canConfigure && (
        <section className="mb-4 rounded-[20px] border border-accent/40 bg-tint-0/40 p-5">
          <p className="font-semibold">{A.setupTitle}</p>
          <p className="mt-0.5 text-[13px] text-muted">{A.setupSub}</p>
          <ol className="mt-3 grid gap-2 sm:grid-cols-4">
            {steps.map((s, i) => (
              <li key={i} className={cn("flex items-center gap-2.5 rounded-[14px] border bg-surface px-3 py-2.5 text-[13px]", s.done ? "border-ok/40" : "border-border")}>
                {s.done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" aria-hidden /> : <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-semibold text-ink-fg">{i + 1}</span>}
                <span className={cn(s.done && "text-muted line-through")}>{s.label}</span>
              </li>
            ))}
          </ol>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setQuick(true)}><Zap className="h-4 w-4" aria-hidden />{A.quick.open}</Button>
            <Button size="sm" variant="outline" onClick={() => setTab("providers")}><Plug className="h-4 w-4" aria-hidden />{A.goProviders}</Button>
          </div>
        </section>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Meter icon={<Wallet />} label={A.spentToday} value={usd(spent)} of={budget ? `/ ${usd(budget)}` : ""} ratio={budget ? spent / budget : 0} />
        <Meter icon={<Activity />} label={A.runsToday} value={String(o.executions_today)} of={`/ ${o.max_executions_per_day}`} ratio={o.max_executions_per_day ? o.executions_today / o.max_executions_per_day : 0} />
        <Meter icon={<ShieldCheck />} label={A.success} value={pct(o.last_30_days.success_rate)} of={A.days30.replace("{n}", String(o.last_30_days.finished))} ratio={o.last_30_days.success_rate ?? 0} good />
        <Meter icon={<Cpu />} label={A.tokens} value={(o.tokens_today.input + o.tokens_today.output).toLocaleString("ru-RU")} of={`${o.tokens_today.input.toLocaleString("ru-RU")} in · ${o.tokens_today.output.toLocaleString("ru-RU")} out`} />
      </div>

      <div className="mb-4">
        <Chips label={t.admin.ai} value={tab} onChange={setTab} items={[
          { key: "runs", label: A.tabs.runs, icon: <Zap />, count: review || undefined, tone: review ? "accent" : undefined },
          { key: "automation", label: A.auto.tab, icon: <Sparkles /> },
          ...(canConfigure ? [{ key: "providers" as Tab, label: A.tabs.providers, icon: <Plug />, count: providers.length }] : []),
          { key: "limits", label: A.tabs.limits, icon: <Gauge /> },
          { key: "support", label: A.tabs.support, icon: <MessageCircleQuestion /> },
        ]} />
      </div>

      {tab === "runs" && <Runs />}
      {tab === "providers" && canConfigure && <Providers providers={providers} models={models} onQuick={() => setQuick(true)} onChange={() => { void prov.refetch(); void ov.refetch(); }} />}
      {canConfigure && <QuickSetup open={quick} onClose={() => setQuick(false)} onDone={() => { void prov.refetch(); void ov.refetch(); }} />}
      {tab === "automation" && <Automation o={o} disabled={!canSettings} canConfigure={canConfigure} onSave={setSettings} onChanged={() => void ov.refetch()} />}
      {tab === "limits" && <Limits o={o} disabled={!canSettings} onSave={setSettings} />}
      {tab === "support" && (
        <Card title={A.supportTitle} icon={<MessageCircleQuestion />}>
          <p className="mb-4 max-w-[70ch] text-[13.5px] text-muted">{A.supportSub}</p>
          <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
            <Switch label={A.supportOn} checked={o.support_enabled} disabled={!canSettings} onCheckedChange={(v) => setSettings({ "ai.support_enabled": v })} />
            <Switch label={A.assistantOn} checked={o.assistant_enabled} disabled={!canSettings} onCheckedChange={(v) => setSettings({ "ai.assistant_enabled": v })} />
          </div>
          <NumberSetting className="mt-4 max-w-[260px]" label={A.supportLimit} value={o.support_daily_limit_per_ip} min={1} disabled={!canSettings} onSave={(v) => setSettings({ "ai.support_daily_limit_per_ip": v })} />
          <p className="mt-4 flex items-start gap-2 rounded-[14px] bg-tint-5/70 px-3.5 py-2.5 text-[12.5px]"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />{A.supportSafe}</p>
        </Card>
      )}
    </>
  );
}

function Meter({ icon, label, value, of, ratio, good }: { icon: ReactNode; label: string; value: string; of?: string; ratio?: number; good?: boolean }) {
  const r = Math.min(1, Math.max(0, ratio ?? 0));
  return (
    <div className="rounded-[18px] border border-border bg-surface px-4 py-3 shadow-[var(--shadow-soft)]">
      <p className="flex items-center gap-2 text-[12.5px] text-muted [&>svg]:h-4 [&>svg]:w-4 [&>svg]:text-accent">{icon}{label}</p>
      <p className="mt-1 flex items-baseline gap-1.5"><span className="text-[22px] font-semibold tabular-nums">{value}</span><span className="truncate text-[12px] text-muted">{of}</span></p>
      {ratio !== undefined && (
        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-raised">
          <span className={cn("block h-full rounded-full", good ? "bg-ok" : r > 0.85 ? "bg-danger" : r > 0.6 ? "bg-warn" : "bg-accent")} style={{ width: `${Math.max(r * 100, r ? 3 : 0)}%` }} />
        </span>
      )}
    </div>
  );
}

function Runs() {
  const { t } = useI18n();
  const A = t.ad.ai;
  const ago = useAgo();
  const [status, setStatus] = useState("all");
  const ex = useQuery({ queryKey: ["ai-ex", status], queryFn: () => api<{ items: Execution[] }>(`/admin/ai/executions${status === "all" ? "" : `?status=${status}`}`), refetchInterval: 20_000 });
  return (
    <>
      <div className="mb-3">
        <Chips label={t.common.status} value={status} onChange={setStatus}
          items={["all", "REVIEW_REQUIRED", "RUNNING", "APPROVED", "FAILED"].map((k) => ({ key: k, label: k === "all" ? t.common.all : (A.st as Record<string, string>)[k] ?? k }))} />
      </div>
      {ex.isLoading ? <LoadingRows /> : !ex.data?.items.length ? <Empty icon={<Zap />} title={A.noRuns} sub={A.noRunsSub} /> : (
        <ul className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
          {ex.data.items.map((e) => (
            <li key={e.id}>
              <Link href={`/admin/ai/${e.id}`} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3 transition-colors hover:bg-tint-0/30 md:grid-cols-[minmax(0,1fr)_140px_110px_90px_20px]">
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-medium group-hover:text-accent">#{e.order_number} · {e.capability ?? "—"}</span>
                  <span className="block truncate text-[12px] text-muted">{A.attempt.replace("{n}", String(e.attempt))} · {ago(e.created_at)}{e.failure_reason ? ` · ${e.failure_reason}` : ""}</span>
                </span>
                <span><Pill tone={STATUS_TONE[e.status] ?? "muted"}>{(A.st as Record<string, string>)[e.status] ?? e.status}</Pill></span>
                <span className="hidden text-[12.5px] tabular-nums text-muted md:block">{(e.input_tokens + e.output_tokens).toLocaleString("ru-RU")} tok</span>
                <span className="hidden text-right text-[13px] font-medium tabular-nums md:block">{usd(e.cost_usd)}</span>
                <ChevronRight className="hidden h-4 w-4 text-muted md:block" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Providers({ providers, models, onChange, onQuick }: { providers: Provider[]; models: Model[]; onChange: () => void; onQuick: () => void }) {
  const { t } = useI18n();
  const A = t.ad.ai;
  const [pForm, setPForm] = useState<{ key: string; display_name: string; base_url: string; api_key: string; is_enabled: boolean } | null>(null);
  const [mForm, setMForm] = useState<{ provider_id: number; purpose: string; model_identifier: string; input_cost_per_mtok: number; output_cost_per_mtok: number; max_tokens: number; temperature: number; is_active: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    try { await fn(); onChange(); after?.(); toast.success(t.common.saved); } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  };
  const test = (p: Provider) => run(async () => { const r = await api<{ ok: boolean; error?: string }>(`/admin/ai/providers/${p.id}/test`, { method: "POST" }); if (!r.ok) throw new Error(r.error); });
  const newModel = (pid: number) => setMForm({ provider_id: pid, purpose: "default", model_identifier: "", input_cost_per_mtok: 0, output_cost_per_mtok: 0, max_tokens: 4096, temperature: 0.2, is_active: true });
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[13px] text-muted">{A.keysSafe}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={onQuick}><Zap className="h-4 w-4" aria-hidden />{A.quick.open}</Button>
          <Button size="sm" variant="outline" onClick={() => setPForm({ key: "anthropic", display_name: "Anthropic", base_url: "", api_key: "", is_enabled: true })}><Plus className="h-4 w-4" aria-hidden />{A.addProvider}</Button>
        </div>
      </div>
      {providers.length === 0 ? <Empty icon={<Plug />} title={A.noProviders} sub={A.noProvidersSub} /> : (
        <div className="grid gap-3.5 lg:grid-cols-2">
          {providers.map((p) => {
            const ms = models.filter((m) => m.provider_id === p.id);
            return (
              <section key={p.id} className="rounded-[20px] border border-border bg-surface p-4 shadow-[var(--shadow-soft)]">
                <div className="flex items-start gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-tint-0 text-[15px] font-bold uppercase text-accent">{p.display_name[0]}</span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">{p.display_name}
                      <Pill tone={p.is_enabled ? "ok" : "muted"}>{p.is_enabled ? t.admin.active : A.off}</Pill>
                      {p.last_health_ok !== null && <Pill tone={p.last_health_ok ? "ok" : "danger"}><Circle className="fill-current" />{p.last_health_ok ? A.healthy : A.unhealthy}</Pill>}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-muted"><KeyRound className="h-3.5 w-3.5" aria-hidden />{p.has_api_key ? t.admin.apiKeySet.replace("{hint}", p.api_key_hint ?? "") : t.admin.apiKeyNone}</p>
                    {p.last_health_ok === false && p.last_error && <p className="mt-1 line-clamp-2 text-[12px] text-danger">{explain(A, p.last_error)}</p>}
                    {(!p.has_api_key || ms.length === 0) && <p className="mt-1 text-[12px] text-warn">{!p.has_api_key ? A.needKey : A.needModel}</p>}
                  </div>
                </div>
                <div className="mt-3 rounded-[14px] bg-bg/70 p-2.5">
                  <p className="mb-1.5 px-1 text-[11.5px] font-medium uppercase tracking-[0.08em] text-muted">{A.models}</p>
                  {ms.length === 0 ? <p className="px-1 text-[12.5px] text-muted">{A.noModels}</p> : (
                    <ul className="space-y-1">
                      {ms.map((m) => (
                        <li key={m.id} className="flex items-center gap-2 rounded-[10px] bg-surface px-2.5 py-1.5 text-[12.5px]">
                          <Pill tone="info">{m.purpose}</Pill><code className="min-w-0 flex-1 truncate">{m.model_identifier}</code>
                          <span className="hidden tabular-nums text-muted sm:inline">${m.input_cost_per_mtok}/${m.output_cost_per_mtok}</span>
                          <button type="button" onClick={() => run(() => api(`/admin/ai/models/${m.id}`, { method: "DELETE" }))} aria-label={t.common.delete} className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-raised hover:text-danger"><Trash2 className="h-3.5 w-3.5" /></button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={busy || !p.has_api_key || ms.length === 0} title={!p.has_api_key ? A.needKey : ms.length === 0 ? A.needModel : undefined} onClick={() => test(p)}><Activity className="h-4 w-4" aria-hidden />{t.admin.test}</Button>
                  <Button size="sm" variant="outline" onClick={() => setPForm({ key: p.key, display_name: p.display_name, base_url: p.base_url ?? "", api_key: "", is_enabled: p.is_enabled })}><KeyRound className="h-4 w-4" aria-hidden />{A.editProvider}</Button>
                  <Button size="sm" variant="ghost" onClick={() => newModel(p.id)}><Plus className="h-4 w-4" aria-hidden />{t.admin.addModel}</Button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Dialog open={!!pForm} onOpenChange={(v) => !v && setPForm(null)} title={A.addProvider}
        footer={<><Button variant="ghost" onClick={() => setPForm(null)}>{t.common.cancel}</Button><Button loading={busy} onClick={() => pForm && run(() => api("/admin/ai/providers", { body: { ...pForm, base_url: pForm.base_url || null, api_key: pForm.api_key || null } }), () => setPForm(null))}>{t.common.save}</Button></>}>
        {pForm && (
          <div className="grid gap-3">
            <Field label={A.kind}>{(id) => <PrettySelect id={id} value={pForm.key} onValueChange={(v) => setPForm({ ...pForm, key: v, display_name: v === "anthropic" ? "Anthropic" : v === "openai" ? "OpenAI" : pForm.display_name })}
              options={[{ value: "anthropic", label: "Anthropic (Claude)" }, { value: "openai", label: "OpenAI" }, { value: "openai_compatible", label: A.compatible }]} />}</Field>
            <Field label={t.admin.name}>{(id) => <Input id={id} value={pForm.display_name} onChange={(e) => setPForm({ ...pForm, display_name: e.target.value })} />}</Field>
            {pForm.key === "openai_compatible" && <Field label={t.admin.baseUrl}>{(id) => <Input id={id} placeholder="https://…" value={pForm.base_url} onChange={(e) => setPForm({ ...pForm, base_url: e.target.value })} />}</Field>}
            <Field label={t.admin.apiKey} hint={A.keyHint}>{(id) => <Input id={id} type="password" autoComplete="off" value={pForm.api_key} onChange={(e) => setPForm({ ...pForm, api_key: e.target.value })} />}</Field>
            <Switch label={t.admin.active} checked={pForm.is_enabled} onCheckedChange={(v) => setPForm({ ...pForm, is_enabled: v })} />
          </div>
        )}
      </Dialog>
      <Dialog open={!!mForm} onOpenChange={(v) => !v && setMForm(null)} title={t.admin.addModel}
        footer={<><Button variant="ghost" onClick={() => setMForm(null)}>{t.common.cancel}</Button><Button loading={busy} disabled={!mForm?.model_identifier} onClick={() => mForm && run(() => api("/admin/ai/models", { body: mForm }), () => setMForm(null))}>{t.common.create}</Button></>}>
        {mForm && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.admin.purpose}>{(id) => <PrettySelect id={id} value={mForm.purpose} onValueChange={(v) => setMForm({ ...mForm, purpose: v })} options={PURPOSES.map((p) => ({ value: p, label: p, hint: (A.purposes as Record<string, string>)[p] }))} />}</Field>
            <Field label={t.admin.modelId}>{(id) => <Input id={id} value={mForm.model_identifier} onChange={(e) => setMForm({ ...mForm, model_identifier: e.target.value })} />}</Field>
            <Field label={t.admin.inCost}>{(id) => <Input id={id} type="number" step="0.01" min={0} value={mForm.input_cost_per_mtok} onChange={(e) => setMForm({ ...mForm, input_cost_per_mtok: Number(e.target.value) })} />}</Field>
            <Field label={t.admin.outCost}>{(id) => <Input id={id} type="number" step="0.01" min={0} value={mForm.output_cost_per_mtok} onChange={(e) => setMForm({ ...mForm, output_cost_per_mtok: Number(e.target.value) })} />}</Field>
            <p className="text-[12px] text-muted sm:col-span-2">{A.costHint}</p>
          </div>
        )}
      </Dialog>
    </>
  );
}

function NumberSetting({ label, value, onSave, min = 0, max, step, disabled, className, prefix }: { label: string; value: number | string; onSave: (v: number) => void; min?: number; max?: number; step?: string; disabled?: boolean; className?: string; prefix?: string }) {
  const [v, setV] = useState(String(value));
  const dirty = v !== String(value);
  return (
    <div className={className}>
      <Field label={label}>{(id) => (
        <div className="flex gap-2">
          <div className="relative flex-1">
            {prefix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-muted">{prefix}</span>}
            <Input id={id} type="number" min={min} max={max} step={step} value={v} disabled={disabled} onChange={(e) => setV(e.target.value)} className={cn("h-10 tabular-nums", prefix && "pl-7")} />
          </div>
          {dirty && <Button size="sm" className="h-10" onClick={() => onSave(Number(v))}>✓</Button>}
        </div>
      )}</Field>
    </div>
  );
}

function Automation({ o, onSave, disabled, canConfigure, onChanged }: { o: Overview; onSave: (v: Record<string, unknown>) => void; disabled: boolean; canConfigure: boolean; onChanged: () => void }) {
  const { t } = useI18n();
  const A = t.ad.ai.auto;
  const [busy, setBusy] = useState(false);
  async function recommend() {
    setBusy(true);
    try {
      const r = await api<{ changed: { slug: string }[] }>("/admin/ai/enable-recommended", { method: "POST" });
      toast.success(r.changed.length ? A.recommended.replace("{n}", String(r.changed.length)) : A.noneChanged);
      onChanged();
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }
  return (
    <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
      <Card title={A.title} icon={<Sparkles />}>
        <p className="mb-3 max-w-[70ch] text-[13.5px] text-muted">{A.sub}</p>
        <Switch label={A.start} checked={o.auto_start} disabled={disabled} onCheckedChange={(v) => onSave({ "ai.auto_start": v })} />
        <Switch label={A.startCustom} checked={o.auto_start_custom} disabled={disabled || !o.auto_start} onCheckedChange={(v) => onSave({ "ai.auto_start_custom": v })} />
        <div className="mt-4">
          <p className="mb-2 text-[13px] font-medium">{A.mode}</p>
          <div className="grid gap-1.5" role="radiogroup" aria-label={A.mode}>
            {([["REVIEW", A.modeReview], ["AUTO", A.modeAuto], ["PER_SERVICE", A.modePerService]] as const).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={o.delivery_mode === k} disabled={disabled} onClick={() => onSave({ "ai.delivery_mode": k })}
                className={cn("flex items-center gap-2.5 rounded-[12px] border px-3 py-2.5 text-left text-[13.5px] transition-all disabled:opacity-50",
                  o.delivery_mode === k ? "border-accent bg-tint-0/60 ring-2 ring-accent/15" : "border-border hover:border-accent/40")}>
                {o.delivery_mode === k ? <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" aria-hidden /> : <Circle className="h-4 w-4 shrink-0 text-muted" aria-hidden />}
                {label}
              </button>
            ))}
          </div>
          <p className="mt-2 flex items-start gap-2 text-[12.5px] text-muted"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />{A.modeHint}</p>
        </div>
        <NumberSetting className="mt-4 max-w-[260px]" label={A.fix} value={o.self_fix_rounds} min={0} max={3} disabled={disabled} onSave={(v) => onSave({ "ai.self_fix_rounds": Math.round(v) })} />
        <p className="mt-1 text-[12px] text-muted">{A.fixHint}</p>
      </Card>
      <div className="grid content-start gap-4">
        <Card title={A.services} icon={<Bot />}>
          <p className="text-[13.5px]">{A.servicesSub.replace("{n}", String(o.ai_services.eligible)).replace("{total}", String(o.ai_services.total))}</p>
          {canConfigure && <Button className="mt-3" size="sm" loading={busy} onClick={recommend}><Zap className="h-4 w-4" aria-hidden />{A.recommend}</Button>}
        </Card>
        <Card title={A.can} icon={<FileStack />}>
          <p className="text-[13px] text-muted">{A.canList}</p>
        </Card>
      </div>
    </div>
  );
}

function Limits({ o, onSave, disabled }: { o: Overview; onSave: (v: Record<string, unknown>) => void; disabled: boolean }) {
  const { t } = useI18n();
  const A = t.ad.ai;
  return (
    <Card title={A.limitsTitle} icon={<Gauge />}>
      <p className="mb-4 max-w-[70ch] text-[13.5px] text-muted">{A.limitsSub}</p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <NumberSetting label={t.admin.dailyBudget} prefix="$" step="0.5" value={o.daily_budget_usd} disabled={disabled} onSave={(v) => onSave({ "ai.daily_budget_usd": String(v) })} />
        <NumberSetting label={t.admin.perExecBudget} prefix="$" step="0.05" value={o.per_execution_budget_usd} disabled={disabled} onSave={(v) => onSave({ "ai.per_execution_budget_usd": String(v) })} />
        <NumberSetting label={t.admin.maxPerDay} value={o.max_executions_per_day} disabled={disabled} onSave={(v) => onSave({ "ai.max_executions_per_day": v })} />
        <NumberSetting label={t.admin.maxRetries} value={o.max_retries} max={10} disabled={disabled} onSave={(v) => onSave({ "ai.max_retries": v })} />
      </div>
      <p className="mt-4 text-[12.5px] text-muted">{A.sandbox}: {o.sandbox_enabled ? A.on : t.common.configRequired}</p>
    </Card>
  );
}

const SUGGEST: Record<string, string[]> = { openai: ["gpt-5", "gpt-5-mini"], anthropic: ["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5"], openai_compatible: [] };

function explain(A: { errKey: string; errModel: string; errLimit: string; errNet: string }, raw: string) {
  const r = raw.toLowerCase();
  if (/401|403|api[-_ ]?key|unauthori|authentication/.test(r)) return A.errKey;
  if (/404|model/.test(r)) return A.errModel;
  if (/429|rate|quota|credit|billing|balance/.test(r)) return A.errLimit;
  if (/timeout|timed out|connect|resolve|network|ssl/.test(r)) return A.errNet;
  return raw;
}

function QuickSetup({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { t } = useI18n();
  const A = t.ad.ai;
  const [f, setF] = useState({ key: "openai", api_key: "", model_identifier: "gpt-5", base_url: "", input_cost_per_mtok: "", output_cost_per_mtok: "" });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; error: string | null } | null>(null);
  async function go() {
    setBusy(true); setResult(null);
    try {
      const r = await api<{ ok: boolean; error: string | null }>("/admin/ai/quick-setup", { body: { key: f.key, api_key: f.api_key.trim(), model_identifier: f.model_identifier.trim(),
        base_url: f.key === "openai_compatible" ? f.base_url.trim() || null : null, input_cost_per_mtok: Number(f.input_cost_per_mtok) || 0, output_cost_per_mtok: Number(f.output_cost_per_mtok) || 0 } });
      setResult(r);
      onDone();
      if (r.ok) { toast.success(A.quick.success); setF((x) => ({ ...x, api_key: "" })); }
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }
  const sugg = SUGGEST[f.key] ?? [];
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { onClose(); setResult(null); } }} title={A.quick.title}
      footer={<><Button variant="ghost" onClick={onClose}>{t.common.cancel}</Button><Button loading={busy} disabled={f.api_key.trim().length < 8 || f.model_identifier.trim().length < 2} onClick={go}><Zap className="h-4 w-4" aria-hidden />{A.quick.go}</Button></>}>
      <div className="grid gap-3">
        <p className="text-[13px] text-muted">{A.quick.sub}</p>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={A.kind}>
          {(["openai", "anthropic", "openai_compatible"] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={f.key === k} onClick={() => setF({ ...f, key: k, model_identifier: SUGGEST[k]?.[0] ?? "" })}
              className={cn("rounded-[12px] border px-3 py-2 text-[13px] font-medium transition-all", f.key === k ? "border-accent bg-tint-0/60 ring-2 ring-accent/15" : "border-border hover:border-accent/40")}>
              {k === "anthropic" ? "Anthropic" : k === "openai" ? "OpenAI" : A.compatible}
            </button>
          ))}
        </div>
        {f.key === "openai_compatible" && <Field label={t.admin.baseUrl}>{(id) => <Input id={id} placeholder="https://…" value={f.base_url} onChange={(e) => setF({ ...f, base_url: e.target.value })} />}</Field>}
        <Field label={t.admin.apiKey} hint={A.quick.keyHint}>{(id) => <Input id={id} type="password" autoComplete="off" value={f.api_key} onChange={(e) => setF({ ...f, api_key: e.target.value })} />}</Field>
        <Field label={t.admin.modelId} hint={A.quick.modelHint}>{(id) => <Input id={id} value={f.model_identifier} onChange={(e) => setF({ ...f, model_identifier: e.target.value })} />}</Field>
        {sugg.length > 0 && (
          <div className="-mt-1 flex flex-wrap gap-1.5">
            {sugg.map((m) => <button key={m} type="button" onClick={() => setF({ ...f, model_identifier: m })} className={cn("rounded-full border px-2.5 py-1 text-[12px]", f.model_identifier === m ? "border-ink bg-ink text-ink-fg" : "border-border hover:border-accent/50")}>{m}</button>)}
          </div>
        )}
        <details className="rounded-[12px] border border-border px-3 py-2 text-[13px]">
          <summary className="cursor-pointer text-muted">{A.quick.costs}</summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Field label={t.admin.inCost}>{(id) => <Input id={id} inputMode="decimal" value={f.input_cost_per_mtok} onChange={(e) => setF({ ...f, input_cost_per_mtok: e.target.value })} />}</Field>
            <Field label={t.admin.outCost}>{(id) => <Input id={id} inputMode="decimal" value={f.output_cost_per_mtok} onChange={(e) => setF({ ...f, output_cost_per_mtok: e.target.value })} />}</Field>
          </div>
          <p className="mt-1.5 text-[11.5px] text-muted">{A.costHint}</p>
        </details>
        {result && (result.ok
          ? <p className="flex items-center gap-2 rounded-[12px] bg-tint-1/70 px-3 py-2 text-[13px] text-ok"><CheckCircle2 className="h-4 w-4" aria-hidden />{A.quick.success}</p>
          : <div className="rounded-[12px] border border-danger/30 bg-danger/5 px-3 py-2 text-[13px] text-danger"><p className="font-medium">{A.quick.failed}</p><p className="mt-0.5">{explain(A, result.error ?? "")}</p>
              {result.error && <p className="mt-1 break-all text-[11px] opacity-70">{result.error}</p>}</div>)}
      </div>
    </Dialog>
  );
}

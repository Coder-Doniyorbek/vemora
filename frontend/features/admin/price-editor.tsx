"use client";

import { Plus, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";

export type PType = "FIXED" | "PER_UNIT" | "QUANTITY_TIERED" | "STARTING_FROM" | "CUSTOM_QUOTE";
export type Tier = { min_qty: number; unit_price_minor: number };
export type Pricing = {
  pricing_type: PType; currency: string; base_price_minor: number; unit_label: Record<string, string>; min_quantity: number; max_quantity: number;
  tiers: Tier[]; addons: unknown[]; deposit_type: string; deposit_value: number;
};
export type PriceRow = { id: number; name: string; pricing: Pricing | null; suggested: Omit<Pricing, "addons" | "deposit_type" | "deposit_value"> | null };
export const TYPES: PType[] = ["FIXED", "PER_UNIT", "QUANTITY_TIERED", "STARTING_FROM", "CUSTOM_QUOTE"];

/** Full price editor in a dialog (type, price, unit, quantities, discounts, deposit). */
export function PriceDialog({ row, onClose, onSaved }: { row: PriceRow | null; onClose: () => void; onSaved: () => Promise<unknown> | void }) {
  const { t } = useI18n();
  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()} title={row ? `${t.pr.edit}: ${row.name}` : ""} wide>
      {row && <Editor key={row.id} row={row} bare onClose={onClose} onSaved={async () => { await onSaved(); onClose(); }} />}
    </Dialog>
  );
}

export function unitText(p: { unit_label: Record<string, string> }, locale: string) {
  return p.unit_label?.[locale] || p.unit_label?.uz || "";
}

export function PriceText({ p }: { p: { pricing_type: PType; base_price_minor: number; currency: string; unit_label: Record<string, string>; tiers: Tier[] } }) {
  const { t, locale } = useI18n();
  if (p.pricing_type === "CUSTOM_QUOTE") return <>{t.services.customQuote}</>;
  const unit = unitText(p, locale);
  const from = p.pricing_type === "STARTING_FROM";
  return (
    <span className="tabular-nums">
      {from && locale !== "uz" && `${t.pr.fromWord} `}<Money minor={p.base_price_minor} currency={p.currency} />{from && locale === "uz" && ` ${t.pr.fromWord}`}
      {unit && <span className="font-normal text-muted"> / {unit}</span>}
      {p.tiers?.length > 0 && <span className="block text-[11.5px] font-normal text-ok">{p.tiers.map((x) => `${x.min_qty}+ → ${Math.round(x.unit_price_minor / 100).toLocaleString("ru-RU")}`).join(" · ")}</span>}
    </span>
  );
}

export function TypeChip({ type }: { type: PType }) {
  const { t } = useI18n();
  const tone: Record<PType, string> = { FIXED: "bg-tint-3", PER_UNIT: "bg-tint-2", QUANTITY_TIERED: "bg-tint-4", STARTING_FROM: "bg-tint-0", CUSTOM_QUOTE: "bg-raised text-muted" };
  return <span className={`w-[150px] shrink-0 rounded-full px-3 py-1 text-center text-[12px] font-medium ${tone[type]}`}>{t.pr.types[type]}</span>;
}

export function Editor({ row, onClose, onSaved, bare }: { row: PriceRow; onClose: () => void; onSaved: () => Promise<void>; bare?: boolean }) {
  const { t, locale } = useI18n();
  const init: Pricing = row.pricing ?? { pricing_type: "CUSTOM_QUOTE", currency: "UZS", base_price_minor: 0, unit_label: {}, min_quantity: 1, max_quantity: 1, tiers: [], addons: [], deposit_type: "PERCENT", deposit_value: 30 };
  const [p, setP] = useState<Pricing>({ ...init, tiers: [...(init.tiers ?? [])] });
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Pricing>) => setP((x) => ({ ...x, ...patch }));
  const som = (minor: number) => (minor ? String(Math.round(minor / 100)) : "");
  const toMinor = (v: string) => Math.max(0, Math.round(Number(v.replace(/\D/g, "")) || 0)) * 100;
  const hasUnit = p.pricing_type === "PER_UNIT" || p.pricing_type === "QUANTITY_TIERED" || (p.pricing_type === "STARTING_FROM" && p.max_quantity > 1);
  const box = "h-10 rounded-[12px] border border-border bg-surface px-3 text-[14px] focus:border-accent/60 focus:outline-none focus:ring-4 focus:ring-accent/10";
  const field = `${box} w-full`;

  async function save(body: Pricing) {
    setBusy(true);
    try {
      const unit = body.unit_label ?? {};
      const payload = { ...body, unit_label: { uz: unit.uz ?? "", en: unit.en || unit.uz || "", ru: unit.ru || unit.uz || "" },
        tiers: body.pricing_type === "QUANTITY_TIERED" ? body.tiers.filter((x) => x.min_qty > 0 && x.unit_price_minor > 0) : [],
        base_price_minor: body.pricing_type === "CUSTOM_QUOTE" ? 0 : body.base_price_minor };
      await api(`/admin/pricing/${row.id}?lang=${locale}`, { method: "PUT", body: payload });
      toast.success(t.pr.saved);
      await onSaved();
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }
  async function useSuggested() {
    setBusy(true);
    try {
      await api(`/admin/pricing/apply-suggested?lang=${locale}`, { body: { service_ids: [row.id] } });
      toast.success(t.pr.saved);
      await onSaved();
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }

  return (
    <div className={bare ? "" : "bg-tint-0/30 px-5 py-5"}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        {!bare && <p className="font-semibold">{row.name}</p>}
        {row.suggested && <p className="text-[12.5px] text-muted">{t.pr.suggested}: <PriceText p={{ ...row.suggested, currency: "UZS" }} /></p>}
      </div>
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-5" role="radiogroup" aria-label={t.admin.pricingType}>
        {TYPES.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={p.pricing_type === k} onClick={() => set({ pricing_type: k })}
            className={`rounded-[14px] border p-3 text-left transition-all ${p.pricing_type === k ? "border-accent bg-surface shadow-[var(--shadow-soft)] ring-2 ring-accent/15" : "border-border bg-surface/60 hover:border-accent/40"}`}>
            <span className="block text-[13.5px] font-semibold">{t.pr.types[k]}</span>
            <span className="mt-0.5 block text-[11.5px] leading-snug text-muted">{t.pr.typeHints[k]}</span>
          </button>
        ))}
      </div>
      {p.pricing_type !== "CUSTOM_QUOTE" && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-[13px] font-medium lg:col-span-2">{t.pr.price}
            <input inputMode="numeric" className={`${field} mt-1.5 text-[15px] font-semibold tabular-nums`} value={som(p.base_price_minor)} onChange={(e) => set({ base_price_minor: toMinor(e.target.value) })} />
          </label>
          <label className="text-[13px] font-medium">{t.pr.unit}
            <input className={`${field} mt-1.5`} placeholder={t.pr.unitPh} value={p.unit_label?.[locale] ?? p.unit_label?.uz ?? ""} onChange={(e) => set({ unit_label: { ...p.unit_label, [locale]: e.target.value } })} disabled={!hasUnit} />
          </label>
          <label className="text-[13px] font-medium">{t.pr.minQty}
            <input type="number" min={1} className={`${field} mt-1.5`} value={p.min_quantity} onChange={(e) => set({ min_quantity: Math.max(1, Number(e.target.value) || 1) })} />
          </label>
          <label className="text-[13px] font-medium">{t.pr.maxQty}
            <input type="number" min={1} className={`${field} mt-1.5`} value={p.max_quantity} onChange={(e) => set({ max_quantity: Math.max(1, Number(e.target.value) || 1) })} />
          </label>
        </div>
      )}
      {p.pricing_type === "QUANTITY_TIERED" && (
        <div className="mt-4 rounded-[14px] border border-border bg-surface p-4">
          <p className="mb-2 text-[13px] font-semibold">{t.pr.tiers}</p>
          <ul className="space-y-2">
            {p.tiers.map((tier, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 text-[13px]">
                <input type="number" min={2} aria-label={t.pr.tierFrom} className={`${box} w-24`} value={tier.min_qty} onChange={(e) => set({ tiers: p.tiers.map((x, j) => j === i ? { ...x, min_qty: Number(e.target.value) || 0 } : x) })} />
                <span className="text-muted">{t.pr.tierFrom} →</span>
                <input inputMode="numeric" aria-label={t.pr.tierPrice} className={`${box} w-36 tabular-nums`} value={som(tier.unit_price_minor)} onChange={(e) => set({ tiers: p.tiers.map((x, j) => j === i ? { ...x, unit_price_minor: toMinor(e.target.value) } : x) })} />
                <span className="text-muted">{t.pr.tierPrice}</span>
                <button type="button" onClick={() => set({ tiers: p.tiers.filter((_, j) => j !== i) })} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-bg hover:text-danger" aria-label={t.common.delete}><Trash2 className="h-4 w-4" aria-hidden /></button>
              </li>
            ))}
          </ul>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => set({ tiers: [...p.tiers, { min_qty: (p.tiers.at(-1)?.min_qty ?? 1) + 10, unit_price_minor: p.base_price_minor }] })}><Plus className="h-3.5 w-3.5" aria-hidden />{t.pr.addTier}</Button>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-end gap-3">
        {p.deposit_type === "PERCENT" && (
          <label className="text-[13px] font-medium">{t.pr.deposit}
            <input type="number" min={0} max={100} className={`${box} mt-1.5 block w-28`} value={p.deposit_value} onChange={(e) => set({ deposit_value: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
          </label>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          {row.suggested && <Button variant="outline" disabled={busy} onClick={useSuggested}><Sparkles className="h-4 w-4" aria-hidden />{t.pr.useSuggested}</Button>}
          <Button variant="outline" onClick={onClose}>{t.pr.cancel}</Button>
          <Button loading={busy} onClick={() => save(p)}>{t.pr.save}</Button>
        </div>
      </div>
    </div>
  );
}

/** Click the price to change just the amount; Enter saves, Esc cancels. Other price types open the full editor. */
export function QuickPrice({ id, pricing, onSaved, onOpenFull, className }: { id: number; pricing: Pricing | null; onSaved: () => unknown; onOpenFull: () => void; className?: string }) {
  const { t, locale } = useI18n();
  const [edit, setEdit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const simple = !!pricing && pricing.pricing_type !== "CUSTOM_QUOTE";
  async function save() {
    if (!pricing || edit === null) return;
    const minor = Math.max(0, Math.round(Number(edit.replace(/\D/g, "")) || 0)) * 100;
    if (minor <= 0) { toast.error(t.ad.pricePositive); return; }
    if (minor === pricing.base_price_minor) { setEdit(null); return; }
    setBusy(true);
    try {
      const unit = pricing.unit_label ?? {};
      await api(`/admin/pricing/${id}?lang=${locale}`, { method: "PUT", body: { ...pricing, base_price_minor: minor, unit_label: { uz: unit.uz ?? "", en: unit.en || unit.uz || "", ru: unit.ru || unit.uz || "" } } });
      toast.success(t.pr.saved);
      setEdit(null);
      await onSaved();
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }
  if (edit !== null) {
    return (
      <span className={`inline-flex items-center gap-1 ${className ?? ""}`} onClick={(e) => e.stopPropagation()}>
        <input autoFocus inputMode="numeric" aria-label={t.pr.price} value={edit} disabled={busy}
          onChange={(e) => setEdit(e.target.value.replace(/[^\d ]/g, ""))}
          onKeyDown={(e) => { if (e.key === "Enter") void save(); if (e.key === "Escape") setEdit(null); }}
          className="h-8 w-[118px] rounded-[10px] border border-accent/60 bg-surface px-2.5 text-right text-[13.5px] font-semibold tabular-nums ring-4 ring-accent/10 focus:outline-none" />
        <button type="button" onClick={save} disabled={busy} className="grid h-8 w-8 place-items-center rounded-[10px] bg-accent text-accent-fg" aria-label={t.common.save}>✓</button>
        <button type="button" onClick={() => setEdit(null)} className="grid h-8 w-8 place-items-center rounded-[10px] text-muted hover:bg-raised" aria-label={t.common.cancel}>×</button>
      </span>
    );
  }
  return (
    <button type="button" title={t.ad.clickToEdit}
      onClick={(e) => { e.stopPropagation(); if (simple) setEdit(String(Math.round(pricing!.base_price_minor / 100))); else onOpenFull(); }}
      className={`group/p inline-flex items-center gap-1.5 rounded-[10px] px-2 py-1 text-left transition-colors hover:bg-tint-0/60 ${className ?? ""}`}>
      {pricing ? <PriceText p={pricing} /> : <span className="text-muted">{t.services.customQuote}</span>}
      <span className="text-[11px] text-muted opacity-0 transition-opacity group-hover/p:opacity-100" aria-hidden>✎</span>
    </button>
  );
}

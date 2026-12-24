"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Check, ChevronDown, ExternalLink, Settings2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Confirm, ErrorState, LoadingRows, Switch } from "@/components/ui/misc";
import { PrettySelect } from "@/components/ui/pretty-select";
import { LessonEditor } from "@/features/admin/lesson-editor";
import type { PType } from "@/features/admin/price-editor";
import { blankService, serviceBody, serviceFromApi, slugFrom, type Svc } from "@/features/admin/service-form";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { Translatable } from "@/types/api";

type Category = { id: number; name: Translatable };
type Lesson = { lesson_video_id?: string | null; lesson?: { price_minor: number; minutes: number | null } | null };
const spaced = (minor: number) => (minor ? String(Math.round(minor / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") : "");
const pill = (on: boolean) => cn("rounded-full border px-3.5 py-1.5 text-[13px] transition-colors", on ? "border-ink bg-ink text-ink-fg" : "border-border bg-surface hover:border-accent/50");

/** Side panel with only what is changed often; everything else stays on the full page. */
export function ServiceDrawer({ id, categories, slugs, canManage, onClose, onSaved, onDirty }: {
  id: number | "new"; categories: Category[]; slugs: string[]; canManage: boolean; onClose: () => void; onSaved: () => unknown; onDirty: (dirty: boolean) => void;
}) {
  const { t, locale } = useI18n();
  const S = t.ad.sv;
  const isNew = id === "new";
  const q = useQuery({ queryKey: ["admin-service", String(id)], queryFn: () => api<Svc & { archived_at: string | null }>(`/admin/services/${id}`), enabled: !isNew, refetchOnWindowFocus: false });
  const [s, setS] = useState<Svc | null>(null);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [more, setMore] = useState(false);
  const firstCat = categories[0]?.id ?? 0;
  useEffect(() => {
    if (isNew) setS((v) => v ?? { ...blankService(), category_id: firstCat, pricing: { ...blankService().pricing, pricing_type: "FIXED", max_quantity: 1 } });
    else if (q.data) setS(serviceFromApi(q.data));
  }, [isNew, q.data, firstCat]);

  function edit(patch: Partial<Svc>) { setS((v) => v && { ...v, ...patch }); onDirty(true); }
  const price = (patch: Partial<Svc["pricing"]>) => s && edit({ pricing: { ...s.pricing, ...patch } });

  const archived = !!q.data?.archived_at;
  const nameError = tried && s && !(s.name[locale] || s.name.uz).trim() ? S.needName : undefined;
  const quoted = s?.pricing.pricing_type === "CUSTOM_QUOTE";
  const priceError = tried && s && !quoted && s.pricing.base_price_minor <= 0 ? S.needPrice : undefined;

  async function save() {
    if (!s) return;
    setTried(true);
    const name = (s.name[locale] || s.name.uz).trim();
    if (!name || (s.pricing.pricing_type !== "CUSTOM_QUOTE" && s.pricing.base_price_minor <= 0)) return;
    if (!s.category_id) { toast.error(S.noCat); return; }
    setSaving(true);
    try {
      const p = s.pricing;
      const body = serviceBody({
        ...s, slug: isNew ? slugFrom(name, slugs) : s.slug, name: { ...s.name, uz: s.name.uz || name },
        pricing: { ...p, base_price_minor: p.pricing_type === "CUSTOM_QUOTE" ? 0 : p.base_price_minor, tiers: p.pricing_type === "QUANTITY_TIERED" ? p.tiers : [] },
      });
      await api(isNew ? "/admin/services" : `/admin/services/${id}`, { method: isNew ? "POST" : "PUT", body });
      toast.success(t.common.saved);
      onDirty(false);
      await onSaved();
      onClose();
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setSaving(false); }
  }
  async function setArchived(value: boolean) {
    try {
      await api(`/admin/services/${id}/${value ? "archive" : "restore"}`, { method: "POST" });
      onDirty(false);
      await onSaved();
      onClose();
    } catch (e) { toast.error(errorMessage(e, t)); }
  }

  const type = s?.pricing.pricing_type as PType | undefined;
  const types: { key: PType; label: string }[] = [{ key: "FIXED", label: S.fixed }, { key: "STARTING_FROM", label: S.from }, { key: "CUSTOM_QUOTE", label: S.quote }];
  const original = q.data?.pricing.pricing_type as PType | undefined;
  if (original === "PER_UNIT" || original === "QUANTITY_TIERED") types.push({ key: original, label: t.pr.types[original] });
  const hint = type === "FIXED" ? S.fixedHint : type === "STARTING_FROM" ? S.fromHint : type === "CUSTOM_QUOTE" ? S.quoteHint : type ? t.pr.typeHints[type] : "";
  const unit = s && type !== "FIXED" && !quoted ? s.pricing.unit_label[locale] || s.pricing.unit_label.uz : "";
  const hideable = !archived && s?.service_mode !== "FUTURE" && s?.service_mode !== "DISABLED";

  return (
    <DialogPrimitive.Root open modal={false} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()}
          className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-border bg-surface shadow-[var(--shadow-lift)] focus:outline-none sm:w-[400px]">
          <header className="flex items-center justify-between gap-3 px-6 pb-3 pt-5">
            <DialogPrimitive.Title className="display text-[22px]">{isNew ? t.admin.newService : S.edit}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-raised hover:text-fg" aria-label={t.common.close}><X className="h-5 w-5" aria-hidden /></DialogPrimitive.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
            {q.error ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} /> : !s ? <LoadingRows rows={6} /> : (
              <fieldset disabled={!canManage || saving} className="min-w-0 space-y-5">
                <div className={cn("rounded-[16px] px-4 py-2.5", s.is_active ? "bg-tint-1" : "bg-raised")}>
                  <Switch checked={s.is_active} onCheckedChange={(v) => edit({ is_active: v })} disabled={!canManage || !hideable}
                    label={<><span className="block font-semibold">{S.visible}</span><span className={cn("block text-[12.5px]", s.is_active ? "text-ok" : "text-muted")}>{archived ? S.status.archived : s.is_active ? S.visOn : S.visOff}</span></>} />
                </div>
                <Field label={t.admin.name} error={nameError}>{(fid, d) => (
                  <Input id={fid} aria-describedby={d} aria-invalid={!!nameError} value={s.name[locale] ?? ""} placeholder={s.name.uz} onChange={(e) => edit({ name: { ...s.name, [locale]: e.target.value } })} />
                )}</Field>
                {isNew && <CategoryField value={s.category_id} categories={categories} onChange={(category_id) => edit({ category_id })} />}
                <div>
                  {!quoted && (
                    <Field label={t.services.price} error={priceError}>{(fid, d) => (
                      <span className="relative block">
                        <Input id={fid} aria-describedby={d} aria-invalid={!!priceError} inputMode="numeric" className="h-12 pr-16 text-[19px] font-semibold tabular-nums" value={spaced(s.pricing.base_price_minor)}
                          onChange={(e) => price({ base_price_minor: Number(e.target.value.replace(/\D/g, "").slice(0, 11)) * 100 })} />
                        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[13.5px] text-muted">{s.pricing.currency === "UZS" ? S.sum : s.pricing.currency}</span>
                      </span>
                    )}</Field>
                  )}
                  {quoted && <p className="text-[13px] font-medium">{t.services.price}</p>}
                  <div className="mt-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t.admin.pricingType}>
                    {types.map((x) => <button key={x.key} type="button" role="radio" aria-checked={type === x.key} onClick={() => price({ pricing_type: x.key })} className={pill(type === x.key)}>{x.label}</button>)}
                  </div>
                  <p className="mt-2 text-[12.5px] text-muted">{hint}{unit && ` ${S.unitHint.replace("{u}", unit)}`}</p>
                </div>
                <Field label={t.admin.shortDesc}>{(fid) => (
                  <Textarea id={fid} rows={3} className="min-h-[88px]" value={s.short_description[locale] ?? ""} placeholder={s.short_description.uz} onChange={(e) => edit({ short_description: { ...s.short_description, [locale]: e.target.value } })} />
                )}</Field>
                {!isNew && q.data && (
                  <LessonEditor serviceId={Number(id)} canManage={canManage} videoId={(q.data as Lesson).lesson_video_id ?? null}
                    price={(q.data as Lesson).lesson?.price_minor ?? null} minutes={(q.data as Lesson).lesson?.minutes ?? null} />
                )}
                <div className="border-y border-border">
                  <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex w-full items-center gap-3 py-3.5 text-left text-[14px] hover:text-accent">
                    <Settings2 className="h-[18px] w-[18px] text-muted" aria-hidden /><span className="flex-1">{S.more}</span><ChevronDown className={cn("h-4 w-4 text-muted transition-transform", more && "rotate-180")} aria-hidden />
                  </button>
                  {more && (
                    <div className="space-y-4 pb-4">
                      {!isNew && <CategoryField value={s.category_id} categories={categories} onChange={(category_id) => edit({ category_id })} />}
                      {s.pricing.deposit_type === "PERCENT" && (
                        <div>
                          <p className="mb-2 text-[13px] font-medium">{t.pr.deposit}</p>
                          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t.pr.deposit}>
                            {[...new Set([0, 30, 50, 100, s.pricing.deposit_value])].sort((a, b) => a - b).map((v) => <button key={v} type="button" role="radio" aria-checked={s.pricing.deposit_value === v} onClick={() => price({ deposit_value: v })} className={pill(s.pricing.deposit_value === v)}>{v}%</button>)}
                          </div>
                        </div>
                      )}
                      <Switch label={t.admin.featured} checked={s.is_featured} onCheckedChange={(v) => edit({ is_featured: v })} disabled={!canManage} />
                      {!isNew && (
                        <div className="flex flex-wrap gap-1.5">
                          <Button asChild variant="outline" size="sm"><Link href={`/admin/services/${id}`}>{S.full}</Link></Button>
                          {s.is_active && <Button asChild variant="outline" size="sm"><Link href={`/services/${s.slug}`} target="_blank"><ExternalLink className="h-3.5 w-3.5" aria-hidden />{S.view}</Link></Button>}
                          {canManage && (archived
                            ? <Button type="button" variant="ghost" size="sm" onClick={() => setArchived(false)}><ArchiveRestore className="h-3.5 w-3.5" aria-hidden />{S.restore}</Button>
                            : <Confirm danger title={`${S.archive}: ${s.name[locale] || s.name.uz}`} confirmLabel={S.archive} onConfirm={() => setArchived(true)} trigger={<Button type="button" variant="ghost" size="sm"><Archive className="h-3.5 w-3.5" aria-hidden />{S.archive}</Button>} />)}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </fieldset>
            )}
          </div>
          {canManage && s && (
            <footer className="flex gap-2.5 border-t border-border px-6 py-4">
              <Button variant="outline" onClick={onClose}>{t.common.cancel}</Button>
              <Button className="flex-1" loading={saving} onClick={save}><Check className="h-4 w-4" aria-hidden />{t.common.save}</Button>
            </footer>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function CategoryField({ value, categories, onChange }: { value: number; categories: Category[]; onChange: (id: number) => void }) {
  const { t, locale } = useI18n();
  return (
    <Field label={t.admin.category}>{(fid) => (
      <PrettySelect id={fid} aria-label={t.admin.category} value={value ? String(value) : null} onValueChange={(v) => onChange(Number(v))}
        options={categories.map((c) => ({ value: String(c.id), label: c.name[locale] || c.name.uz || c.name.en }))} />
    )}</Field>
  );
}

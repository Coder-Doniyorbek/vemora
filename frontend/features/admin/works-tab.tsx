"use client";

import { useQuery } from "@tanstack/react-query";
import { Images, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Empty, Pill } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Confirm, Dialog, Switch } from "@/components/ui/misc";
import { photoPath } from "@/features/works";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";
import type { Paged, Service, Translatable } from "@/types/api";
import { PhotoInput } from "./photo-input";
import { TInput, emptyT } from "./translatable";

type Row = { id: number; title: Translatable; description: Translatable; service_id: number | null; before_attachment_id: number | null; after_attachment_id: number | null; before_url: string | null; after_url: string | null; sort_order: number; is_published: boolean };
const blank = (): Row => ({ id: 0, title: emptyT(), description: emptyT(), service_id: null, before_attachment_id: null, after_attachment_id: null, before_url: null, after_url: null, sort_order: 0, is_published: true });

export function WorksTab() {
  const { t, locale } = useI18n();
  const W = t.ad.wk;
  const q = useQuery({ queryKey: ["works-admin"], queryFn: () => api<{ items: Row[] }>("/admin/works") });
  const services = useQuery({ queryKey: ["works-services", locale], queryFn: () => api<Paged<Service>>(`/catalog/services?lang=${locale}&page_size=60`) });
  const [w, setW] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!w) return;
    if (!w.after_attachment_id) { toast.error(W.needPhoto); return; }
    if (!Object.values(w.title).some((x) => x.trim())) { toast.error(W.needTitle); return; }
    setBusy(true);
    const { title, description, service_id, before_attachment_id, after_attachment_id, sort_order, is_published } = w;
    try {
      await api(w.id ? `/admin/works/${w.id}` : "/admin/works", { method: w.id ? "PUT" : "POST", body: { title, description, service_id, before_attachment_id, after_attachment_id, sort_order, is_published } });
      toast.success(t.common.saved); setW(null); void q.refetch();
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }
  async function remove(id: number) {
    try { await api(`/admin/works/${id}`, { method: "DELETE" }); void q.refetch(); } catch (e) { toast.error(errorMessage(e, t)); }
  }
  const add = <Button size="sm" onClick={() => setW(blank())}><Plus className="h-4 w-4" aria-hidden />{W.add}</Button>;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><p className="max-w-[70ch] text-[13px] text-muted">{W.hint}</p>{!!q.data?.items.length && add}</div>
      {!q.data?.items.length ? <Empty icon={<Images />} title={W.empty} sub={W.emptySub} action={add} /> : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {q.data.items.map((x) => {
            const name = x.title[locale] || x.title.uz || x.title.ru || x.title.en;
            return (
              <li key={x.id} className="overflow-hidden rounded-[18px] border border-border bg-surface shadow-[var(--shadow-soft)]">
                <div className="flex gap-0.5">{[x.before_url, x.after_url].map((u) => u && <img key={u} src={photoPath(u)} alt="" loading="lazy" className="aspect-[4/3] w-full min-w-0 flex-1 object-cover" />)}</div>
                <div className="flex items-center gap-2 p-3.5">
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{name}</span>
                  <Pill tone={x.is_published ? "ok" : "muted"}>{x.is_published ? t.ad.ct.published : t.ad.ct.draft}</Pill>
                </div>
                <div className="flex justify-end gap-1 px-2.5 pb-2.5">
                  <Button size="sm" variant="ghost" onClick={() => setW(x)}>{t.common.edit}</Button>
                  <Confirm danger title={t.common.delete} body={name} confirmLabel={t.common.delete} onConfirm={() => remove(x.id)} trigger={<Button size="sm" variant="ghost">{t.common.delete}</Button>} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {w && (
        <Dialog wide open onOpenChange={(o) => !o && setW(null)} title={w.id ? t.common.edit : W.add} footer={<Button loading={busy} onClick={save}>{t.common.save}</Button>}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <PhotoInput label={W.before} value={w.before_attachment_id && w.before_url ? { id: w.before_attachment_id, url: w.before_url } : null} onChange={(p) => setW({ ...w, before_attachment_id: p?.id ?? null, before_url: p?.url ?? null })} />
              <PhotoInput label={W.after} value={w.after_attachment_id && w.after_url ? { id: w.after_attachment_id, url: w.after_url } : null} onChange={(p) => setW({ ...w, after_attachment_id: p?.id ?? null, after_url: p?.url ?? null })} />
            </div>
            <p className="text-[12.5px] text-muted">{W.privacy}</p>
            <TInput label={W.name} value={w.title} onChange={(v) => setW({ ...w, title: v })} required />
            <TInput label={W.about} value={w.description} onChange={(v) => setW({ ...w, description: v })} multiline />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={W.service}>{(id) => <Select id={id} value={w.service_id ?? ""} onChange={(e) => setW({ ...w, service_id: e.target.value ? Number(e.target.value) : null })}><option value="">—</option>{services.data?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
              <Field label={W.order}>{(id) => <Input id={id} type="number" min={0} value={w.sort_order} onChange={(e) => setW({ ...w, sort_order: Math.max(0, Number(e.target.value) || 0) })} />}</Field>
            </div>
            <Switch label={t.admin.publish} checked={w.is_published} onCheckedChange={(v) => setW({ ...w, is_published: v })} />
          </div>
        </Dialog>
      )}
    </>
  );
}

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ChevronDown, Eye, EyeOff, FolderInput, FolderTree, ListChecks, Pencil, Percent, Plus, Star, StarOff, Wrench, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AdminHeader, Chips, Empty, Pill, SearchBox } from "@/components/admin/kit";
import { CategoryIcon } from "@/components/category-icon";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Dialog, ErrorState, LoadingRows, Switch } from "@/components/ui/misc";
import { PrettySelect } from "@/components/ui/pretty-select";
import { PriceText, type Pricing } from "@/features/admin/price-editor";
import { ServiceDrawer } from "@/features/admin/service-drawer";
import { TInput, emptyT } from "@/features/admin/translatable";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { Translatable } from "@/types/api";

type AdminService = {
  id: number; slug: string; name: Translatable; short_description: Translatable; image_url: string | null; category: { id?: number; slug: string; name: Translatable; icon?: string };
  is_active: boolean; is_featured: boolean; ai_eligible: boolean; archived_at: string | null; order_count: number; mode?: string; pricing: Pricing | null;
};
type Cat = { id: number; slug: string; name: Translatable; description: Translatable; icon: string; sort_order: number; is_active: boolean };
type Status = "all" | "active" | "off" | "featured" | "unpriced" | "archived";
type Bulk = "activate" | "deactivate" | "feature" | "unfeature" | "archive" | "restore" | "move" | "price_percent";
type Data = { items: AdminService[] };
const KEY = ["admin-services", "all"];

export default function AdminServices() {
  const { t, locale } = useI18n();
  const S = t.ad.sv;
  const { data: me } = useMe();
  const canManage = !!me?.permissions.includes("services.manage");
  const q = useQuery({ queryKey: KEY, queryFn: () => api<Data>("/admin/services?include_archived=true") });
  const cats = useQuery({ queryKey: ["admin-cats"], queryFn: () => api<{ items: Cat[] }>("/admin/categories") });
  const [cat, setCat] = useState<Cat | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const [sel, setSel] = useState<number[]>([]);
  const [picking, setPicking] = useState(false);
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<Status>("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<number | "new" | null>(null);
  const [leaveTo, setLeaveTo] = useState<{ to: number | "new" | null } | null>(null);
  const dirty = useRef(false);
  const qc = useQueryClient();
  const [move, setMove] = useState(false);
  const [moveTo, setMoveTo] = useState("");
  const [pct, setPct] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tr = (v: Translatable | undefined) => (v ? v[locale] || v.uz || v.en || "" : "");

  const all = q.data?.items ?? [];
  const unpriced = (s: AdminService) => !s.pricing || (s.pricing.pricing_type !== "CUSTOM_QUOTE" && s.pricing.base_price_minor <= 0);
  const live = all.filter((s) => !s.archived_at);
  const counts: Record<Status, number> = {
    all: live.length, active: live.filter((s) => s.is_active).length, off: live.filter((s) => !s.is_active).length,
    featured: live.filter((s) => s.is_featured).length, unpriced: live.filter(unpriced).length, archived: all.length - live.length,
  };
  const needle = search.trim().toLocaleLowerCase();
  const shown = useMemo(() => all.filter((s) => {
    if (status === "archived" ? !s.archived_at : !!s.archived_at) return false;
    if (status === "active" && !s.is_active) return false;
    if (status === "off" && s.is_active) return false;
    if (status === "featured" && !s.is_featured) return false;
    if (status === "unpriced" && !unpriced(s)) return false;
    return !needle || tr(s.name).toLocaleLowerCase().includes(needle) || s.slug.includes(needle);
  }), [all, status, needle, locale]); // eslint-disable-line react-hooks/exhaustive-deps
  const catList = cats.data?.items ?? [];
  const groups = useMemo(() => {
    const order = catList.map((c) => c.slug);
    const bySlug = new Map<string, AdminService[]>();
    for (const s of shown) bySlug.set(s.category.slug, [...(bySlug.get(s.category.slug) ?? []), s]);
    return [...bySlug].sort(([a], [b]) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  }, [shown, cats.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const narrowed = !!needle || status !== "all";
  // with nothing filtered: the first group and the ones already on the site are open, the rest wait folded
  const isOpen = (slug: string, i: number, items: AdminService[]) => folded[slug] === undefined ? narrowed || i === 0 || items.some((s) => s.is_active) : !folded[slug];
  const toggle = (id: number) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  /** Leaving a half-edited service asks first, whatever was clicked. */
  function show(to: number | "new" | null) {
    if (dirty.current && to !== open) setLeaveTo({ to });
    else setOpen(to);
  }
  async function toggleLive(s: AdminService, live: boolean) {
    const put = (is_active: boolean) => qc.setQueryData<Data>(KEY, (d) => d && { ...d, items: d.items.map((x) => (x.id === s.id ? { ...x, is_active } : x)) });
    put(live);
    try {
      const r = await api<{ updated: number }>("/admin/services/bulk", { body: { ids: [s.id], action: live ? "activate" : "deactivate" } });
      if (!r.updated) { put(!live); toast.error(S.cantShow); return; }
      toast.success(live ? S.nowOn : S.nowOff);
      void qc.invalidateQueries({ queryKey: ["admin-service", String(s.id)] });
    } catch (e) { put(!live); toast.error(errorMessage(e, t)); }
  }

  async function bulk(action: Bulk, ids = sel, extra: Record<string, unknown> = {}) {
    setBusy(true);
    try {
      const r = await api<{ updated: number; skipped: number }>("/admin/services/bulk", { body: { ids, action, ...extra } });
      toast.success(t.ad.bulkDone.replace("{n}", String(r.updated)) + (r.skipped ? ` · ${t.ad.bulkSkipped.replace("{n}", String(r.skipped))}` : ""));
      if (ids === sel) setSel([]);
      setMove(false); setPct(null);
      await q.refetch();
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }

  return (
    <div className={cn("transition-[padding]", open !== null && "xl:pr-[372px]")}>
      <AdminHeader icon={<Wrench />} title={t.admin.services} sub={S.sub.replace("{n}", String(counts.all)).replace("{a}", String(counts.active)).replace("{c}", String(catList.length))}
        actions={canManage && <>
          <Button variant="outline" onClick={() => setCatsOpen(true)}><FolderTree className="h-4 w-4" aria-hidden />{t.admin.categories}</Button>
          <Button onClick={() => show("new")}><Plus className="h-4 w-4" aria-hidden />{t.admin.newService}</Button>
        </>} />

      <SearchBox value={search} onChange={setSearch} placeholder={t.pr.search} className="mb-3" />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <Chips label={t.common.status} value={status} onChange={(k) => { setStatus(k); setSel([]); setFolded({}); }}
          items={(["all", "active", "off", "featured", "unpriced", "archived"] as Status[]).filter((k, i) => i < 3 || counts[k] > 0 || k === status).map((k) => ({ key: k, label: S.status[k], count: counts[k], tone: k === "unpriced" ? "accent" as const : undefined }))} />
        {canManage && shown.length > 0 && (
          <button type="button" aria-pressed={picking} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] hover:bg-raised", picking ? "text-accent" : "text-muted")} onClick={() => { setPicking(!picking); setSel([]); }}>
            <ListChecks className="h-4 w-4" aria-hidden />{picking ? S.pickDone : S.pick}
          </button>
        )}
      </div>

      {q.isLoading ? <LoadingRows rows={6} /> : q.error ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} /> : groups.length === 0 ? (
        <Empty icon={<Wrench />} title={t.pr.none} sub={S.emptySub} action={canManage && <Button size="sm" onClick={() => show("new")}><Plus className="h-4 w-4" aria-hidden />{t.admin.newService}</Button>} />
      ) : (
        <div className="space-y-3.5">
          {groups.map(([slug, items], i) => {
            const cat = catList.find((c) => c.slug === slug) ?? items[0]!.category;
            const index = Math.max(0, catList.findIndex((c) => c.slug === slug));
            const unfolded = isOpen(slug, i, items);
            const picked = items.every((s) => sel.includes(s.id));
            return (
              <section key={slug} aria-label={tr(cat.name)} className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
                <div className="flex items-center gap-3 pl-4 pr-2">
                  {picking && <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" aria-label={tr(cat.name)} checked={picked} onChange={() => setSel((v) => picked ? v.filter((x) => !items.some((s) => s.id === x)) : [...new Set([...v, ...items.map((s) => s.id)])])} />}
                  <button type="button" aria-expanded={unfolded} onClick={() => setFolded((f) => ({ ...f, [slug]: unfolded }))} className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-2 text-left hover:text-accent">
                    <CategoryIcon name={cat.icon ?? "sparkles"} index={index} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{tr(cat.name)}</span>
                    <span className="whitespace-nowrap text-[12.5px] tabular-nums text-muted">{status === "archived" ? items.length : S.live.replace("{a}", String(items.filter((s) => s.is_active).length)).replace("{n}", String(items.length))}</span>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted transition-transform", unfolded && "rotate-180")} aria-hidden />
                  </button>
                </div>
                {unfolded && (
                  <ul className="divide-y divide-border border-t border-border">
                    {items.map((s) => (
                      <li key={s.id} className={cn("flex items-center gap-3 px-4 transition-colors", open === s.id ? "bg-soft-2 shadow-[inset_3px_0_0_var(--accent)]" : "hover:bg-raised/40")}>
                        {picking && <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={sel.includes(s.id)} onChange={() => toggle(s.id)} aria-label={tr(s.name)} />}
                        <button type="button" onClick={() => show(s.id)} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5 py-3 text-left">
                          <span className="min-w-0 flex-1 basis-[170px]">
                            <span className="flex items-center gap-1.5 text-[14.5px] font-medium"><span className="min-w-0">{tr(s.name) || s.slug}</span>{s.is_featured && <Star className="h-3.5 w-3.5 shrink-0 fill-current text-accent" aria-label={t.ax.featured} />}</span>
                            <span className="block text-[12.5px] text-muted">{s.mode === "FUTURE" ? S.modeFuture : s.mode === "DISABLED" ? S.modeDisabled : t.biz.modes[(s.mode ?? "ONLINE") as keyof typeof t.biz.modes]}</span>
                          </span>
                          {unpriced(s) ? <Pill tone="warn">{t.pr.filters.unpriced}</Pill> : <span className="text-[13.5px] font-semibold">{s.pricing && <PriceText p={s.pricing} />}</span>}
                        </button>
                        {canManage && !s.archived_at
                          ? <Switch label={<span className="sr-only">{`${S.visible}: ${tr(s.name)}`}</span>} checked={s.is_active} disabled={s.mode === "FUTURE" || s.mode === "DISABLED" || open === s.id} onCheckedChange={(v) => void toggleLive(s, v)} />
                          : <Pill tone={s.is_active ? "ok" : "muted"}>{s.archived_at ? S.status.archived : s.is_active ? S.onSite : S.hidden}</Pill>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {sel.length > 0 && canManage && (
        <div className="sticky bottom-4 z-30 mr-16 mt-4 flex flex-wrap items-center gap-1.5 rounded-[18px] border border-border bg-ink px-3 py-2.5 text-ink-fg shadow-[var(--shadow-lift)]">
          <span className="px-2 text-[13.5px] font-medium">{t.ad.selected.replace("{n}", String(sel.length))}</span>
          <span className="mx-1 h-5 w-px bg-white/15" aria-hidden />
          {status === "archived" ? (
            <BarBtn onClick={() => bulk("restore")} disabled={busy}><ArchiveRestore />{S.restore}</BarBtn>
          ) : (
            <>
              <BarBtn onClick={() => bulk("activate")} disabled={busy}><Eye />{S.show}</BarBtn>
              <BarBtn onClick={() => bulk("deactivate")} disabled={busy}><EyeOff />{S.hide}</BarBtn>
              <BarBtn onClick={() => bulk("feature")} disabled={busy}><Star />{S.feature}</BarBtn>
              <BarBtn onClick={() => bulk("unfeature")} disabled={busy}><StarOff />{S.unfeature}</BarBtn>
              <BarBtn onClick={() => { setMoveTo(""); setMove(true); }} disabled={busy}><FolderInput />{S.move}</BarBtn>
              <BarBtn onClick={() => setPct("10")} disabled={busy}><Percent />{S.price}</BarBtn>
              <BarBtn onClick={() => bulk("archive")} disabled={busy} danger><Archive />{S.archive}</BarBtn>
            </>
          )}
          <button type="button" onClick={() => setSel([])} className="ml-auto grid h-8 w-8 place-items-center rounded-full hover:bg-white/10" aria-label={t.common.cancel}><X className="h-4 w-4" /></button>
        </div>
      )}

      <Dialog open={move} onOpenChange={setMove} title={S.moveTitle.replace("{n}", String(sel.length))}
        footer={<><Button variant="ghost" onClick={() => setMove(false)}>{t.common.cancel}</Button><Button loading={busy} disabled={!moveTo} onClick={() => bulk("move", sel, { category_id: Number(moveTo) })}>{S.move}</Button></>}>
        <PrettySelect value={moveTo} onValueChange={setMoveTo} placeholder={t.admin.categories} aria-label={t.admin.categories}
          options={catList.map((c) => ({ value: String(c.id), label: tr(c.name) }))} />
      </Dialog>
      <Dialog open={pct !== null} onOpenChange={(o) => !o && setPct(null)} title={S.priceTitle.replace("{n}", String(sel.length))}
        footer={<><Button variant="ghost" onClick={() => setPct(null)}>{t.common.cancel}</Button><Button loading={busy} disabled={!Number(pct)} onClick={() => bulk("price_percent", sel, { percent: Number(pct) })}>{t.ad.pz.apply}</Button></>}>
        <div className="flex flex-wrap gap-2">
          {["-20", "-10", "-5", "5", "10", "20"].map((v) => (
            <button key={v} type="button" onClick={() => setPct(v)} className={cn("rounded-full border px-3.5 py-1.5 text-[13px] tabular-nums", pct === v ? "border-ink bg-ink text-ink-fg" : "border-border hover:border-accent/50")}>{Number(v) > 0 ? "+" : ""}{v}%</button>
          ))}
        </div>
        <Field label="%" className="mt-4">{(id) => <Input id={id} inputMode="numeric" value={pct ?? ""} onChange={(e) => setPct(e.target.value.replace(/[^\d-]/g, "").slice(0, 4))} className="h-10 w-32" />}</Field>
        <p className="mt-3 text-[12.5px] text-muted">{t.ad.pz.pctHint}</p>
      </Dialog>
      {open !== null && <ServiceDrawer key={String(open)} id={open} categories={catList} slugs={all.map((s) => s.slug)} canManage={canManage} onClose={() => show(null)} onSaved={() => { if (open !== "new") qc.removeQueries({ queryKey: ["admin-service", String(open)] }); return q.refetch(); }} onDirty={(v) => { dirty.current = v; }} />}
      <Dialog open={!!leaveTo} onOpenChange={(o) => !o && setLeaveTo(null)} title={S.unsaved}
        footer={<><Button variant="ghost" onClick={() => { dirty.current = false; setOpen(leaveTo?.to ?? null); setLeaveTo(null); }}>{S.leave}</Button><Button onClick={() => setLeaveTo(null)}>{S.stay}</Button></>}>
        <p className="text-[14px] text-muted">{S.unsavedSub}</p>
      </Dialog>
      <CategoriesDialog open={catsOpen} onClose={() => setCatsOpen(false)} cats={catList} services={live} onEdit={(c) => setCat(c)} />
      {cat && <CategoryDialog cat={cat} onClose={() => { setCat(null); void cats.refetch(); }} />}
    </div>
  );
}

function BarBtn({ children, onClick, disabled, danger }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return <button type="button" onClick={onClick} disabled={disabled} className={cn("inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[12.5px] transition-colors disabled:opacity-50 [&>svg]:h-3.5 [&>svg]:w-3.5", danger ? "text-[#ffb4a8] hover:bg-white/10 dark:text-danger" : "hover:bg-white/10")}>{children}</button>;
}

function CategoriesDialog({ open, onClose, cats, services, onEdit }: { open: boolean; onClose: () => void; cats: Cat[]; services: AdminService[]; onEdit: (c: Cat) => void }) {
  const { t, locale } = useI18n();
  const tr = (v: Translatable) => v[locale] || v.uz || v.en || "";
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={t.admin.categories} wide
      footer={<Button onClick={() => onEdit({ id: 0, slug: "", name: emptyT(), description: emptyT(), icon: "sparkles", sort_order: 0, is_active: true })}><Plus className="h-4 w-4" aria-hidden />{t.admin.newCategory}</Button>}>
      <ul className="grid gap-2 sm:grid-cols-2">
        {cats.map((c, i) => (
          <li key={c.id}>
            <button type="button" onClick={() => onEdit(c)} className={cn("flex w-full items-center gap-3 rounded-[14px] border border-border px-3 py-2.5 text-left transition-colors hover:border-accent/50 hover:bg-tint-0/30", !c.is_active && "opacity-55")}>
              <CategoryIcon name={c.icon} index={i} size="sm" />
              <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{tr(c.name)}</span><span className="block text-[11.5px] text-muted">{c.slug}</span></span>
              <span className="text-[12px] tabular-nums text-muted">{services.filter((s) => s.category.slug === c.slug).length}</span>
              <Pencil className="h-3.5 w-3.5 text-muted" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

function CategoryDialog({ cat, onClose }: { cat: Cat; onClose: () => void }) {
  const { t } = useI18n();
  const [c, setC] = useState(cat);
  async function save() {
    try {
      const body = { slug: c.slug, name: c.name, description: c.description, icon: c.icon, sort_order: c.sort_order, is_active: c.is_active };
      await api(c.id ? `/admin/categories/${c.id}` : "/admin/categories", { method: c.id ? "PUT" : "POST", body });
      toast.success(t.common.saved);
      onClose();
    } catch (e) { toast.error(errorMessage(e, t)); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={c.id ? t.ax.editCat : t.admin.newCategory} footer={<Button onClick={save}>{t.common.save}</Button>}>
      <div className="space-y-4">
        <Field label={t.admin.slug}>{(id) => <Input id={id} value={c.slug} onChange={(e) => setC({ ...c, slug: e.target.value.toLowerCase() })} pattern="[a-z0-9-]+" />}</Field>
        <TInput label={t.admin.name} value={c.name} onChange={(v) => setC({ ...c, name: v })} required />
        <TInput label={t.admin.fullDesc} value={c.description} onChange={(v) => setC({ ...c, description: v })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.admin.icon}>{(id) => <Input id={id} value={c.icon} onChange={(e) => setC({ ...c, icon: e.target.value })} />}</Field>
          <Field label="#">{(id) => <Input id={id} type="number" value={c.sort_order} onChange={(e) => setC({ ...c, sort_order: Number(e.target.value) })} />}</Field>
        </div>
        <Switch label={t.admin.active} checked={c.is_active} onCheckedChange={(v) => setC({ ...c, is_active: v })} />
      </div>
    </Dialog>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Bot, ExternalLink, Eye, EyeOff, FolderInput, FolderTree, MapPin, Package, Pencil, Percent, Plus, Star, StarOff, Wrench, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminHeader, Chips, Empty, Pill, SearchBox } from "@/components/admin/kit";
import { CategoryIcon } from "@/components/category-icon";
import { ServicePhoto } from "@/components/service-photo";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Dialog, ErrorState, LoadingRows, Pager, Switch } from "@/components/ui/misc";
import { PrettySelect } from "@/components/ui/pretty-select";
import { PriceDialog, QuickPrice, type Pricing } from "@/features/admin/price-editor";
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
const SIZE = 12;

export default function AdminServices() {
  const { t, locale } = useI18n();
  const S = t.ad.sv;
  const { data: me } = useMe();
  const canManage = !!me?.permissions.includes("services.manage");
  const q = useQuery({ queryKey: ["admin-services", "all"], queryFn: () => api<{ items: AdminService[] }>("/admin/services?include_archived=true") });
  const cats = useQuery({ queryKey: ["admin-cats"], queryFn: () => api<{ items: Cat[] }>("/admin/categories") });
  const [cat, setCat] = useState<Cat | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const [sel, setSel] = useState<number[]>([]);
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState<Status>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [priceOf, setPriceOf] = useState<AdminService | null>(null);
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
    if (category !== "all" && s.category.slug !== category) return false;
    return !needle || tr(s.name).toLocaleLowerCase().includes(needle) || s.slug.includes(needle);
  }), [all, status, category, needle, locale]); // eslint-disable-line react-hooks/exhaustive-deps
  const pageItems = shown.slice((page - 1) * SIZE, page * SIZE);
  const catList = cats.data?.items ?? [];
  const go = (fn: () => void) => { fn(); setPage(1); };
  const toggle = (id: number) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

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
    <>
      <AdminHeader icon={<Wrench />} title={t.admin.services} sub={S.sub.replace("{n}", String(counts.all)).replace("{a}", String(counts.active)).replace("{c}", String(catList.length))}
        actions={canManage && <>
          <Button variant="outline" onClick={() => setCatsOpen(true)}><FolderTree className="h-4 w-4" aria-hidden />{t.admin.categories}</Button>
          <Button asChild><Link href="/admin/services/new"><Plus className="h-4 w-4" aria-hidden />{t.admin.newService}</Link></Button>
        </>} />

      <div className="mb-3 flex flex-wrap items-center gap-2.5">
        <SearchBox value={search} onChange={(v) => go(() => setSearch(v))} placeholder={t.ax.searchSvc} className="max-w-[340px]" />
        <div className="w-full sm:w-[240px]">
          <PrettySelect value={category} onValueChange={(v) => go(() => setCategory(v))} aria-label={t.admin.categories} className="h-10"
            options={[{ value: "all", label: `${t.ad.pz.allCats} · ${live.length}` }, ...catList.map((c) => ({ value: c.slug, label: `${tr(c.name)} · ${live.filter((s) => s.category.slug === c.slug).length}` }))]} />
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Chips label={t.common.status} value={status} onChange={(k) => go(() => { setStatus(k); setSel([]); })}
          items={(["all", "active", "off", "featured", "unpriced", "archived"] as Status[]).map((k) => ({ key: k, label: S.status[k], count: counts[k], tone: k === "unpriced" ? "accent" as const : undefined }))} />
        {canManage && pageItems.length > 0 && (
          <button type="button" className="text-[12.5px] text-muted hover:text-fg" onClick={() => setSel(pageItems.every((s) => sel.includes(s.id)) ? sel.filter((x) => !pageItems.some((s) => s.id === x)) : [...new Set([...sel, ...pageItems.map((s) => s.id)])])}>
            {pageItems.every((s) => sel.includes(s.id)) ? S.unselectPage : S.selectPage}
          </button>
        )}
      </div>

      {q.isLoading ? <LoadingRows rows={6} /> : q.error ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} /> : pageItems.length === 0 ? (
        <Empty icon={<Wrench />} title={t.pr.none} sub={S.emptySub} action={canManage && <Button asChild size="sm"><Link href="/admin/services/new"><Plus className="h-4 w-4" />{t.admin.newService}</Link></Button>} />
      ) : (
        <>
          <ul className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {pageItems.map((s) => {
              const on = sel.includes(s.id);
              return (
                <li key={s.id} className={cn("group relative flex flex-col overflow-hidden rounded-[20px] border bg-surface shadow-[var(--shadow-soft)] transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]",
                  on ? "border-accent ring-2 ring-accent/30" : "border-border", !s.is_active && !on && "opacity-[0.88]")}>
                  <div className="relative">
                    <Link href={`/admin/services/${s.id}`} tabIndex={-1} aria-hidden>
                      <ServicePhoto src={s.image_url} slug={s.slug} category={s.category.slug} alt="" className={cn("aspect-[16/9] w-full rounded-none", !s.is_active && "grayscale-[0.6]")} />
                    </Link>
                    {canManage && (
                      <label className={cn("absolute left-2.5 top-2.5 grid h-8 w-8 cursor-pointer place-items-center rounded-[10px] bg-surface/90 shadow-sm backdrop-blur transition-opacity", on ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100")}>
                        <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={on} onChange={() => toggle(s.id)} aria-label={tr(s.name)} />
                      </label>
                    )}
                    <span className="absolute right-2.5 top-2.5 flex gap-1.5">
                      {s.is_featured && <span className="grid h-7 w-7 place-items-center rounded-full bg-accent text-accent-fg shadow-sm" title={t.ax.featured}><Star className="h-3.5 w-3.5 fill-current" aria-hidden /></span>}
                      {s.mode === "LOCAL" && <span className="grid h-7 w-7 place-items-center rounded-full bg-surface/90 text-accent shadow-sm" title={t.ax.local}><MapPin className="h-3.5 w-3.5" aria-hidden /></span>}
                      {s.ai_eligible && <span className="grid h-7 w-7 place-items-center rounded-full bg-surface/90 shadow-sm" title="AI"><Bot className="h-3.5 w-3.5" aria-hidden /></span>}
                    </span>
                    <span className={cn("absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium shadow-sm",
                      s.archived_at ? "bg-danger text-white" : s.is_active ? "bg-surface/95 text-ok" : "bg-ink/85 text-ink-fg")}>
                      <span className={cn("h-1.5 w-1.5 rounded-full", s.archived_at ? "bg-white" : s.is_active ? "bg-ok" : "bg-ink-fg/60")} />
                      {s.archived_at ? S.status.archived : s.is_active ? S.onSite : S.hidden}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col px-4 pb-3 pt-3">
                    <p className="flex items-center gap-1.5 truncate text-[11.5px] text-muted">{tr(s.category.name)}</p>
                    <Link href={`/admin/services/${s.id}`} className="mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug hover:text-accent">{tr(s.name) || s.slug}</Link>
                    {tr(s.short_description) && <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-muted">{tr(s.short_description)}</p>}
                    <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                      <span className="min-w-0 text-[13.5px] font-semibold">
                        {canManage && !s.archived_at ? <QuickPrice id={s.id} pricing={s.pricing} onSaved={() => q.refetch()} onOpenFull={() => setPriceOf(s)} className="-ml-2" />
                          : unpriced(s) ? <span className="text-muted">—</span> : <span className="text-muted">{t.pr.types[s.pricing?.pricing_type ?? "CUSTOM_QUOTE"]}</span>}
                      </span>
                      {unpriced(s) && !s.archived_at && <Pill tone="warn">{t.pr.filters.unpriced}</Pill>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 border-t border-border px-2.5 py-1.5">
                    <span className="inline-flex items-center gap-1 px-1.5 text-[12px] tabular-nums text-muted" title={t.ax.cols.orders}><Package className="h-3.5 w-3.5" aria-hidden />{s.order_count}</span>
                    <span className="ml-auto flex items-center">
                      {canManage && !s.archived_at && (
                        <IconBtn label={s.is_active ? S.hide : S.show} onClick={() => bulk(s.is_active ? "deactivate" : "activate", [s.id])}>{s.is_active ? <EyeOff /> : <Eye />}</IconBtn>
                      )}
                      {canManage && !s.archived_at && <IconBtn label={s.is_featured ? S.unfeature : S.feature} onClick={() => bulk(s.is_featured ? "unfeature" : "feature", [s.id])}>{s.is_featured ? <StarOff /> : <Star />}</IconBtn>}
                      {canManage && s.archived_at && <IconBtn label={S.restore} onClick={() => bulk("restore", [s.id])}><ArchiveRestore /></IconBtn>}
                      <IconBtn label={t.pr.edit} href={`/admin/services/${s.id}`}><Pencil /></IconBtn>
                      {!s.archived_at && <IconBtn label={S.view} href={`/services/${s.slug}`} external><ExternalLink /></IconBtn>}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          <Pager page={page} total={shown.length} size={SIZE} onPage={setPage} />
        </>
      )}

      {sel.length > 0 && canManage && (
        <div className="sticky bottom-4 z-30 mt-4 flex flex-wrap items-center gap-1.5 rounded-[18px] border border-border bg-ink px-3 py-2.5 text-ink-fg shadow-[var(--shadow-lift)]">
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
      <PriceDialog row={priceOf ? { id: priceOf.id, name: tr(priceOf.name), pricing: priceOf.pricing, suggested: null } : null} onClose={() => setPriceOf(null)} onSaved={() => q.refetch()} />
      <CategoriesDialog open={catsOpen} onClose={() => setCatsOpen(false)} cats={catList} services={live} onEdit={(c) => setCat(c)} />
      {cat && <CategoryDialog cat={cat} onClose={() => { setCat(null); void cats.refetch(); }} />}
    </>
  );
}

function IconBtn({ label, onClick, href, external, children }: { label: string; onClick?: () => void; href?: string; external?: boolean; children: React.ReactNode }) {
  const cls = "grid h-8 w-8 place-items-center rounded-[10px] text-muted transition-colors hover:bg-raised hover:text-accent [&>svg]:h-4 [&>svg]:w-4";
  if (href) return <Link href={href} title={label} aria-label={label} className={cls} target={external ? "_blank" : undefined}>{children}</Link>;
  return <button type="button" title={label} aria-label={label} onClick={onClick} className={cls}>{children}</button>;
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

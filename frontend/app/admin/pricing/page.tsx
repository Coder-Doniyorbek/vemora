"use client";

import { useQuery } from "@tanstack/react-query";
import { Coins, Lightbulb, Percent, Settings2, Sparkles, Wand2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminHeader, Chips, Empty, Pill, SearchBox } from "@/components/admin/kit";
import { CategoryIcon } from "@/components/category-icon";
import { Button } from "@/components/ui/button";
import { Dialog, ErrorState, LoadingRows, Pager } from "@/components/ui/misc";
import { PrettySelect } from "@/components/ui/pretty-select";
import { PriceDialog, PriceText, QuickPrice, TYPES, type PType, type PriceRow, type Pricing } from "@/features/admin/price-editor";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";

type Row = PriceRow & { slug: string; is_active: boolean; mode: string; category: { slug: string; name: string; icon: string }; unpriced: boolean };
type Data = { items: Row[]; unpriced: number; suggestable: number };
type Filter = "all" | "unpriced" | "differs";
const SIZE = 14;
const TYPE_COLOR: Record<PType, string> = { FIXED: "bg-[#7fb069]", PER_UNIT: "bg-[#6c9bcf]", QUANTITY_TIERED: "bg-[#c49bd8]", STARTING_FROM: "bg-accent", CUSTOM_QUOTE: "bg-muted/40" };

export default function AdminPrices() {
  const { t, locale } = useI18n();
  const P = t.ad.pz;
  const { data: me } = useMe();
  const canManage = !!me?.permissions.includes("services.manage");
  const q = useQuery({ queryKey: ["admin-pricing", locale], queryFn: () => api<Data>(`/admin/pricing?lang=${locale}`) });
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Row | null>(null);
  const [fill, setFill] = useState(false);
  const [sel, setSel] = useState<number[]>([]);
  const [pct, setPct] = useState("10");
  const [busy, setBusy] = useState(false);

  const items = q.data?.items ?? [];
  const differs = (r: Row) => !!r.suggested && !!r.pricing && (r.pricing.pricing_type !== r.suggested.pricing_type || r.pricing.base_price_minor !== r.suggested.base_price_minor);
  const cats = useMemo(() => { const m = new Map<string, Row["category"]>(); items.forEach((r) => m.set(r.category.slug, r.category)); return [...m.values()]; }, [items]);
  const needle = search.trim().toLocaleLowerCase();
  const shown = items.filter((r) => (cat === "all" || r.category.slug === cat)
    && (!needle || r.name.toLocaleLowerCase().includes(needle) || r.slug.includes(needle))
    && (filter === "all" || (filter === "unpriced" ? r.unpriced : differs(r))));
  const pageRows = shown.slice((page - 1) * SIZE, page * SIZE);
  const groups = cats.map((c, i) => ({ c, i, rows: pageRows.filter((r) => r.category.slug === c.slug) })).filter((g) => g.rows.length);
  const byType = TYPES.map((k) => ({ k, n: items.filter((r) => !r.unpriced && (r.pricing?.pricing_type ?? "CUSTOM_QUOTE") === k).length }));
  const priced = items.filter((r) => !r.unpriced).length;
  const coverage = items.length ? Math.round((priced / items.length) * 100) : 0;
  const toggle = (id: number) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const go = (fn: () => void) => { fn(); setPage(1); };

  async function fillAll() {
    setBusy(true);
    try {
      const r = await api<{ changed: number }>(`/admin/pricing/apply-suggested?lang=${locale}`, { body: {} });
      toast.success(t.pr.applied.replace("{n}", String(r.changed)));
      setFill(false);
      await q.refetch();
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }
  async function bulkPct() {
    const n = Number(pct);
    if (!n) return;
    setBusy(true);
    try {
      const r = await api<{ updated: number; skipped: number }>("/admin/services/bulk", { body: { ids: sel, action: "price_percent", percent: n } });
      toast.success(t.ad.bulkDone.replace("{n}", String(r.updated)) + (r.skipped ? ` · ${t.ad.bulkSkipped.replace("{n}", String(r.skipped))}` : ""));
      setSel([]);
      await q.refetch();
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }

  return (
    <>
      <AdminHeader icon={<Coins />} title={t.pr.title} sub={t.pr.sub}
        actions={canManage && (q.data?.suggestable ?? 0) > 0 && <Button onClick={() => setFill(true)}><Wand2 className="h-4 w-4" aria-hidden />{t.pr.fillAll} · {q.data?.suggestable}</Button>} />

      {/* coverage */}
      <section className="mb-4 grid gap-4 rounded-[20px] border border-border bg-surface p-5 shadow-[var(--shadow-soft)] lg:grid-cols-[260px_1fr]">
        <div>
          <p className="text-[12.5px] text-muted">{P.coverage}</p>
          <p className="mt-0.5 text-[30px] font-semibold leading-none tabular-nums">{coverage}%</p>
          <p className="mt-1.5 text-[12.5px] text-muted">{P.coverageSub.replace("{a}", String(priced)).replace("{b}", String(items.length))}</p>
        </div>
        <div className="min-w-0">
          <div className="flex h-3 overflow-hidden rounded-full bg-raised">
            {byType.map(({ k, n }) => n > 0 && <span key={k} className={TYPE_COLOR[k]} style={{ width: `${(n / Math.max(1, items.length)) * 100}%` }} title={`${t.pr.types[k]}: ${n}`} />)}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[12.5px]">
            {byType.map(({ k, n }) => (
              <li key={k}><button type="button" onClick={() => go(() => { setSearch(""); setFilter("all"); })} className="flex items-center gap-2 text-muted hover:text-fg">
                <span className={cn("h-2.5 w-2.5 rounded-full", TYPE_COLOR[k])} aria-hidden />{t.pr.types[k]}<b className="font-semibold tabular-nums text-fg">{n}</b>
              </button></li>
            ))}
            {(q.data?.unpriced ?? 0) > 0 && <li className="flex items-center gap-2 text-muted"><span className="h-2.5 w-2.5 rounded-full border border-dashed border-muted" aria-hidden />{t.pr.filters.unpriced}<b className="font-semibold tabular-nums text-fg">{q.data?.unpriced}</b></li>}
          </ul>
          <p className="mt-3 flex items-start gap-2 text-[12px] leading-relaxed text-muted"><Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />{t.pr.note}</p>
        </div>
      </section>

      {/* toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <SearchBox value={search} onChange={(v) => go(() => setSearch(v))} placeholder={t.pr.search} className="max-w-[340px]" />
        <div className="w-full sm:w-[230px]">
          <PrettySelect value={cat} onValueChange={(v) => go(() => setCat(v))} aria-label={t.admin.categories}
            options={[{ value: "all", label: P.allCats }, ...cats.map((c) => ({ value: c.slug, label: c.name }))]} />
        </div>
        <Chips label={t.pr.title} value={filter} onChange={(k) => go(() => setFilter(k))}
          items={[{ key: "all", label: t.pr.filters.all, count: items.length }, { key: "unpriced", label: t.pr.filters.unpriced, count: items.filter((r) => r.unpriced).length, tone: "accent" }, { key: "differs", label: t.pr.filters.differs, count: items.filter(differs).length }]} />
      </div>

      {q.isLoading ? <LoadingRows rows={8} /> : q.error ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} /> : groups.length === 0 ? (
        <Empty icon={<Coins />} title={t.pr.none} />
      ) : (
        <>
          <div className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
            <div className="hidden grid-cols-[28px_minmax(0,1fr)_150px_minmax(160px,220px)_150px_70px_36px] items-center gap-3 border-b border-border bg-raised/30 px-4 py-2.5 text-[11.5px] font-medium uppercase tracking-[0.08em] text-muted lg:grid">
              <input type="checkbox" aria-label={P.selectPage} className="h-4 w-4 accent-[var(--accent)]" checked={pageRows.length > 0 && pageRows.every((r) => sel.includes(r.id))}
                onChange={(e) => setSel((s) => e.target.checked ? [...new Set([...s, ...pageRows.map((r) => r.id)])] : s.filter((x) => !pageRows.some((r) => r.id === x)))} />
              <span>{t.ax.cols.service}</span><span>{t.ax.cols.type}</span><span>{t.ax.cols.price}</span><span>{t.pr.suggested}</span><span className="text-right">{P.deposit}</span><span />
            </div>
            {groups.map(({ c, i, rows }) => (
              <div key={c.slug}>
                <div className="flex items-center gap-2.5 border-b border-border bg-bg/60 px-4 py-2">
                  <CategoryIcon name={c.icon} index={i} size="xs" />
                  <span className="text-[13px] font-semibold">{c.name}</span>
                  <span className="text-[12px] text-muted">{items.filter((r) => r.category.slug === c.slug).length}</span>
                </div>
                <ul className="divide-y divide-border">
                  {rows.map((r) => {
                    const diff = r.suggested && r.pricing && r.pricing.base_price_minor && r.suggested.base_price_minor && r.pricing.pricing_type === r.suggested.pricing_type
                      ? Math.round(((r.pricing.base_price_minor - r.suggested.base_price_minor) / r.suggested.base_price_minor) * 100) : null;
                    return (
                      <li key={r.id} className={cn("grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 transition-colors hover:bg-tint-0/25 lg:grid-cols-[28px_minmax(0,1fr)_150px_minmax(160px,220px)_150px_70px_36px]", sel.includes(r.id) && "bg-tint-0/40")}>
                        <input type="checkbox" aria-label={r.name} className="h-4 w-4 accent-[var(--accent)]" checked={sel.includes(r.id)} onChange={() => toggle(r.id)} />
                        <span className="min-w-0">
                          <span className="block truncate text-[13.5px] font-medium">{r.name}</span>
                          <span className="flex items-center gap-1.5 text-[11.5px] text-muted">{r.slug}{!r.is_active && <Pill>{t.pr.off}</Pill>}{r.unpriced && <Pill tone="warn">{t.pr.filters.unpriced}</Pill>}</span>
                        </span>
                        <span className="hidden lg:block"><TypeBadge type={r.pricing?.pricing_type ?? "CUSTOM_QUOTE"} /></span>
                        <span className="text-[13.5px] font-semibold">
                          {canManage ? <QuickPrice id={r.id} pricing={r.pricing as Pricing | null} onSaved={() => q.refetch()} onOpenFull={() => setEditing(r)} className="-ml-2" /> : r.pricing ? <PriceText p={r.pricing} /> : "—"}
                        </span>
                        <span className="hidden text-[12.5px] text-muted lg:block">
                          {r.suggested ? <><PriceText p={{ ...r.suggested, currency: "UZS" }} />{diff !== null && diff !== 0 && <Pill tone={diff > 0 ? "ok" : "warn"} className="ml-1.5">{diff > 0 ? "+" : ""}{diff}%</Pill>}</> : "—"}
                        </span>
                        <span className="hidden text-right text-[13px] tabular-nums text-muted lg:block">{r.pricing && r.pricing.pricing_type !== "CUSTOM_QUOTE" ? (r.pricing.deposit_type === "PERCENT" ? `${r.pricing.deposit_value}%` : "—") : "—"}</span>
                        {canManage && <button type="button" onClick={() => setEditing(r)} aria-label={t.pr.edit} title={P.full} className="hidden h-8 w-8 place-items-center rounded-[10px] text-muted hover:bg-raised hover:text-accent lg:grid"><Settings2 className="h-4 w-4" aria-hidden /></button>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
          <Pager page={page} total={shown.length} size={SIZE} onPage={setPage} />
        </>
      )}

      {sel.length > 0 && canManage && (
        <div className="sticky bottom-4 z-30 mt-4 flex flex-wrap items-center gap-3 rounded-[18px] border border-border bg-ink px-4 py-3 text-ink-fg shadow-[var(--shadow-lift)]">
          <span className="text-[13.5px] font-medium">{t.ad.selected.replace("{n}", String(sel.length))}</span>
          <span className="flex items-center gap-2 text-[13px]"><Percent className="h-4 w-4" aria-hidden />{P.changeBy}
            <input value={pct} onChange={(e) => setPct(e.target.value.replace(/[^\d-]/g, "").slice(0, 4))} aria-label="%" className="h-8 w-16 rounded-[10px] border border-white/20 bg-white/10 px-2 text-center tabular-nums focus:outline-none" />%
          </span>
          <Button size="sm" loading={busy} onClick={bulkPct} className="bg-accent text-accent-fg hover:bg-accent/90">{P.apply}</Button>
          <span className="text-[11.5px] text-ink-fg/60">{P.pctHint}</span>
          <button type="button" onClick={() => setSel([])} className="ml-auto grid h-8 w-8 place-items-center rounded-full hover:bg-white/10" aria-label={t.common.cancel}><X className="h-4 w-4" /></button>
        </div>
      )}

      <PriceDialog row={editing} onClose={() => setEditing(null)} onSaved={() => q.refetch()} />
      <Dialog open={fill} onOpenChange={setFill} title={t.pr.fillAll}
        footer={<><Button variant="ghost" onClick={() => setFill(false)}>{t.common.cancel}</Button><Button loading={busy} onClick={fillAll}><Sparkles className="h-4 w-4" aria-hidden />{t.common.confirm}</Button></>}>
        <p className="text-[14px]">{t.pr.fillConfirm.replace("{n}", String(q.data?.suggestable ?? 0))}</p>
      </Dialog>
    </>
  );
}

function TypeBadge({ type }: { type: PType }) {
  const { t } = useI18n();
  return <span className="inline-flex items-center gap-1.5 text-[12.5px]"><span className={cn("h-2 w-2 rounded-full", TYPE_COLOR[type])} aria-hidden />{t.pr.types[type]}</span>;
}

"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { FileText, HelpCircle, Images, Plus, ShieldCheck, Star } from "lucide-react";
import { AdminHeader, Chips, Empty, Pill } from "@/components/admin/kit";
import { Confirm, Dialog, Switch } from "@/components/ui/misc";
import { TInput, emptyT } from "@/features/admin/translatable";
import { TrustTab } from "@/features/admin/trust-tab";
import { WorksTab } from "@/features/admin/works-tab";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { date } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { Translatable } from "@/types/api";

type Page = { slug: string; title: Translatable; body: Translatable; is_published: boolean; updated_at: string };
type Faq = { id: number; question: Translatable; answer: Translatable; sort_order: number; is_published: boolean };
const SLUGS = ["terms", "privacy", "refund-policy", "service-policy", "about", "ai-notice"];

export default function Content() {
  const { t, locale } = useI18n();
  const { data: me } = useMe();
  const canSettings = !!me?.permissions.includes("settings.manage");
  const pages = useQuery({ queryKey: ["pages"], queryFn: () => api<{ items: Page[] }>("/admin/pages"), enabled: canSettings });
  const faq = useQuery({ queryKey: ["faq-admin"], queryFn: () => api<{ items: Faq[] }>("/admin/faq"), enabled: canSettings });
  const reviews = useQuery({ queryKey: ["reviews"], queryFn: () => api<{ items: { order_id: number; order_number: string; rating: number; text: string; public: boolean; customer_email: string; reviewed_at: string }[] }>("/admin/reviews") });
  const [page, setPage] = useState<Page | null>(null);
  const [f, setF] = useState<Faq | null>(null);
  const run = async (fn: () => Promise<unknown>, after?: () => void) => { try { await fn(); toast.success(t.common.saved); after?.(); } catch (e) { toast.error(errorMessage(e, t)); } };
  const tabs = [...(canSettings ? [{ value: "pages", label: t.admin.pages, icon: <FileText />, count: undefined }, { value: "faq", label: t.admin.faqItems, icon: <HelpCircle />, count: undefined }, { value: "works", label: t.ad.wk.tab, icon: <Images />, count: undefined }, { value: "trust", label: t.ad.tr.tab, icon: <ShieldCheck />, count: undefined }] : []), { value: "reviews", label: t.admin.reviews, icon: <Star />, count: undefined }];
  const [tab, setTab] = useState(canSettings ? "pages" : "reviews");
  useEffect(() => { const v = new URLSearchParams(window.location.search).get("tab"); if (v) setTab(v); }, []);
  return (
    <>
      <AdminHeader icon={<FileText />} title={t.admin.content} sub={t.ad.ct2.sub2} />
      <div className="mb-4">
        <Chips label={t.admin.content} value={tab} onChange={setTab} items={tabs.map((x) => ({ key: x.value, label: x.label, icon: x.icon, count: x.count, tone: x.count ? "accent" as const : undefined }))} />
      </div>
      {tab === "pages" && (
        <>
          <p className="mb-3 max-w-[75ch] text-[13px] text-muted">{t.ad.ct.pagesHint}</p>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {SLUGS.map((slug) => {
              const p = pages.data?.items.find((x) => x.slug === slug);
              return (
                <li key={slug}>
                  <button type="button" onClick={() => setPage(p ?? { slug, title: emptyT(), body: emptyT(), is_published: false, updated_at: "" })}
                    className="flex w-full items-center gap-3 rounded-[18px] border border-border bg-surface p-4 text-left shadow-[var(--shadow-soft)] transition-all hover:-translate-y-0.5 hover:border-accent/50">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-tint-0 text-accent"><FileText className="h-[18px] w-[18px]" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium">{(p && (p.title[locale] || p.title.uz)) || slug}</span>
                      <span className="block text-[12px] text-muted">/{slug}{p?.updated_at ? ` · ${date(p.updated_at, locale)}` : ""}</span>
                    </span>
                    <Pill tone={p?.is_published ? "ok" : "muted"}>{p?.is_published ? t.ad.ct.published : t.ad.ct.draft}</Pill>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {tab === "works" && canSettings && <WorksTab />}
      {tab === "trust" && canSettings && <TrustTab />}
      {tab === "faq" && (
        <>
          <div className="mb-3 flex justify-end"><Button size="sm" onClick={() => setF({ id: 0, question: emptyT(), answer: emptyT(), sort_order: (faq.data?.items.length ?? 0), is_published: true })}><Plus className="h-4 w-4" aria-hidden />{t.admin.addFaq}</Button></div>
          {!faq.data?.items.length ? <Empty icon={<HelpCircle />} title={t.common.empty} /> : (
            <ul className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
              {faq.data.items.map((x, i) => (
                <li key={x.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-raised text-[12px] tabular-nums text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{x.question[locale] || x.question.uz || x.question.en}</span>
                    <span className="block truncate text-[12px] text-muted">{x.answer[locale] || x.answer.uz || x.answer.en}</span>
                  </span>
                  {!x.is_published && <Pill>{t.ad.ct.draft}</Pill>}
                  <Button size="sm" variant="ghost" onClick={() => setF(x)}>{t.common.edit}</Button>
                  <Confirm danger title={t.common.delete} confirmLabel={t.common.delete} onConfirm={() => run(() => api(`/admin/faq/${x.id}`, { method: "DELETE" }), () => faq.refetch())} trigger={<Button size="sm" variant="ghost">{t.common.delete}</Button>} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {tab === "reviews" && (!reviews.data?.items.length ? <Empty icon={<Star />} title={t.ad.ct.noReviews} /> : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {reviews.data.items.map((r) => (
            <li key={r.order_id} className="rounded-[18px] border border-border bg-surface p-4 shadow-[var(--shadow-soft)]">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[15px] tracking-wider text-accent" aria-label={`${r.rating}/5`}>{"★".repeat(r.rating)}<span className="text-border">{"★".repeat(5 - r.rating)}</span></p>
                <Button size="sm" variant={r.public ? "secondary" : "outline"} onClick={() => run(() => api(`/admin/orders/${r.order_id}/review-visibility`, { body: { public: !r.public } }), () => reviews.refetch())}>{r.public ? t.admin.hide : t.admin.makePublic}</Button>
              </div>
              <p className="mt-2 text-[13.5px] leading-relaxed">{r.text || "—"}</p>
              <p className="mt-2 text-[12px] text-muted"><Link href={`/admin/orders/${r.order_id}`} className="hover:underline">#{r.order_number}</Link> · {r.customer_email} · {date(r.reviewed_at, locale)}</p>
            </li>
          ))}
        </ul>
      ))}
      {page && (
        <Dialog wide open onOpenChange={(o) => !o && setPage(null)} title={page.slug}
          footer={<Button onClick={() => run(() => api(`/admin/pages/${page.slug}`, { method: "PUT", body: { title: page.title, body: page.body, is_published: page.is_published } }), () => { setPage(null); void pages.refetch(); })}>{t.common.save}</Button>}>
          <div className="space-y-4">
            <TInput label={t.admin.name} value={page.title} onChange={(v) => setPage({ ...page, title: v })} />
            <TInput label="Markdown" value={page.body} onChange={(v) => setPage({ ...page, body: v })} multiline />
            <Switch label={t.admin.publish} checked={page.is_published} onCheckedChange={(v) => setPage({ ...page, is_published: v })} />
          </div>
        </Dialog>
      )}
      {f && (
        <Dialog wide open onOpenChange={(o) => !o && setF(null)} title={t.admin.faqItems}
          footer={<Button onClick={() => run(() => api(f.id ? `/admin/faq/${f.id}` : "/admin/faq", { method: f.id ? "PUT" : "POST", body: { question: f.question, answer: f.answer, sort_order: f.sort_order, is_published: f.is_published } }), () => { setF(null); void faq.refetch(); })}>{t.common.save}</Button>}>
          <div className="space-y-4">
            <TInput label={t.admin.question} value={f.question} onChange={(v) => setF({ ...f, question: v })} />
            <TInput label={t.admin.answer} value={f.answer} onChange={(v) => setF({ ...f, answer: v })} multiline />
            <Input type="number" aria-label="#" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: Number(e.target.value) })} />
            <Switch label={t.admin.publish} checked={f.is_published} onCheckedChange={(v) => setF({ ...f, is_published: v })} />
          </div>
        </Dialog>
      )}
    </>
  );
}

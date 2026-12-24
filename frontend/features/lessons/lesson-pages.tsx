"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Copy, LifeBuoy, PlayCircle } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Pill } from "@/components/admin/kit";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingRows, Notice, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { date } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { LessonPurchase } from "@/types/api";

const TONE = { PENDING: "warn", PAID: "ok", CANCELLED: "muted" } as const;

/** Only a YouTube id (11 safe characters) ever reaches the iframe address. */
export function videoSrc(id: string): string | null {
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1` : null;
}

export function LessonList() {
  const { t, locale } = useI18n();
  const L = t.lesson;
  const q = useQuery({ queryKey: ["my-lessons"], queryFn: () => api<{ items: LessonPurchase[] }>("/lessons") });
  return (
    <>
      <PageHeader icon={<PlayCircle />} title={L.nav} sub={L.listSub} />
      {q.isLoading ? <LoadingRows /> : q.error ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} /> : !q.data?.items.length ? (
        <EmptyState icon={<PlayCircle />} title={L.empty} body={L.emptyBody} action={<Button asChild variant="outline"><Link href="/services">{t.services.title}</Link></Button>} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {q.data.items.map((p) => (
            <li key={p.id}>
              <Link href={`/dashboard/lessons/${p.id}`} className="card card-hover flex items-center gap-4 p-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-tint-0 text-accent"><PlayCircle className="h-5 w-5" aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p.service.name}</span>
                  <span className="mt-0.5 block text-[12.5px] text-muted">{date(p.created_at, locale)} · <Money minor={p.price_minor} currency={p.currency} /></span>
                </span>
                <Pill tone={TONE[p.status]}>{L.st[p.status]}</Pill>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function LessonDetail({ id }: { id: string }) {
  const { t } = useI18n();
  const L = t.lesson;
  const q = useQuery({
    queryKey: ["lesson", id], queryFn: () => api<LessonPurchase>(`/lessons/${encodeURIComponent(id)}`),
    refetchInterval: (query) => (query.state.data?.status === "PENDING" ? 20_000 : false),  // opens by itself once staff confirm the payment
  });
  const cancel = useMutation({
    mutationFn: () => api<LessonPurchase>(`/lessons/${encodeURIComponent(id)}/cancel`, { body: {} }),
    onSuccess: () => { toast.success(L.cancelled); void q.refetch(); },
    onError: (e) => toast.error(errorMessage(e, t)),
  });
  if (q.isLoading) return <LoadingRows />;
  if (q.error || !q.data) return <ErrorState message={errorMessage(q.error, t)} />;
  const p = q.data;
  const src = p.video_id ? videoSrc(p.video_id) : null;
  const copy = () => { void navigator.clipboard?.writeText(p.reference).then(() => toast.success(t.common.copied ?? "OK")); };
  return (
    <>
      <Link href="/dashboard/lessons" className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-fg"><ArrowLeft className="h-4 w-4" aria-hidden />{L.back}</Link>
      <PageHeader icon={<PlayCircle />} title={p.service.name} actions={<Pill tone={TONE[p.status]}>{L.st[p.status]}</Pill>} />

      {p.status === "PAID" && src && (
        <div className="space-y-5">
          <div className="overflow-hidden rounded-[20px] border border-border bg-black shadow-[var(--shadow-lift)]">
            <iframe src={src} title={p.service.name} className="aspect-video w-full" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          </div>
          <section className="flex flex-wrap items-center gap-4 rounded-[18px] border border-border bg-raised/40 p-5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-tint-1 text-ok"><LifeBuoy className="h-5 w-5" aria-hidden /></span>
            <div className="min-w-0 flex-1"><p className="font-semibold">{L.help}</p><p className="text-[13.5px] text-muted">{L.helpBody}</p></div>
            <Button asChild><Link href={`/services/${p.service.slug}`}>{L.order}</Link></Button>
          </section>
        </div>
      )}

      {p.status === "PENDING" && (
        <div className="max-w-[640px] space-y-4">
          <section className="card p-5">
            <h2 className="text-[17px] font-semibold">{L.waitTitle}</h2>
            <p className="mt-1 text-[14px] leading-relaxed text-muted">{L.waitBody}</p>
            <dl className="mt-4 grid grid-cols-2 gap-4">
              <div className="rounded-[14px] border border-border bg-bg p-3">
                <dt className="text-[12px] text-muted">{L.code}</dt>
                <dd className="mt-1 flex items-center gap-2 font-mono text-[18px] font-semibold tracking-wider">{p.reference}
                  <button type="button" onClick={copy} className="rounded-md p-1 text-muted hover:bg-raised hover:text-fg" aria-label={L.code}><Copy className="h-4 w-4" aria-hidden /></button>
                </dd>
              </div>
              <div className="rounded-[14px] border border-border bg-bg p-3">
                <dt className="text-[12px] text-muted">{L.amount}</dt>
                <dd className="mt-1 text-[18px] font-semibold"><Money minor={p.price_minor} currency={p.currency} /></dd>
              </div>
            </dl>
            <div className="mt-4">{p.instructions ? <Notice><p className="font-medium">{t.dash.manualInstructions}</p><p className="mt-1 whitespace-pre-line">{p.instructions}</p></Notice> : <Notice tone="warn">{L.noInstr}</Notice>}</div>
          </section>
          <Button variant="ghost" size="sm" loading={cancel.isPending} onClick={() => cancel.mutate()}>{L.cancel}</Button>
        </div>
      )}

      {p.status === "CANCELLED" && <Notice>{L.cancelled}</Notice>}
    </>
  );
}

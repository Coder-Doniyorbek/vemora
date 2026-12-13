"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, Inbox, Mail, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AdminHeader, Chips, Empty, Pill, SearchBox } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingRows } from "@/components/ui/misc";
import { useAgo } from "@/features/admin/order-table";
import { api, errorMessage } from "@/lib/api";
import { cn, date } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";

type Msg = { id: number; name: string; email: string; subject: string; message: string; handled_at: string | null; created_at: string };
type Filter = "new" | "handled" | "all";

export default function InboxPage() {
  const { t, locale } = useI18n();
  const I = t.ad.ib;
  const ago = useAgo();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["inbox"], queryFn: () => api<{ items: Msg[] }>("/admin/contact-requests"), refetchInterval: 30_000 });
  const [filter, setFilter] = useState<Filter>("new");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const items = q.data?.items ?? [];
  const fresh = items.filter((m) => !m.handled_at).length;
  const needle = search.trim().toLocaleLowerCase();
  const shown = useMemo(() => items.filter((m) => (filter === "all" || (filter === "new" ? !m.handled_at : !!m.handled_at))
    && (!needle || `${m.name} ${m.email} ${m.subject} ${m.message}`.toLocaleLowerCase().includes(needle))), [items, filter, needle]);
  const open = shown.find((m) => m.id === openId) ?? shown[0] ?? null;
  // Land on "All" when there is nothing new, so old messages are still visible.
  useEffect(() => { if (q.data && fresh === 0 && filter === "new" && items.length) setFilter("all"); }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps

  async function setHandled(m: Msg, handled: boolean) {
    setBusy(true);
    try {
      await api(`/admin/contact-requests/${m.id}/${handled ? "handled" : "reopen"}`, { method: "POST" });
      toast.success(handled ? I.markedDone : I.reopened);
      await q.refetch();
      void qc.invalidateQueries({ queryKey: ["admin-badges"] });
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }
  const replyHref = (m: Msg) => `mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject}`)}&body=${encodeURIComponent(`\n\n— ${m.name} ${date(m.created_at, locale, true)}:\n> ${m.message.split("\n").join("\n> ")}`)}`;

  return (
    <>
      <AdminHeader icon={<Inbox />} title={I.title} sub={I.sub.replace("{n}", String(fresh))} />
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <Chips label={I.title} value={filter} onChange={(k) => { setFilter(k); setOpenId(null); }}
          items={[{ key: "new", label: I.fresh, count: fresh, tone: "accent" }, { key: "handled", label: I.done, count: items.length - fresh }, { key: "all", label: t.common.all, count: items.length }]} />
        <SearchBox value={search} onChange={setSearch} placeholder={I.search} className="max-w-[360px]" />
      </div>

      {q.isLoading ? <LoadingRows /> : q.error ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} /> : !shown.length ? (
        <Empty icon={<Mail />} title={items.length ? (filter === "new" ? I.allDone : t.ad.noMatch) : I.empty} sub={items.length ? undefined : I.emptySub} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_1fr] lg:items-start">
          <ul className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)] lg:max-h-[calc(100dvh-230px)] lg:overflow-y-auto">
            {shown.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => setOpenId(m.id)} aria-current={open?.id === m.id ? "true" : undefined}
                  className={cn("flex w-full items-start gap-3 px-4 py-3 text-left transition-colors", open?.id === m.id ? "bg-tint-0/60" : "hover:bg-tint-0/25")}>
                  <span className={cn("mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full text-[13px] font-semibold uppercase", m.handled_at ? "bg-raised text-muted" : "bg-accent text-accent-fg")}>{m.name[0] ?? "?"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn("truncate text-[13.5px]", !m.handled_at && "font-semibold")}>{m.name}</span>
                      <span className="shrink-0 text-[11.5px] text-muted">{ago(m.created_at)}</span>
                    </span>
                    <span className="block truncate text-[12.5px] font-medium">{m.subject}</span>
                    <span className="block truncate text-[12px] text-muted">{m.message}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {open && (
            <article className="rounded-[20px] border border-border bg-surface p-5 shadow-[var(--shadow-soft)]">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div className="min-w-0">
                  <h2 className="text-[18px] font-semibold">{open.subject}</h2>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
                    <b className="font-medium text-fg">{open.name}</b>·
                    <button type="button" className="inline-flex items-center gap-1 hover:text-accent" onClick={() => { void navigator.clipboard?.writeText(open.email); toast.success(I.copied); }}>{open.email}<Copy className="h-3 w-3" aria-hidden /></button>·
                    <span>{date(open.created_at, locale, true)}</span>
                  </p>
                </div>
                <Pill tone={open.handled_at ? "ok" : "accent"}>{open.handled_at ? I.done : I.fresh}</Pill>
              </div>
              <p className="whitespace-pre-line py-5 text-[14.5px] leading-relaxed">{open.message}</p>
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <Button asChild><a href={replyHref(open)}><Mail className="h-4 w-4" aria-hidden />{I.reply}</a></Button>
                {open.handled_at
                  ? <Button variant="outline" loading={busy} onClick={() => setHandled(open, false)}><RotateCcw className="h-4 w-4" aria-hidden />{I.reopen}</Button>
                  : <Button variant="outline" loading={busy} onClick={() => setHandled(open, true)}><CheckCircle2 className="h-4 w-4" aria-hidden />{I.markDone}</Button>}
              </div>
              <p className="mt-3 text-[12px] text-muted">{I.replyHint}</p>
            </article>
          )}
        </div>
      )}
    </>
  );
}

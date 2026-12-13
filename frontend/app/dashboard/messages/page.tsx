"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ChevronRight, MessageSquare } from "lucide-react";
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { date } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";

type Conv = { order_id: number; order_number: string; title: string; unread: number; last_message: string | null; last_message_at: string | null };

export default function MessagesPage() {
  const { t, locale } = useI18n();
  const q = useQuery({ queryKey: ["conversations"], queryFn: () => api<{ items: Conv[] }>("/account/conversations"), refetchInterval: 30_000 });
  return (
    <>
      <PageHeader icon={<MessageSquare />} title={t.dash.messages} sub={t.ui.messagesSub} />
      {q.isLoading ? <LoadingRows /> : q.error ? <ErrorState message={errorMessage(q.error, t)} /> : !q.data?.items.length ? <EmptyState icon={<MessageSquare />} title={t.ui.noMessages} body={t.ui.noMessagesBody} /> : (
        <ul className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
          {q.data.items.map((c) => (
            <li key={c.order_id}>
              <Link href={`/dashboard/orders/${c.order_id}?tab=messages`} className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-raised/40">
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${c.unread > 0 ? "bg-accent text-accent-fg" : "bg-tint-0 text-accent"}`}><MessageSquare className="h-[18px] w-[18px]" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate font-medium">{c.title}</p>
                    {c.last_message_at && <p className="shrink-0 text-[12px] tabular-nums text-muted">{date(c.last_message_at, locale, true)}</p>}
                  </div>
                  <p className={`truncate text-[13.5px] ${c.unread > 0 ? "text-fg" : "text-muted"}`}><span className="tabular-nums text-muted">#{c.order_number} · </span>{c.last_message ?? t.dash.noMessages}</p>
                </div>
                {c.unread > 0 ? <span className="rounded-full bg-accent px-2 py-0.5 text-[11.5px] font-semibold tabular-nums text-accent-fg">{c.unread}</span> : <ChevronRight className="h-4 w-4 shrink-0 text-muted group-hover:text-fg" aria-hidden />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

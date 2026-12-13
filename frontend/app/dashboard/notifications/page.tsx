"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { cn, date } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { Notification } from "@/types/api";

export default function NotificationsPage() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => api<{ items: Notification[]; unread: number }>("/account/notifications") });
  async function readAll() { await api("/account/notifications/read-all", { method: "POST" }); void qc.invalidateQueries({ queryKey: ["notifications"] }); void qc.invalidateQueries({ queryKey: ["notif-count"] }); }
  return (
    <>
      <PageHeader icon={<Bell />} title={t.dash.notifications} sub={t.ui.notificationsSub} actions={q.data?.unread ? <Button variant="outline" size="sm" onClick={readAll}><CheckCheck className="h-4 w-4" aria-hidden />{t.dash.markAllRead}</Button> : undefined} />
      {q.isLoading ? <LoadingRows /> : q.error ? <ErrorState message={errorMessage(q.error, t)} /> : !q.data?.items.length ? <EmptyState icon={<Bell />} title={t.dash.noNotifications} body={t.ui.noNotificationsBody} /> : (
        <ul className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
          {q.data.items.map((n) => (
            <li key={n.id} className={cn("px-5 py-4", !n.read_at && "bg-soft-2")}>
              <div className="flex items-start gap-3.5">
                <span className={cn("relative grid h-9 w-9 shrink-0 place-items-center rounded-full", n.read_at ? "bg-raised text-muted" : "bg-tint-0 text-accent")}>
                  <Bell className="h-4 w-4" aria-hidden />
                  {!n.read_at && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-accent" aria-hidden />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    {n.link ? <Link href={n.link} className="font-medium hover:text-accent">{n.title}</Link> : <p className="font-medium">{n.title}</p>}
                    <p className="text-[12px] tabular-nums text-muted">{date(n.created_at, locale, true)}</p>
                  </div>
                  <p className="mt-0.5 text-[13.5px] text-muted">{n.body}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

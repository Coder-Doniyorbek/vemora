"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, PlayCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AdminHeader, Chips, Empty, Pill } from "@/components/admin/kit";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { Confirm, ErrorState, LoadingRows } from "@/components/ui/misc";
import { contactLine } from "@/features/admin/contact";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { date, money } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { LessonPurchase } from "@/types/api";

type Status = "PENDING" | "PAID" | "CANCELLED";
const TONE = { PENDING: "warn", PAID: "ok", CANCELLED: "muted" } as const;

export default function AdminLessons() {
  const { t, locale } = useI18n();
  const E = t.ad.lesson;
  const qc = useQueryClient();
  const { data: me } = useMe();
  const canManage = !!me?.permissions.includes("finance.manage");
  const [status, setStatus] = useState<Status>("PENDING");
  const q = useQuery({ queryKey: ["admin-lessons", status], queryFn: () => api<{ items: LessonPurchase[]; counts: Record<Status, number> }>(`/admin/lessons?status=${status}`), refetchInterval: 30_000 });

  async function act(p: LessonPurchase, what: "confirm" | "cancel") {
    try {
      await api(`/admin/lessons/${p.id}/${what}`, { method: "POST" });
      toast.success(what === "confirm" ? E.confirmed : E.cancelled);
      void qc.invalidateQueries({ queryKey: ["admin-lessons"] });
      void qc.invalidateQueries({ queryKey: ["admin-badges"] });
    } catch (e) { toast.error(errorMessage(e, t)); }
  }

  const counts = q.data?.counts;
  return (
    <>
      <AdminHeader icon={<PlayCircle />} title={E.nav} sub={E.sub} />
      <div className="mb-4">
        <Chips label={E.nav} value={status} onChange={setStatus}
          items={(["PENDING", "PAID", "CANCELLED"] as Status[]).map((k) => ({ key: k, label: E.tabs[k], count: counts?.[k], tone: k === "PENDING" && counts?.PENDING ? "accent" as const : undefined }))} />
      </div>
      {q.isLoading ? <LoadingRows /> : q.error ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} /> : !q.data?.items.length ? (
        <Empty icon={<PlayCircle />} title={E.empty} sub={E.emptyBody} action={<Button asChild size="sm" variant="outline"><Link href="/admin/services">{t.admin.services}</Link></Button>} />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
          {q.data.items.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
              <span className="min-w-0 flex-1 basis-[220px]">
                <span className="block truncate font-medium">{p.service.name}</span>
                <span className="block truncate text-[12.5px] text-muted">
                  {p.customer && <Link href={`/admin/customers/${p.customer.id}`} className="hover:text-accent">{p.customer.full_name || contactLine(p.customer)}</Link>} · {date(p.created_at, locale, true)}
                </span>
              </span>
              <span className="font-mono text-[14px] font-semibold tracking-wider" title={E.code}>{p.reference}</span>
              <Money minor={p.price_minor} currency={p.currency} className="w-[110px] text-right font-semibold" />
              {p.status === "PENDING" && canManage ? (
                <span className="flex gap-1.5">
                  <Confirm title={E.confirmQ.replace("{amount}", money(p.price_minor, p.currency, locale)).replace("{code}", p.reference)} confirmLabel={E.confirm} onConfirm={() => act(p, "confirm")}
                    trigger={<Button size="sm"><Check className="h-4 w-4" aria-hidden />{E.confirm}</Button>} />
                  <Button size="sm" variant="ghost" onClick={() => act(p, "cancel")}>{E.cancel}</Button>
                </span>
              ) : <Pill tone={TONE[p.status]}>{E.tabs[p.status]}</Pill>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

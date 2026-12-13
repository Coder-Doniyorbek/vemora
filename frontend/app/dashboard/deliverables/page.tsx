"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { FolderDown, Package } from "lucide-react";
import { FileChip } from "@/components/domain";
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";
import type { Deliverable } from "@/types/api";

type Row = Deliverable & { order_id: number; order_number: string; order_title: string };

export default function DeliverablesPage() {
  const { t } = useI18n();
  const q = useQuery({ queryKey: ["my-deliverables"], queryFn: () => api<{ items: Row[] }>("/account/deliverables") });
  const groups = new Map<number, Row[]>();
  q.data?.items.forEach((d) => groups.set(d.order_id, [...(groups.get(d.order_id) ?? []), d]));
  return (
    <>
      <PageHeader icon={<FolderDown />} title={t.dash.deliverables} sub={t.ui.deliverablesSub} />
      {q.isLoading ? <LoadingRows /> : q.error ? <ErrorState message={errorMessage(q.error, t)} /> : groups.size === 0 ? <EmptyState icon={<FolderDown />} title={t.dash.noDeliverables} body={t.ui.noDeliverablesBody} /> : (
        <div className="space-y-4">
          {[...groups.values()].map((rows) => (
            <section key={rows[0]!.order_id} className="rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
              <Link href={`/dashboard/orders/${rows[0]!.order_id}`} className="group flex items-center gap-3 border-b border-border px-5 py-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-tint-0 text-accent"><Package className="h-[18px] w-[18px]" aria-hidden /></span>
                <span className="min-w-0">
                  <span className="block truncate text-[14.5px] font-semibold group-hover:text-accent">{rows[0]!.order_title}</span>
                  <span className="block text-[12.5px] tabular-nums text-muted">#{rows[0]!.order_number}</span>
                </span>
              </Link>
              <div className="grid gap-2 p-4 sm:grid-cols-2">{rows.map((d) => d.attachment && <FileChip key={d.id} file={{ ...d.attachment, name: d.title || d.attachment.name }} />)}</div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { CreditCard } from "lucide-react";
import Link from "next/link";
import { Pill } from "@/components/admin/kit";
import { Money } from "@/components/domain";
import { EmptyState, ErrorState, LoadingRows, PageHeader, Table } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { date } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import type { Payment } from "@/types/api";

const PROVIDERS: Record<string, string> = { CLICK: "Click", PAYME: "Payme", STRIPE: "Stripe", MANUAL: "Manual" };
const TONE: Record<string, "ok" | "warn" | "danger" | "muted" | "info"> = { SUCCEEDED: "ok", PROCESSING: "info", PENDING: "warn", FAILED: "danger", REFUNDED: "muted", CANCELLED: "muted" };

export default function PaymentsPage() {
  const { t, locale } = useI18n();
  const F = t.ad.fi;
  const q = useQuery({ queryKey: ["my-payments"], queryFn: () => api<{ items: Payment[] }>("/account/payments") });
  return (
    <>
      <PageHeader icon={<CreditCard />} title={t.dash.payments} sub={t.ui.paymentsSub} />
      {q.isLoading ? <LoadingRows /> : q.error ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} /> : !q.data?.items.length ? (
        <EmptyState icon={<CreditCard />} title={F.noPayments} body={t.ui.noPaymentsBody} />
      ) : (
        <Table head={[t.common.date, t.dash.order, t.admin.payment, t.common.amount, t.common.status]}>
          {q.data.items.map((p) => (
            <tr key={p.id} className="transition-colors hover:bg-raised/30">
              <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted">{date(p.created_at, locale, true)}</td>
              <td className="px-4 py-3"><Link className="font-medium tabular-nums hover:text-accent" href={`/dashboard/orders/${p.order_id}`}>#{p.order_number}</Link></td>
              <td className="px-4 py-3">{PROVIDERS[p.provider] ?? p.provider} <span className="text-muted">· {(F.kinds as Record<string, string>)[p.kind] ?? p.kind}</span></td>
              <td className="whitespace-nowrap px-4 py-3 font-medium"><Money minor={p.amount_minor} currency={p.currency} /></td>
              <td className="px-4 py-3"><Pill tone={TONE[p.status] ?? "muted"}>{(F.st as Record<string, string>)[p.status] ?? p.status}</Pill></td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Package, Plus } from "lucide-react";
import { Chips } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingRows, PageHeader, Pager } from "@/components/ui/misc";
import { OrderRows } from "@/features/order-list";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";
import type { OrderSummary, Paged } from "@/types/api";

export default function OrdersPage() {
  const { t, locale } = useI18n();
  const [filter, setFilter] = useState<"active" | "">("active");
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ["orders", filter, page, locale], queryFn: () => api<Paged<OrderSummary>>(`/orders?page=${page}&page_size=20&lang=${locale}${filter ? `&status=${filter}` : ""}`) });
  return (
    <>
      <PageHeader icon={<Package />} title={t.dash.orders} sub={t.ui.ordersSub} actions={<Button asChild><Link href="/services"><Plus className="h-4 w-4" aria-hidden />{t.dash.newOrder}</Link></Button>} />
      <div className="mb-5">
        <Chips label={t.dash.orders} value={filter || "all"} onChange={(k) => { setFilter(k === "all" ? "" : "active"); setPage(1); }}
          items={[{ key: "active", label: t.dash.filterActive }, { key: "all", label: t.dash.filterAll }]} />
      </div>
      {q.isLoading ? <LoadingRows /> : q.error ? <ErrorState message={errorMessage(q.error, t)} onRetry={() => q.refetch()} />
        : q.data?.items.length ? <><OrderRows items={q.data.items} /><Pager page={page} total={q.data.total} size={20} onPage={setPage} /></>
        : <EmptyState icon={<Package />} title={t.dash.noOrders} body={t.dx.emptyBody} action={<><Button asChild size="sm"><Link href="/services">{t.dash.browse}</Link></Button><Button asChild size="sm" variant="outline"><Link href="/custom-order">{t.dx.qCustom}</Link></Button></>} />}
    </>
  );
}

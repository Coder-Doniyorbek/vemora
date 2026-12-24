"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, ShieldCheck, ShoppingBag, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { contactLine } from "@/features/admin/contact";
import { useState } from "react";
import { AdminHeader, Chips, Empty, Kpi, Pill, SearchBox } from "@/components/admin/kit";
import { Money } from "@/components/domain";
import { ErrorState, LoadingRows, Pager } from "@/components/ui/misc";
import { useAgo } from "@/features/admin/order-table";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";

type Row = { id: number; email: string; telegram_only?: boolean; telegram_username?: string | null; full_name: string; is_active: boolean; email_verified: boolean; roles: string[]; created_at: string; last_login_at: string | null; order_count: number; paid_minor: number };
type Stats = { all: number; new_30d: number; with_orders: number; staff: number };
const SIZE = 15;
const TINTS = ["bg-tint-0", "bg-tint-1", "bg-tint-2", "bg-tint-3", "bg-tint-4", "bg-tint-5"];

export default function Customers() {
  const { t } = useI18n();
  const C = t.ad.cu;
  const ago = useAgo();
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [who, setWho] = useState<"all" | "staff">("all");
  const [page, setPage] = useState(1);
  const data = useQuery({ queryKey: ["customers", search, who, page], queryFn: () => api<{ items: Row[]; total: number; stats: Stats }>(`/admin/customers?page=${page}&page_size=${SIZE}&staff_only=${who === "staff"}${search ? `&q=${encodeURIComponent(search)}` : ""}`) });
  const s = data.data?.stats;
  return (
    <>
      <AdminHeader icon={<Users />} title={t.admin.customers} sub={C.sub} />
      <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi icon={<Users />} label={C.all} value={s?.all ?? "—"} />
        <Kpi icon={<UserPlus />} tint={3} label={C.new30} value={s?.new_30d ?? "—"} />
        <Kpi icon={<ShoppingBag />} tint={2} label={C.withOrders} value={s?.with_orders ?? "—"} hint={s && s.all ? C.conversion.replace("{n}", String(Math.round((s.with_orders / s.all) * 100))) : undefined} />
        <Kpi icon={<ShieldCheck />} tint={5} label={C.staff} value={s?.staff ?? "—"} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <SearchBox value={q} onChange={setQ} onSubmit={() => { setSearch(q); setPage(1); }} placeholder={C.search} className="max-w-[420px]" />
        <Chips label={t.admin.customers} value={who} onChange={(k) => { setWho(k); setPage(1); }} items={[{ key: "all", label: C.everyone }, { key: "staff", label: C.staff, icon: <ShieldCheck /> }]} />
      </div>
      {data.isLoading ? <LoadingRows rows={8} /> : data.error ? <ErrorState message={errorMessage(data.error, t)} onRetry={() => data.refetch()} /> : !data.data?.items.length ? (
        <Empty icon={<Users />} title={search ? t.ad.noMatch : C.empty} sub={search ? t.ad.noMatchSub : undefined} />
      ) : (
        <>
          <div className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-[var(--shadow-soft)]">
            <div className="hidden grid-cols-[minmax(0,1fr)_90px_150px_120px_120px_20px] gap-4 border-b border-border bg-raised/30 px-5 py-2.5 text-[11.5px] font-medium uppercase tracking-[0.08em] text-muted lg:grid [&>*]:truncate">
              <span>{t.admin.customer}</span><span className="text-right">{t.admin.orders}</span><span className="text-right">{t.common.paid}</span><span>{C.joined}</span><span>{t.admin.lastLogin}</span><span />
            </div>
            <ul className="divide-y divide-border">
              {data.data.items.map((c) => {
                const staffRoles = c.roles.filter((r) => r !== "CUSTOMER");
                const initials = (c.full_name || contactLine(c)).split(/[\s@.]+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
                return (
                  <li key={c.id}>
                    <Link href={`/admin/customers/${c.id}`} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3 transition-colors hover:bg-tint-0/30 lg:grid-cols-[minmax(0,1fr)_90px_150px_120px_120px_20px]">
                      <span className="flex min-w-0 items-center gap-3">
                        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full text-[12.5px] font-semibold text-fg/80", TINTS[c.id % TINTS.length])}>{initials}</span>
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-medium group-hover:text-accent">
                            <span className="truncate">{c.full_name || "—"}</span>
                            {staffRoles.map((r) => <Pill key={r} tone="info">{r}</Pill>)}
                            {!c.is_active ? <Pill tone="danger">{t.admin.disabledLabel}</Pill> : !c.email_verified && <Pill tone="warn">{t.admin.unverified}</Pill>}
                          </span>
                          <span className="block truncate text-[12px] text-muted">{contactLine(c)}</span>
                        </span>
                      </span>
                      <span className="text-right text-[13.5px] tabular-nums">{c.order_count || <span className="text-muted">0</span>}</span>
                      <span className="hidden text-right text-[13.5px] font-medium lg:block">{c.paid_minor ? <Money minor={c.paid_minor} currency="UZS" /> : <span className="font-normal text-muted">—</span>}</span>
                      <span className="hidden text-[12.5px] text-muted lg:block">{ago(c.created_at)}</span>
                      <span className="hidden text-[12.5px] text-muted lg:block">{c.last_login_at ? ago(c.last_login_at) : "—"}</span>
                      <ChevronRight className="hidden h-4 w-4 text-muted lg:block" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
          <Pager page={page} total={data.data.total} size={SIZE} onPage={setPage} />
        </>
      )}
    </>
  );
}

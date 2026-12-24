"use client";

import { BarChart3, Bot, Inbox, Coins, Cog, FileText, Gauge, Map as MapIcon, MapPin, Package, PlayCircle, ScrollText, Tag, Users, Wallet, Wrench } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AdminNotifier } from "@/features/admin/notifier";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import { useQuery } from "@tanstack/react-query";
import { useMe } from "@/hooks/queries";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { data: me } = useMe();
  const path = usePathname();
  const can = (p: string) => !!me?.permissions.includes(p);
  const badges = useQuery({ queryKey: ["admin-badges"], queryFn: () => api<{ orders: number; local: number; ai: number; inbox: number; unpriced: number; lessons?: number }>("/admin/badges"),
    enabled: !!me?.user.is_staff, refetchInterval: 60_000, staleTime: 20_000 });
  const b = badges.data;
  const G = t.ad.groups;
  const nav = [
    { href: "/admin", label: t.admin.overview, icon: <Gauge />, exact: true, show: true, group: G.work },
    { href: "/admin/orders", label: t.admin.orders, icon: <Package />, show: can("orders.view"), group: G.work, badge: b?.orders },
    { href: "/admin/local-orders", label: t.admin.localOrders, icon: <MapPin />, show: can("orders.view"), group: G.work, badge: b?.local },
    { href: "/admin/inbox", label: t.ad.ib.title, icon: <Inbox />, show: can("orders.view"), group: G.work, badge: b?.inbox },
    { href: "/admin/ai", label: t.admin.ai, icon: <Bot />, show: can("ai.view"), group: G.work, badge: b?.ai },
    { href: "/admin/services", label: t.admin.services, icon: <Wrench />, show: can("orders.view"), group: G.catalog },
    { href: "/admin/pricing", label: t.admin.prices, icon: <Coins />, show: can("orders.view"), group: G.catalog, badge: b?.unpriced },
    { href: "/admin/areas", label: t.admin.areas, icon: <MapIcon />, show: can("orders.view"), group: G.catalog },
    { href: "/admin/promo-codes", label: t.admin.promos, icon: <Tag />, show: can("services.manage"), group: G.catalog },
    { href: "/admin/customers", label: t.admin.customers, icon: <Users />, show: can("customers.view"), group: G.business },
    { href: "/admin/finance", label: t.admin.finance, icon: <Wallet />, show: can("finance.view"), group: G.business },
    { href: "/admin/lessons", label: t.ad.lesson.nav, icon: <PlayCircle />, show: can("finance.view"), group: G.business, badge: b?.lessons },
    { href: "/admin/analytics", label: t.admin.analytics, icon: <BarChart3 />, show: can("analytics.view"), group: G.business },
    { href: "/admin/content", label: t.admin.content, icon: <FileText />, show: can("settings.manage") || can("orders.view"), group: G.system },
    { href: "/admin/settings", label: t.admin.settings, icon: <Cog />, show: can("settings.manage"), group: G.system },
    { href: "/admin/audit", label: t.admin.audit, icon: <ScrollText />, show: can("audit.view"), group: G.system },
  ].filter((n) => n.show);
  return (
    <AppShell nav={nav} home="/admin" requireStaff>
      {me?.mfa_enrollment_required && path !== "/admin/account" ? (
        <div className="max-w-xl space-y-4">
          <Notice tone="warn">{t.admin.mfaSetup}</Notice>
          <Button asChild><Link href="/admin/account?tab=security&mfa=required">{t.admin.goSecurity}</Link></Button>
        </div>
      ) : children}
      {!me?.mfa_enrollment_required && <AdminNotifier />}
    </AppShell>
  );
}

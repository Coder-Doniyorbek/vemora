"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useMe } from "@/hooks/queries";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";
import { LoadingRows } from "@/components/ui/misc";
import { Logo } from "./logo";
import { LangSwitch, ThemeToggle } from "./switchers";

export type NavItem = { href: string; label: string; icon: ReactNode; exact?: boolean; badge?: number; group?: string };

/** Authenticated application shell shared by the customer dashboard and the admin panel. */
export function AppShell({ nav, children, requireStaff, home }: { nav: NavItem[]; children: ReactNode; requireStaff?: boolean; home: string }) {
  const { t } = useI18n();
  const { data: me, isLoading } = useMe();
  const router = useRouter();
  const path = usePathname();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  const storeKey = `vimora.sidebar.${home.replace("/", "")}`;
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(storeKey) ?? "{}") as { c?: boolean; g?: string[] };
      setCollapsed(!!v.c); setClosedGroups(v.g ?? []);
    } catch { /* storage unavailable */ }
  }, [storeKey]);
  const save = (c: boolean, g: string[]) => { try { localStorage.setItem(storeKey, JSON.stringify({ c, g })); } catch { /* ignore */ } };
  const toggleCollapsed = () => { setCollapsed(!collapsed); save(!collapsed, closedGroups); };
  const toggleGroup = (g: string) => { const next = closedGroups.includes(g) ? closedGroups.filter((x) => x !== g) : [...closedGroups, g]; setClosedGroups(next); save(collapsed, next); };
  useEffect(() => {
    if (isLoading) return;
    if (!me) router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (me.mfa_pending) router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (requireStaff && !me.user.is_staff) router.replace("/dashboard");
  }, [me, isLoading, requireStaff, router, path]);
  useEffect(() => setOpen(false), [path]);
  if (isLoading || !me || me.mfa_pending || (requireStaff && !me.user.is_staff)) return <div className="mx-auto max-w-3xl p-10"><LoadingRows /></div>;
  async function signOut() {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    qc.clear();
    router.push("/");
  }
  const initials = (me.user.full_name || me.user.email).split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const isActive = (n: NavItem) => (n.exact ? path === n.href : path === n.href || path.startsWith(`${n.href}/`));
  const renderNav = (mini: boolean) => (
    <nav aria-label="Sections" className="flex flex-col gap-0.5">
      {nav.map((n, i) => {
        const active = isActive(n);
        const heading = n.group && n.group !== nav[i - 1]?.group ? n.group : null;
        const groupClosed = !mini && !!n.group && closedGroups.includes(n.group) && !active;
        return (
          <div key={n.href}>
            {heading && (mini ? (i > 0 && <span className="mx-auto my-1.5 block h-px w-6 bg-border" aria-hidden />) : (
              <button type="button" onClick={() => toggleGroup(heading)} aria-expanded={!closedGroups.includes(heading)}
                className={cn("flex w-full items-center justify-between rounded-[10px] px-3 pb-1 pt-0.5 text-left text-[10px] font-semibold uppercase tracking-[0.14em] text-muted/80 hover:text-fg", i > 0 && "mt-2")}>
                {heading}<ChevronDown className={cn("h-3.5 w-3.5 transition-transform", closedGroups.includes(heading) && "-rotate-90")} aria-hidden />
              </button>
            ))}
            {!groupClosed && (
              <Link href={n.href} aria-current={active ? "page" : undefined} title={mini ? n.label : undefined}
                className={cn("group relative flex items-center rounded-[12px] text-[13.5px] transition-all", mini ? "justify-center p-1" : "gap-2.5 px-2 py-[3px]",
                  active ? "bg-surface font-medium text-fg shadow-[var(--shadow-soft)]" : "text-muted hover:bg-surface/70 hover:text-fg")}>
                {active && <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-accent" aria-hidden />}
                <span className={cn("relative grid h-7 w-7 shrink-0 place-items-center rounded-[9px] transition-colors [&>svg]:h-4 [&>svg]:w-4", active ? "bg-tint-0 text-accent" : "group-hover:text-accent")}>
                  {n.icon}
                  {mini && !!n.badge && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-bg bg-accent" aria-hidden />}
                </span>
                {!mini && <span className="flex-1 truncate">{n.label}</span>}
                {!mini && !!n.badge && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-fg tabular-nums">{n.badge}</span>}
              </Link>
            )}
          </div>
        );
      })}
    </nav>
  );
  const sidebar = renderNav(false);
  const accountHref = home === "/admin" ? "/admin/account" : "/dashboard/profile";
  return (
    <div className={cn("min-h-dvh lg:grid", collapsed ? "lg:grid-cols-[76px_1fr]" : "lg:grid-cols-[240px_1fr]")}>
      <aside className="hidden border-r border-border bg-raised/50 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className={cn("flex h-12 shrink-0 items-center", collapsed ? "justify-center" : "justify-between pl-5 pr-2")}>
          {!collapsed && <Logo href={home} />}
          <button type="button" onClick={toggleCollapsed} aria-label={collapsed ? t.nav.expand : t.nav.collapse} title={collapsed ? t.nav.expand : t.nav.collapse}
            className="grid h-9 w-9 place-items-center rounded-[10px] text-muted transition-colors hover:bg-surface hover:text-fg">
            {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
          </button>
        </div>
        <div className={cn("min-h-0 flex-1 overflow-y-auto py-2", collapsed ? "px-2.5" : "px-3")}>{renderNav(collapsed)}</div>
        <div className={cn("shrink-0 space-y-2 border-t border-border", collapsed ? "p-2" : "p-2.5")}>
          <Link href={accountHref} aria-current={path.startsWith(accountHref) ? "page" : undefined} title={collapsed ? me.user.email : undefined}
            className={cn("flex items-center gap-2.5 rounded-[14px] bg-surface shadow-[var(--shadow-soft)] transition-colors hover:bg-surface/80", collapsed ? "justify-center p-1" : "p-1.5", path.startsWith(accountHref) && "ring-2 ring-accent/40")}>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-[12px] font-semibold text-accent-fg">{initials}</span>
            {!collapsed && (
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-medium text-fg">{me.user.full_name || "—"}</span>
                <span className="block truncate text-[11.5px] text-muted" title={me.user.email}>{me.user.email}</span>
              </span>
            )}
          </Link>
          {collapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              <ThemeToggle />
              <button onClick={signOut} title={t.nav.signOut} aria-label={t.nav.signOut} className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface hover:text-fg"><LogOut className="h-4 w-4" /></button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-1.5">
              <LangSwitch />
              <div className="flex items-center gap-1">
                <ThemeToggle />
                <button onClick={signOut} title={t.nav.signOut} aria-label={t.nav.signOut} className="grid h-9 w-9 place-items-center rounded-full text-muted transition-colors hover:bg-danger/10 hover:text-danger"><LogOut className="h-4 w-4" /></button>
              </div>
            </div>
          )}
        </div>
      </aside>
      <div className="sticky top-0 z-40 lg:hidden">
        <div className="flex h-14 items-center justify-between border-b border-border bg-bg/85 px-4 backdrop-blur-md">
          <Logo href={home} />
          <div className="flex items-center gap-1">
            <Link href={accountHref} aria-label={me.user.email} className="grid h-8 w-8 place-items-center rounded-full bg-accent text-[11px] font-semibold text-accent-fg">{initials}</Link>
            <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t.nav.menu} className="grid h-10 w-10 place-items-center rounded-full hover:bg-raised">{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
          </div>
        </div>
        {open && (
          <div className="max-h-[calc(100dvh-3.5rem)] space-y-4 overflow-y-auto border-b border-border bg-bg p-4 shadow-[var(--shadow-lift)]">
            {sidebar}
            <div className="flex items-center justify-between border-t border-border pt-3">
              <div className="flex items-center gap-2"><LangSwitch /><ThemeToggle /></div>
              <button onClick={signOut} className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-[14px] text-muted hover:bg-danger/10 hover:text-danger"><LogOut className="h-4 w-4" aria-hidden />{t.nav.signOut}</button>
            </div>
          </div>
        )}
      </div>
      <main id="main" className="min-w-0 px-4 pb-28 pt-6 sm:px-7 lg:px-9 lg:pt-7">
        <div className="mx-auto max-w-[1280px]">{children}</div>
      </main>
    </div>
  );
}

"use client";

import { ShieldCheck, UserRound } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import ProfilePage from "@/app/dashboard/profile/page";
import SecurityPage from "@/app/dashboard/security/page";
import { useI18n } from "@/lib/i18n/client";
import { AdminHeader } from "@/components/admin/kit";

/** The signed-in staff member's own profile and security, inside the admin panel. */
export default function AdminAccountPage() {
  return <Suspense><AdminAccount /></Suspense>;
}

function AdminAccount() {
  const { t } = useI18n();
  const sp = useSearchParams();
  const router = useRouter();
  const tab = sp.get("tab") === "security" ? "security" : "profile";
  const tabs = [
    { k: "profile", label: t.dash.profile, icon: <UserRound className="h-4 w-4" aria-hidden /> },
    { k: "security", label: t.dash.security, icon: <ShieldCheck className="h-4 w-4" aria-hidden /> },
  ] as const;
  return (
    <>
      <AdminHeader icon={<UserRound />} title={t.dash.profile} sub={t.ui.accountSub} />
      <div className="mb-6 inline-flex gap-1 rounded-full border border-border bg-surface p-1 shadow-[var(--shadow-soft)]" role="tablist">
        {tabs.map((x) => (
          <button key={x.k} type="button" role="tab" aria-selected={tab === x.k} onClick={() => router.replace(x.k === "profile" ? "/admin/account" : "/admin/account?tab=security")}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] transition-colors ${tab === x.k ? "bg-ink text-ink-fg" : "text-muted hover:text-fg"}`}>{x.icon}{x.label}</button>
        ))}
      </div>
      {tab === "profile" ? <ProfilePage /> : <SecurityPage />}
    </>
  );
}

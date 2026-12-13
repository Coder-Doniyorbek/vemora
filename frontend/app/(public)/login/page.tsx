import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell, LoginForm } from "@/features/auth/forms";
import { getServerDict } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerDict();
  return { title: t.auth.signInTitle, robots: { index: false } };
}

export default async function Page() {
  const { t } = await getServerDict();
  return (
    <AuthShell mode="login" title={t.auth.signInTitle} sub={t.auth.signInSub}>
      <Suspense><LoginForm /></Suspense>
    </AuthShell>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell, RegisterForm } from "@/features/auth/forms";
import { getServerDict } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerDict();
  return { title: t.auth.signUpTitle, robots: { index: false } };
}

export default async function Page() {
  const { t } = await getServerDict();
  return (
    <AuthShell mode="register" title={t.auth.signUpTitle} sub={t.auth.signUpSub}>
      <Suspense><RegisterForm /></Suspense>
    </AuthShell>
  );
}

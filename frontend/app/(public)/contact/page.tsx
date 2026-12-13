import type { Metadata } from "next";
import { ContactPageView } from "@/features/contact-page";
import { getServerDict } from "@/lib/i18n/server";
import { serverGet } from "@/lib/server-api";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerDict();
  return { title: t.pages.contact, description: t.ct.sub, alternates: { canonical: "/contact" } };
}

export default async function ContactPage() {
  const site = await serverGet<Record<string, string>>("/site", { revalidate: 120 });
  return <ContactPageView variant="chat" email={site?.["platform.contact_email"] || undefined} telegram={site?.["platform.contact_telegram"] || undefined} />;
}

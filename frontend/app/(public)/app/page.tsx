import { Download, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { fmt } from "@/lib/i18n";
import { getServerDict } from "@/lib/i18n/server";
import { serverGet } from "@/lib/server-api";
import type { SiteSettings } from "@/types/api";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getServerDict();
  return { title: t.mob.nav, description: t.mob.sub, alternates: { canonical: "/app" } };
}

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="mt-6 space-y-4">
      {items.map((x, i) => (
        <li key={x} className="flex gap-3.5 text-[15.5px] leading-relaxed"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-tint-0 text-[13px] font-medium text-accent" aria-hidden>{i + 1}</span>{x}</li>
      ))}
    </ol>
  );
}

function Panel({ name, title, children }: { name: string; title: string; children: ReactNode }) {
  return <section className="card p-7 sm:p-9"><p className="eyebrow">{name}</p><h2 className="display mt-3 text-[28px] text-ink">{title}</h2>{children}</section>;
}

export default async function AppPage() {
  const { t } = await getServerDict();
  const M = t.mob;
  const site = await serverGet<SiteSettings>("/site");
  const url = site?.["app.android_url"]?.startsWith("https://") ? site["app.android_url"] : null;
  const version = site?.["app.android_version"];
  return (
    <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8">
      <h1 className="display text-[36px] text-ink sm:text-[52px]">{M.title}</h1>
      <p className="mt-4 max-w-[56ch] text-[17px] text-muted">{M.sub}</p>
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        {url ? (
          <Panel name={M.android} title={M.download}>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Button asChild size="lg"><a href={url} rel="noopener"><Download className="h-5 w-5" aria-hidden />{M.download}</a></Button>
              {version && <span className="text-[13.5px] text-muted">{fmt(M.version, { v: version })}</span>}
            </div>
            <Steps items={M.apkSteps} />
            <p className="mt-6 flex gap-2.5 text-[13.5px] leading-relaxed text-muted"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />{M.apkSafe}</p>
          </Panel>
        ) : (
          <Panel name={M.android} title={M.pwaA}><Steps items={M.pwaASteps} /><p className="mt-6 text-[13.5px] text-muted">{M.pwaNote}</p></Panel>
        )}
        <Panel name={M.iphone} title={M.pwaA}><Steps items={M.pwaISteps} /><p className="mt-6 text-[13.5px] text-muted">{M.pwaNote}</p></Panel>
      </div>
    </div>
  );
}

"use client";

import { Clock3, PlayCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Money } from "@/components/domain";
import { Button } from "@/components/ui/button";
import { useMe } from "@/hooks/queries";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";
import type { LessonPurchase, Service } from "@/types/api";

/** "Do it yourself": buy the service's video lesson instead of ordering the work. */
export function LessonOffer({ service }: { service: Service }) {
  const { t } = useI18n();
  const L = t.lesson;
  const router = useRouter();
  const { data: me } = useMe();
  const [busy, setBusy] = useState(false);
  const lesson = service.lesson;
  if (!lesson) return null;

  async function buy() {
    setBusy(true);
    try {
      const p = await api<LessonPurchase>("/lessons", { body: { service_slug: service.slug } });
      router.push(`/dashboard/lessons/${p.id}`);
    } catch (e) {
      toast.error(errorMessage(e, t));
      setBusy(false);
    }
  }

  return (
    <section className="mb-5 overflow-hidden rounded-[20px] border border-accent/25 bg-[linear-gradient(135deg,var(--soft-2),var(--surface))] p-5 shadow-[var(--shadow-soft)]">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-accent text-accent-fg"><PlayCircle className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold">{L.title}</h2>
          <p className="mt-0.5 text-[13.5px] leading-relaxed text-muted">{L.sub}</p>
        </div>
      </div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <Money minor={lesson.price_minor} currency={lesson.currency} className="display text-[26px] leading-none" />
          {lesson.minutes ? <p className="mt-1.5 flex items-center gap-1 text-[12.5px] text-muted"><Clock3 className="h-3.5 w-3.5" aria-hidden />{L.minutes.replace("{n}", String(lesson.minutes))}</p> : null}
        </div>
      </div>
      {me ? (
        <Button className="mt-4 w-full" size="lg" loading={busy} onClick={buy}><PlayCircle className="h-4.5 w-4.5" aria-hidden />{L.buy}</Button>
      ) : (
        <Button asChild className="mt-4 w-full" size="lg"><Link href={`/login?next=${encodeURIComponent(`/services/${service.slug}`)}`}><PlayCircle className="h-4.5 w-4.5" aria-hidden />{L.login}</Link></Button>
      )}
      <p className="mt-2 text-center text-[12px] text-muted">{L.oneTime}</p>
    </section>
  );
}

/** Small divider shown above the order form when a lesson is offered. */
export function OrUsDivider() {
  const { t } = useI18n();
  return (
    <div className="mb-4 flex items-center gap-3 text-[12.5px] font-medium text-muted" aria-hidden>
      <span className="h-px flex-1 bg-border" />{t.lesson.orUs}<span className="h-px flex-1 bg-border" />
    </div>
  );
}

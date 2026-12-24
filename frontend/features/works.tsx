import Link from "next/link";
import type { Dict } from "@/lib/i18n";
import type { Work } from "@/types/api";

/** Photos are served by this site under /api, so the address works whatever host the API reports. */
export const photoPath = (url: string) => { try { return new URL(url).pathname; } catch { return url; } };

function Photo({ url, label, alt }: { url: string; label?: string; alt: string }) {
  return (
    <div className="relative min-w-0 flex-1">
      <img src={photoPath(url)} alt={alt} loading="lazy" decoding="async" className="aspect-[4/3] h-full w-full bg-raised object-cover" />
      {label && <span className="absolute left-2.5 top-2.5 rounded-full bg-black/65 px-2.5 py-1 text-[12px] font-medium text-white">{label}</span>}
    </div>
  );
}

export function WorkCard({ w, t, link = true }: { w: Work; t: Dict; link?: boolean }) {
  return (
    <figure className="card flex h-full flex-col overflow-hidden">
      <div className="flex gap-0.5">
        {w.before_url && <Photo url={w.before_url} label={t.trust.before} alt={`${w.title}: ${t.trust.before}`} />}
        <Photo url={w.after_url} label={w.before_url ? t.trust.after : undefined} alt={w.before_url ? `${w.title}: ${t.trust.after}` : w.title} />
      </div>
      <figcaption className="flex flex-1 flex-col p-5">
        <span className="font-[family-name:var(--font-display)] text-[19px] leading-snug text-ink">{w.title}</span>
        {w.description && <span className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{w.description}</span>}
        {link && w.service && <Link href={`/services/${w.service.slug}`} className="mt-auto pt-4 text-[14px] font-medium text-accent underline-offset-4 hover:underline">{w.service.name} →</Link>}
      </figcaption>
    </figure>
  );
}

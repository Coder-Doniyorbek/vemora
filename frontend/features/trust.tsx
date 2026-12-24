import { ShieldCheck } from "lucide-react";
import { photoPath } from "@/features/works";
import type { Dict, Locale } from "@/lib/i18n";
import type { SiteSettings, Translatable } from "@/types/api";

type Site = SiteSettings | null;
const text = (v: Translatable | undefined, l: Locale) => (v?.[l] || v?.uz || "").trim();

export function guaranteeOf(site: Site, t: Dict, l: Locale) {
  const body = text(site?.["trust.guarantee_text"], l);
  return body ? { title: text(site?.["trust.guarantee_title"], l) || t.trust.guarantee, body } : null;
}

export function ownerOf(site: Site, l: Locale) {
  const name = (site?.["trust.owner_name"] ?? "").trim();
  return name ? { name, about: text(site?.["trust.owner_about"], l), photo: site?.["trust.owner_photo_url"] ?? null } : null;
}

export function GuaranteeNote({ site, t, locale }: { site: Site; t: Dict; locale: Locale }) {
  const g = guaranteeOf(site, t, locale);
  if (!g) return null;
  return (
    <div className="mt-4 flex gap-3 rounded-[18px] border border-border bg-raised/40 p-5">
      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-ok" aria-hidden />
      <div><p className="font-medium text-ink">{g.title}</p><p className="mt-1 whitespace-pre-line text-[14px] leading-relaxed text-muted">{g.body}</p></div>
    </div>
  );
}

/** Home page: the promise and the person behind it. Nothing is shown until the owner fills it in. */
export function TrustSection({ site, t, locale }: { site: Site; t: Dict; locale: Locale }) {
  const g = guaranteeOf(site, t, locale), o = ownerOf(site, locale);
  if (!g && !o) return null;
  return (
    <section className={`mx-auto grid max-w-[1240px] gap-5 px-5 pt-24 sm:px-8 ${g && o ? "lg:grid-cols-2" : ""}`}>
      {g && (
        <div className="card p-8 sm:p-10">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-tint-0 text-ok"><ShieldCheck className="h-6 w-6" aria-hidden /></span>
          <h2 className="display mt-5 text-[30px] text-ink sm:text-[36px]">{g.title}</h2>
          <p className="mt-3 max-w-[60ch] whitespace-pre-line leading-relaxed text-muted">{g.body}</p>
        </div>
      )}
      {o && (
        <div className="card flex flex-col gap-6 p-8 sm:flex-row sm:items-center sm:p-10">
          {o.photo && <img src={photoPath(o.photo)} alt={o.name} loading="lazy" decoding="async" className="h-28 w-28 shrink-0 rounded-full bg-raised object-cover" />}
          <div>
            <p className="eyebrow">{t.trust.owner}</p>
            <h2 className="display mt-2 text-[28px] text-ink">{o.name}</h2>
            {o.about && <p className="mt-2 max-w-[52ch] whitespace-pre-line leading-relaxed text-muted">{o.about}</p>}
          </div>
        </div>
      )}
    </section>
  );
}

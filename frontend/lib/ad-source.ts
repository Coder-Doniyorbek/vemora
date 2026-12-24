/** Where a visitor came from: an ad link (utm_*), an ad click id, or another site. Null when they came directly. */
export type Source = { source: string; campaign: string };

const SHORT: Record<string, string> = { ig: "instagram", fb: "facebook", tg: "telegram", yt: "youtube", tt: "tiktok" };
const HOSTS: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "instagram"], [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, "facebook"], [/(^|\.)(t\.me|telegram\.org|telegram\.me)$/, "telegram"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"], [/(^|\.)tiktok\.com$/, "tiktok"], [/(^|\.)google\.[a-z.]+$/, "google"], [/(^|\.)(yandex\.[a-z.]+|ya\.ru)$/, "yandex"],
];
const CLICK_IDS: [string, string][] = [["gclid", "google"], ["yclid", "yandex"], ["ttclid", "tiktok"], ["fbclid", "facebook"]];

export const clean = (v: string, max: number) => v.trim().toLowerCase().replace(/[^\p{L}\p{N}_.-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, max);

function fromReferrer(referrer: string, ownHost: string): string {
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    if (!host || host === ownHost) return "";
    return HOSTS.find(([re]) => re.test(host))?.[1] ?? clean(host.replace(/^www\./, ""), 40);
  } catch {
    return "";
  }
}

export function detectSource(search: string, referrer: string, ownHost: string): Source | null {
  const q = new URLSearchParams(search);
  const campaign = clean(q.get("utm_campaign") ?? "", 60);
  const utm = clean(q.get("utm_source") ?? "", 40);
  const ref = fromReferrer(referrer, ownHost);
  const source = (utm && (SHORT[utm] ?? utm)) || ref || CLICK_IDS.find(([k]) => q.has(k))?.[1] || "";
  return source ? { source, campaign } : null;
}

/** The link the owner puts into an ad. */
export function adLink(origin: string, path: string, source: string, campaign: string): string {
  const u = new URL(path, origin);
  u.searchParams.set("utm_source", source);
  const c = clean(campaign, 60);
  if (c) u.searchParams.set("utm_campaign", c);
  return u.toString();
}

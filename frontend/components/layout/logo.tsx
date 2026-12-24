import Link from "next/link";

/** VEMORA wordmark: the gold-ringed V emblem and a spaced serif name. */
export function Logo({ href = "/", compact }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2.5" aria-label="VEMORA">
      <img src="/logo-mark.webp" alt="" width={40} height={40} className="h-10 w-10 shrink-0" />
      {!compact && <span className="font-[family-name:var(--font-display)] text-[20px] font-semibold tracking-[0.22em] text-ink">VEMORA</span>}
    </Link>
  );
}

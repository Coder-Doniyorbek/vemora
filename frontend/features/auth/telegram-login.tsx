"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";
import type { Me } from "@/types/api";

type Start = { url: string; poll_token: string; expires_in: number };
type Poll = { status: "pending" | "expired" | "ok"; mfa_required?: boolean };

function TelegramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M21.94 4.3a1.2 1.2 0 0 0-1.62-1.3L2.9 9.7c-1.1.43-1.08 1.98.03 2.38l4.3 1.53 1.66 5.33c.25.8 1.25 1.06 1.86.48l2.45-2.33 4.4 3.24c.72.53 1.75.14 1.94-.73L21.94 4.3ZM9.8 14.2l7.9-6.97-6.04 8.08-.25 2.68-1.6-3.79Z" />
    </svg>
  );
}

/** "Continue with Telegram": no email, password or typed code. See backend app/telegram/login.py. */
export function TelegramLogin({ next }: { next: string }) {
  const { t } = useI18n();
  const T = t.auth.tg;
  const router = useRouter();
  const qc = useQueryClient();
  const avail = useQuery({ queryKey: ["tg-login-available"], queryFn: () => api<{ available: boolean }>("/auth/telegram/available"), staleTime: 300_000, retry: false });
  const [req, setReq] = useState<Start | null>(null);
  const [state, setState] = useState<"idle" | "starting" | "waiting" | "expired">("idle");
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  useEffect(() => {
    if (state !== "waiting" || !req) return;
    const until = Date.now() + req.expires_in * 1000;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      if (Date.now() > until) { setState("expired"); return; }
      try {
        const r = await api<Poll>("/auth/telegram/poll", { body: { token: req.poll_token } });
        if (stopped) return;
        if (r.status === "ok") {
          const me = await api<Me>("/auth/me");
          qc.setQueryData(["me"], me);
          router.push(next);
          router.refresh();
          return;
        }
        if (r.status === "expired") { setState("expired"); return; }
      } catch { /* network blip: keep waiting */ }
      timer.current = setTimeout(tick, 2000);
    };
    timer.current = setTimeout(tick, 1500);
    return () => { stopped = true; if (timer.current) clearTimeout(timer.current); };
  }, [state, req, next, qc, router]);

  if (!avail.data?.available) return null;

  async function begin() {
    setError(null);
    setState("starting");
    try {
      const r = await api<Start>("/auth/telegram/start", { method: "POST" });
      setReq(r);
      setState("waiting");
      window.open(r.url, "_blank", "noopener"); // may be blocked: the "Open Telegram" link below covers that
    } catch (e) {
      setState("idle");
      setError(errorMessage(e, t));
    }
  }

  return (
    <div className="space-y-3">
      {state === "waiting" && req ? (
        <div className="space-y-3 rounded-[18px] border border-[#2AABEE]/40 bg-[#2AABEE]/[0.07] p-4" aria-live="polite">
          <p className="flex items-start gap-2.5 text-[14px] leading-relaxed">
            <span className="mt-1 inline-block h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-[#2AABEE] border-t-transparent" aria-hidden />
            {T.waiting}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="lg" className="flex-1 bg-[#2AABEE]! text-white! shadow-[0_8px_22px_-10px_rgb(42_171_238/0.8)]! hover:bg-[#229ED9]!">
              <a href={req.url} target="_blank" rel="noopener noreferrer"><TelegramIcon className="h-5 w-5" />{T.open}</a>
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={() => { setState("idle"); setReq(null); }}>{T.cancel}</Button>
          </div>
        </div>
      ) : (
        <>
          <Button type="button" size="lg" className="w-full bg-[#2AABEE]! text-[15px] text-white! shadow-[0_8px_22px_-10px_rgb(42_171_238/0.8)]! hover:bg-[#229ED9]!" loading={state === "starting"} onClick={begin}>
            <TelegramIcon className="h-5 w-5" />{T.button}
          </Button>
          <p className="text-center text-[12.5px] text-muted">{state === "expired" ? T.expired : T.hint}</p>
          <p className="text-center text-[11.5px] text-muted">{T.terms} (<Link href="/terms" className="underline" target="_blank">1</Link>, <Link href="/privacy" className="underline" target="_blank">2</Link>)</p>
        </>
      )}
      {error && <ErrorState message={error} />}
      <div className="flex items-center gap-3 pt-1 text-[12.5px] text-muted" aria-hidden>
        <span className="h-px flex-1 bg-border" />{T.or}<span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}


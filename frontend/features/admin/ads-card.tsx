"use client";

import { useQuery } from "@tanstack/react-query";
import { Copy, Megaphone } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Money } from "@/components/domain";
import { Card } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { adLink } from "@/lib/ad-source";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";
import type { Paged, Service } from "@/types/api";

type Row = { source: string; campaign: string; visits: number; orders: number; paid_orders: number; revenue_minor: number };
const PLATFORMS = [["instagram", "Instagram"], ["telegram", "Telegram"], ["facebook", "Facebook"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["google", "Google"], ["flyer", "QR / flyer"]] as const;
const NAMES: Record<string, string> = Object.fromEntries(PLATFORMS);

export function AdsCard({ range, currency }: { range: string; currency: string }) {
  const { t, locale } = useI18n();
  const A = t.ad.ads;
  const q = useQuery({ queryKey: ["ad-sources", range, currency], queryFn: () => api<{ items: Row[] }>(`/admin/ad-sources?currency=${currency}${range}`) });
  const services = useQuery({ queryKey: ["ads-services", locale], queryFn: () => api<Paged<Service>>(`/catalog/services?lang=${locale}&page_size=60`) });
  const [platform, setPlatform] = useState("instagram");
  const [campaign, setCampaign] = useState("");
  const [path, setPath] = useState("/");
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const link = origin ? adLink(origin, path, platform, campaign) : "";
  const label = (s: string) => (s === "direct" ? A.direct : s === "other" ? A.other : NAMES[s] ?? s);
  async function copy() {
    try { await navigator.clipboard.writeText(link); toast.success(t.common.copied); } catch { toast.error(A.copyFailed); }
  }
  return (
    <Card title={A.title} icon={<Megaphone />} className="mt-4">
      <p className="text-[13px] text-muted">{A.hint}</p>
      {q.error ? <p className="py-6 text-[13.5px] text-danger">{errorMessage(q.error, t)}</p> : !q.data?.items.length ? <p className="py-8 text-center text-[13.5px] text-muted">{t.ad.an.noData}</p> : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-[13.5px]">
            <thead><tr className="border-b border-border text-left text-[12px] text-muted">{[A.source, A.campaign, A.visits, A.orders, A.paid, A.revenue].map((h, i) => <th key={h} scope="col" className={`py-2 pr-3 font-medium ${i > 1 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
            <tbody>
              {q.data.items.map((r) => (
                <tr key={`${r.source}|${r.campaign}`} className="border-b border-border last:border-0">
                  <td className="py-2.5 pr-3 font-medium">{label(r.source)}</td><td className="py-2.5 pr-3 text-muted">{r.campaign || "—"}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{r.visits}</td><td className="py-2.5 pr-3 text-right tabular-nums">{r.orders}</td><td className="py-2.5 pr-3 text-right tabular-nums">{r.paid_orders}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums"><Money minor={r.revenue_minor} currency={currency} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-5 rounded-[14px] bg-raised/50 p-4">
        <p className="text-[14px] font-medium">{A.linkTitle}</p>
        <p className="mt-0.5 text-[12.5px] text-muted">{A.linkHint}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label={A.where}>{(id) => <Select id={id} value={platform} onChange={(e) => setPlatform(e.target.value)}>{PLATFORMS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select>}</Field>
          <Field label={A.campaign}>{(id) => <Input id={id} value={campaign} maxLength={60} placeholder={A.campaignPh} onChange={(e) => setCampaign(e.target.value)} />}</Field>
          <Field label={A.page}>{(id) => <Select id={id} value={path} onChange={(e) => setPath(e.target.value)}><option value="/">{t.nav.home}</option><option value="/services">{t.nav.services}</option>{services.data?.items.map((s) => <option key={s.id} value={`/services/${s.slug}`}>{s.name}</option>)}</Select>}</Field>
        </div>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row"><Input readOnly aria-label={A.linkTitle} value={link} onFocus={(e) => e.target.select()} className="font-mono text-[12.5px]" /><Button onClick={copy} className="shrink-0"><Copy className="h-4 w-4" aria-hidden />{t.common.copy}</Button></div>
      </div>
    </Card>
  );
}

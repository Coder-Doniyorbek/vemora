"use client";

import { useQuery } from "@tanstack/react-query";
import { Save, ShieldCheck, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ErrorState, LoadingRows } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api";
import { getDict } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import type { Translatable } from "@/types/api";
import { PhotoInput } from "./photo-input";
import { TInput, emptyT } from "./translatable";

type V = { title: Translatable; text: Translatable; name: string; about: Translatable; photo: number | null };

/** The guarantee and "who does the work" blocks. Empty fields stay hidden on the site. */
export function TrustTab() {
  const { t } = useI18n();
  const T = t.ad.tr;
  const q = useQuery({ queryKey: ["settings"], queryFn: () => api<{ values: Record<string, unknown> }>("/admin/settings") });
  const [v, setV] = useState<V | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!q.data) return;
    const x = q.data.values, tr = (k: string) => ({ ...emptyT(), ...((x[k] as Translatable) ?? {}) });
    setV({ title: tr("trust.guarantee_title"), text: tr("trust.guarantee_text"), name: String(x["trust.owner_name"] ?? ""), about: tr("trust.owner_about"), photo: (x["trust.owner_photo_id"] as number | null) ?? null });
  }, [q.data]);
  if (q.error) return <ErrorState message={errorMessage(q.error, t)} />;
  if (!v) return <LoadingRows rows={4} />;
  const sample = () => {
    const each = (f: (d: ReturnType<typeof getDict>) => string) => ({ uz: f(getDict("uz")), en: f(getDict("en")), ru: f(getDict("ru")) });
    setV({ ...v, title: each((d) => d.ad.tr.sampleTitle), text: each((d) => d.ad.tr.sampleText) });
  };
  async function save() {
    if (!v) return;
    setBusy(true);
    try {
      await api("/admin/settings", { method: "PATCH", body: { values: { "trust.guarantee_title": v.title, "trust.guarantee_text": v.text, "trust.owner_name": v.name, "trust.owner_about": v.about, "trust.owner_photo_id": v.photo } } });
      toast.success(t.common.saved); void q.refetch();
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }
  return (
    <>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title={T.guarantee} icon={<ShieldCheck />} action={<Button size="sm" variant="outline" onClick={sample}>{T.useSample}</Button>}>
          <div className="space-y-4">
            <p className="text-[13px] text-muted">{T.guaranteeHint}</p>
            <TInput label={T.gTitle} value={v.title} onChange={(x) => setV({ ...v, title: x })} />
            <TInput label={T.gText} value={v.text} onChange={(x) => setV({ ...v, text: x })} multiline />
          </div>
        </Card>
        <Card title={T.owner} icon={<UserRound />}>
          <div className="space-y-4">
            <p className="text-[13px] text-muted">{T.ownerHint}</p>
            <div className="grid gap-4 sm:grid-cols-[150px_1fr]">
              <PhotoInput label={T.photo} value={v.photo ? { id: v.photo, url: `/api/v1/public-files/${v.photo}` } : null} onChange={(p) => setV({ ...v, photo: p?.id ?? null })} />
              <Field label={T.name}>{(id) => <Input id={id} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />}</Field>
            </div>
            <TInput label={T.about} value={v.about} onChange={(x) => setV({ ...v, about: x })} multiline />
          </div>
        </Card>
      </div>
      <div className="mt-4 flex justify-end"><Button loading={busy} onClick={save}><Save className="h-4 w-4" aria-hidden />{t.common.save}</Button></div>
    </>
  );
}

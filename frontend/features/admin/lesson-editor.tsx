"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, PlayCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useI18n } from "@/lib/i18n/client";

type Lesson = { video_id: string | null; price_minor: number | null; minutes: number | null };

/** The service's "do it yourself" video lesson: the owner's own unlisted YouTube video and its price. Saved on its own. */
export function LessonEditor({ serviceId, videoId, price, minutes, canManage }: { serviceId: number; videoId: string | null; price: number | null; minutes: number | null; canManage: boolean }) {
  const { t } = useI18n();
  const E = t.ad.lesson;
  const qc = useQueryClient();
  const [open, setOpen] = useState(!!videoId);
  const [url, setUrl] = useState(videoId ? `https://youtu.be/${videoId}` : "");
  const [sum, setSum] = useState(price ? String(Math.round(price / 100)) : "15000");
  const [mins, setMins] = useState(minutes ? String(minutes) : "");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setUrl(videoId ? `https://youtu.be/${videoId}` : ""); setOpen(!!videoId); }, [videoId]);

  async function save(remove = false) {
    setBusy(true);
    try {
      const body = remove || !url.trim() ? { video_url: null } : { video_url: url.trim(), price_minor: Number(sum.replace(/\D/g, "")) * 100, minutes: mins ? Number(mins) : null };
      const r = await api<Lesson>(`/admin/services/${serviceId}/lesson`, { method: "PUT", body });
      if (!r.video_id) { setUrl(""); }
      toast.success(r.video_id ? E.saved : E.removed);
      void qc.invalidateQueries({ queryKey: ["admin-service"] });
    } catch (e) { toast.error(errorMessage(e, t)); }
    setBusy(false);
  }

  return (
    <div className="rounded-[16px] border border-border">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-[14px] hover:text-accent">
        <PlayCircle className={cn("h-[18px] w-[18px]", videoId ? "text-accent" : "text-muted")} aria-hidden />
        <span className="flex-1"><span className="block font-medium">{E.title}</span><span className="block text-[12px] text-muted">{videoId ? E.on : E.off}</span></span>
        <ChevronDown className={cn("h-4 w-4 text-muted transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <fieldset disabled={!canManage || busy} className="space-y-3 border-t border-border px-4 pb-4 pt-3">
          <p className="text-[12.5px] leading-relaxed text-muted">{E.hint}</p>
          <Field label={E.url}>{(id) => <Input id={id} inputMode="url" placeholder="https://youtu.be/…" value={url} onChange={(e) => setUrl(e.target.value)} />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={E.price}>{(id) => <Input id={id} inputMode="numeric" value={sum.replace(/\B(?=(\d{3})+(?!\d))/g, " ")} onChange={(e) => setSum(e.target.value.replace(/\D/g, "").slice(0, 9))} />}</Field>
            <Field label={E.minutes}>{(id) => <Input id={id} inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value.replace(/\D/g, "").slice(0, 3))} />}</Field>
          </div>
          <div className="flex gap-2">
            <Button type="button" size="sm" className="flex-1" loading={busy} onClick={() => save(false)}>{E.save}</Button>
            {videoId && <Button type="button" size="sm" variant="ghost" onClick={() => save(true)}>{E.remove}</Button>}
          </div>
        </fieldset>
      )}
    </div>
  );
}

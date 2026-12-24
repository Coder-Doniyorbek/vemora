"use client";

import { ImagePlus, Loader2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { photoPath } from "@/features/works";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n/client";

type Photo = { id: number; url: string } | null;

/** One public photo. The server removes hidden data (place, phone model) and makes it small. */
export function PhotoInput({ label, value, onChange }: { label: string; value: Photo; onChange: (p: Photo) => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const r = await api<{ attachment_id: number; url: string }>("/admin/images", { form });
      onChange({ id: r.attachment_id, url: r.url });
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  }
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium">{label}</p>
      <div className="relative">
        <label className="grid aspect-[4/3] cursor-pointer place-items-center overflow-hidden rounded-[14px] border border-dashed border-border bg-raised/40 text-[13px] text-muted transition-colors focus-within:ring-4 focus-within:ring-accent/10 hover:border-accent/60">
          {value ? <img src={photoPath(value.url)} alt={label} className="h-full w-full object-cover" /> : <span className="flex flex-col items-center gap-2">{busy ? <Loader2 className="h-6 w-6 animate-spin" aria-hidden /> : <ImagePlus className="h-6 w-6" aria-hidden />}{t.ad.wk.choose}</span>}
          <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={label} className="sr-only" disabled={busy} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {value && <button type="button" onClick={() => onChange(null)} aria-label={`${t.common.remove}: ${label}`} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/65 text-white hover:bg-black"><X className="h-4 w-4" aria-hidden /></button>}
      </div>
    </div>
  );
}

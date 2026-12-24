import { emptyT } from "@/features/admin/translatable";
import type { Translatable } from "@/types/api";

export type RF = { key: string; label: Translatable; type: "text" | "textarea" | "number" | "url" | "select"; required: boolean; options: string[] };
export type Addon = { key: string; label: Translatable; price_minor: number };
export type Svc = {
  slug: string; category_id: number; name: Translatable; short_description: Translatable; description: Translatable; icon: string; image_attachment_id: number | null; estimated_delivery: Translatable;
  estimated_hours: number | null; required_fields: RF[]; allows_attachments: boolean; examples: unknown[]; is_active: boolean; is_featured: boolean; ai_eligible: boolean; ai_capability: string | null; ai_auto_deliver?: boolean;
  revision_limit: number; sort_order: number; service_mode: "ONLINE" | "REMOTE" | "LOCAL" | "FUTURE" | "DISABLED" | null; service_area_id: number | null; requires_file: boolean;
  pricing: { pricing_type: string; currency: string; base_price_minor: number; unit_label: Translatable; min_quantity: number; max_quantity: number; tiers: { min_qty: number; unit_price_minor: number }[]; addons: Addon[]; deposit_type: string; deposit_value: number };
};

export const blankService = (): Svc => ({
  slug: "", category_id: 0, name: emptyT(), short_description: emptyT(), description: emptyT(), icon: "sparkles", image_attachment_id: null, estimated_delivery: emptyT(), estimated_hours: null,
  required_fields: [], allows_attachments: true, examples: [], is_active: false, is_featured: false, ai_eligible: false, ai_capability: null, ai_auto_deliver: false, revision_limit: 2, sort_order: 0,
  service_mode: "ONLINE", service_area_id: null, requires_file: false,
  pricing: { pricing_type: "CUSTOM_QUOTE", currency: "UZS", base_price_minor: 0, unit_label: emptyT(), min_quantity: 1, max_quantity: 1000, tiers: [], addons: [], deposit_type: "PERCENT", deposit_value: 30 },
});

/** API record -> editable form, with every missing value filled in. */
export function serviceFromApi(d: Svc): Svc {
  return { ...blankService(), ...d, pricing: { ...blankService().pricing, ...d.pricing }, required_fields: d.required_fields.map((f) => ({ ...f, options: f.options ?? [] })) };
}

/** Form -> request body: drops the read-only fields the API returns but refuses to accept. */
export function serviceBody(s: Svc): Record<string, unknown> {
  const body: Record<string, unknown> = { ...s };
  ["id", "category", "image_url", "image_credit", "archived_at", "order_count", "capabilities", "mode", "availability_status", "service_area", "lesson", "lesson_video_id"].forEach((k) => delete body[k]);
  return body;
}

/** "Logotip dizayni (3 ta)" -> "logotip-dizayni-3-ta": the address is made for the admin, never asked for. */
export function slugFrom(name: string, taken: string[]): string {
  const base = name.toLowerCase().replace(/['’‘`ʻʼ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100).replace(/-+$/, "");
  const root = base.length >= 2 ? base : "service";
  let slug = root;
  for (let n = 2; taken.includes(slug); n++) slug = `${root}-${n}`;
  return slug;
}

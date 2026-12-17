import { mockFetch, renderWith } from "./utils";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminServices from "@/app/admin/services/page";
import { slugFrom } from "@/features/admin/service-form";

vi.mock("@/hooks/queries", () => ({ useMe: () => ({ data: { permissions: ["services.manage"] } }) }));

const T = (v: string) => ({ uz: v, en: v, ru: v });
const cats = [{ id: 1, slug: "docs", name: T("Documents"), description: T(""), icon: "file-text", sort_order: 0, is_active: true }, { id: 2, slug: "design", name: T("Design"), description: T(""), icon: "pen-tool", sort_order: 1, is_active: true }];
const svc = (id: number, name: string, cat: (typeof cats)[number], extra: object = {}) => ({
  id, slug: `s-${id}`, name: T(name), short_description: T("short"), description: T("long"), image_url: null, category: cat, category_id: cat.id, is_active: false, is_featured: false, ai_eligible: false, archived_at: null,
  order_count: 0, mode: "ONLINE", service_mode: "ONLINE", required_fields: [], cover_image_url: null,
  pricing: { pricing_type: "FIXED", currency: "UZS", base_price_minor: 6_000_000, unit_label: T(""), min_quantity: 1, max_quantity: 1, tiers: [], addons: [], deposit_type: "PERCENT", deposit_value: 30 }, ...extra,
});
let items: ReturnType<typeof svc>[];
let calls: { url: string; method: string; body: Record<string, unknown> }[];
let updated = 1;

beforeEach(() => {
  items = [svc(1, "CV", cats[0]!), svc(2, "Typing", cats[0]!, { mode: "REMOTE" }), svc(3, "Logo", cats[1]!)];
  calls = []; updated = 1;
  mockFetch((url, init) => {
    if (init?.method && init.method !== "GET") { calls.push({ url, method: init.method, body: init.body ? JSON.parse(String(init.body)) : {} }); return { body: url.includes("bulk") ? { updated, skipped: 1 - updated } : { id: 9 } }; }
    if (url.includes("/admin/categories")) return { body: { items: cats } };
    const one = /admin\/services\/(\d+)/.exec(url);
    return { body: one ? items.find((s) => s.id === Number(one[1])) : { items } };
  });
});

describe("admin services panel", () => {
  it("groups by category, folds the rest, and a search opens every match", async () => {
    renderWith(<AdminServices />);
    expect(await screen.findByText("CV")).toBeInTheDocument();
    expect(screen.queryByText("Logo")).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "logo" } });
    expect(await screen.findByText("Logo")).toBeInTheDocument();
    expect(screen.queryByText("CV")).not.toBeInTheDocument();
  });

  it("puts a service on the site with one switch and takes it back if the server refuses", async () => {
    renderWith(<AdminServices />);
    const sw = await screen.findByRole("switch", { name: /Typing/ });
    fireEvent.click(sw);
    await waitFor(() => expect(calls[0]?.body).toEqual({ ids: [2], action: "activate" }));
    expect(screen.getByRole("switch", { name: /Typing/ })).toBeChecked();
    updated = 0;
    fireEvent.click(screen.getByRole("switch", { name: /: CV/ }));
    await waitFor(() => expect(calls).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole("switch", { name: /: CV/ })).not.toBeChecked());
  });

  it("saves name and price from the side panel without losing the other settings", async () => {
    renderWith(<AdminServices />);
    fireEvent.click(await screen.findByText("CV"));
    const panel = await screen.findByRole("dialog");
    const price = await within(panel).findByDisplayValue("60 000");
    fireEvent.change(price, { target: { value: "75 000" } });
    fireEvent.click(within(panel).getByRole("radio", { name: "From this price" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    const { method, url, body } = calls[0]!;
    expect([method, url.endsWith("/admin/services/1")]).toEqual(["PUT", true]);
    expect(body).toMatchObject({ slug: "s-1", description: T("long"), pricing: { base_price_minor: 7_500_000, pricing_type: "STARTING_FROM", deposit_value: 30 } });
    for (const k of ["id", "mode", "category", "archived_at"]) expect(body).not.toHaveProperty(k);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("asks before dropping unsaved changes", async () => {
    renderWith(<AdminServices />);
    fireEvent.click(await screen.findByText("CV"));
    const name = await screen.findByDisplayValue("CV");
    fireEvent.change(name, { target: { value: "CV pro" } });
    fireEvent.click(screen.getByText("Typing"));
    fireEvent.click(await screen.findByRole("button", { name: "Go back" }));
    expect(screen.getByDisplayValue("CV pro")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Typing"));
    fireEvent.click(await screen.findByRole("button", { name: "Close without saving" }));
    expect(await screen.findByDisplayValue("Typing")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("adds a service from a name and a price, and says what is missing", async () => {
    renderWith(<AdminServices />);
    await screen.findByText("CV");
    fireEvent.click(screen.getByRole("button", { name: "New service" }));
    const panel = await screen.findByRole("dialog");
    fireEvent.click(await within(panel).findByRole("button", { name: "Save changes" }));
    expect(await within(panel).findByText("Enter the service name.")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    fireEvent.change(within(panel).getByLabelText("Name"), { target: { value: "Yangi logotip" } });
    fireEvent.change(within(panel).getByLabelText("Price"), { target: { value: "50000" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls[0]).toMatchObject({ method: "POST", body: { slug: "yangi-logotip", category_id: 1, name: { uz: "Yangi logotip" }, is_active: false, pricing: { pricing_type: "FIXED", base_price_minor: 5_000_000 } } }));
  });

  it("makes a free address from any name", () => {
    expect(slugFrom("Ma'lumot bilan ishlash (3 ta)", [])).toBe("malumot-bilan-ishlash-3-ta");
    expect(slugFrom("Logo", ["logo", "logo-2"])).toBe("logo-3");
    expect(slugFrom("Логотип", [])).toBe("service");
  });
});

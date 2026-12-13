import { mockFetch, renderWith, router } from "./utils";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usd } from "@/components/admin/kit";
import { OrderTable } from "@/features/admin/order-table";
import { QuickPrice } from "@/features/admin/price-editor";
import type { OrderSummary } from "@/types/api";

const order: OrderSummary = {
  id: 7, order_number: "VM-2026-00007", title: "Print documents", status: "SUBMITTED", is_custom: false, service_name: null, currency: "UZS",
  total_minor: 2_000_000, deposit_minor: 0, paid_minor: 1_000_000, remaining_minor: 1_000_000, payment_status: "DEPOSIT_PAID", deadline: null,
  created_at: new Date().toISOString(), updated_at: new Date().toISOString(), customer_email: "ali@example.com", is_local: true, handover_method: "PICKUP", handover_status: null,
};

describe("admin kit", () => {
  it("formats USD without long zero tails", () => {
    expect(usd("0.0000")).toBe("$0");
    expect(usd("0.0120")).toBe("$0.012");
    expect(usd(12.4)).toBe("$12.40");
  });

  it("order table shows title, local badge and payment progress, and opens the order", () => {
    renderWith(<OrderTable items={[order]} />);
    expect(screen.getByText("Print documents")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getAllByText(/Local/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("ali@example.com"));
    expect(router.push).toHaveBeenCalledWith("/admin/orders/7");
  });

  it("quick price edit saves only the amount", async () => {
    const calls: { url: string; body: unknown }[] = [];
    mockFetch((url, init) => { calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null }); return { body: {} }; });
    const pricing = { pricing_type: "FIXED" as const, currency: "UZS", base_price_minor: 15_000_000, unit_label: {}, min_quantity: 1, max_quantity: 1, tiers: [], addons: [], deposit_type: "PERCENT", deposit_value: 30 };
    renderWith(<QuickPrice id={3} pricing={pricing} onSaved={() => undefined} onOpenFull={() => undefined} />);
    fireEvent.click(screen.getByRole("button"));
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "180000" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(calls.some((c) => c.url.includes("/admin/pricing/3"))).toBe(true));
    const put = calls.find((c) => c.url.includes("/admin/pricing/3"))!;
    expect((put.body as { base_price_minor: number; deposit_value: number }).base_price_minor).toBe(18_000_000);
    expect((put.body as { deposit_value: number }).deposit_value).toBe(30);
  });
});

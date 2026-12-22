import { mockFetch, renderWith, router } from "./utils";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TelegramLogin } from "@/features/auth/telegram-login";

let available = true;
let polls = 0;
let confirmAfter = 2;
let calls: string[];

beforeEach(() => {
  available = true; polls = 0; confirmAfter = 2; calls = [];
  router.push.mockClear();
  vi.spyOn(window, "open").mockImplementation(() => null);
  mockFetch((url, init) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url.includes("/auth/telegram/available")) return { body: { available } };
    if (url.includes("/auth/telegram/start")) return { body: { url: "https://t.me/vemora_bot?start=login_abc", poll_token: "p".repeat(40), expires_in: 600 } };
    if (url.includes("/auth/telegram/poll")) { polls += 1; return { body: { status: polls >= confirmAfter ? "ok" : "pending" } }; }
    if (url.includes("/auth/me")) return { body: { user: { id: 1, email: "tg1@telegram.invalid", telegram_only: true, is_staff: false } } };
    return { body: {} };
  });
});

describe("Telegram login", () => {
  it("is hidden when the server has no bot", async () => {
    available = false;
    renderWith(<TelegramLogin next="/dashboard" />);
    await waitFor(() => expect(calls).toContain("GET /api/v1/auth/telegram/available"));
    expect(screen.queryByRole("button", { name: /Telegram/ })).not.toBeInTheDocument();
  });

  it("opens the bot, waits for the confirmation and signs in", async () => {
    renderWith(<TelegramLogin next="/orders/new" />);
    fireEvent.click(await screen.findByRole("button", { name: /Telegram/ }));
    await waitFor(() => expect(window.open).toHaveBeenCalledWith("https://t.me/vemora_bot?start=login_abc", "_blank", "noopener"));
    // a fallback link in case the browser blocked the new tab
    expect(screen.getByRole("link", { name: /Telegram/ })).toHaveAttribute("href", "https://t.me/vemora_bot?start=login_abc");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/orders/new"), { timeout: 8000 });
    expect(polls).toBe(2);
  }, 15000);
});

import { mockFetch, renderWith, router } from "./utils";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { appLink, loadPending, savePending, TelegramLogin } from "@/features/auth/telegram-login";

let available = true;
let polls = 0;
let confirmAfter = 2;
let calls: string[];

beforeEach(() => {
  available = true; polls = 0; confirmAfter = 2; calls = [];
  router.push.mockClear();
  localStorage.clear();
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

  it("turns the bot link into an app link only for a real t.me start link", () => {
    expect(appLink("https://t.me/vemora_bot?start=login_abc-1")).toBe("tg://resolve?domain=vemora_bot&start=login_abc-1");
    expect(appLink("https://evil.example/vemora_bot?start=x")).toBeNull();
    expect(appLink("https://t.me/vemora_bot?start=a&x=1")).toBeNull();
  });

  it("keeps a pending login only while it is valid and only with a local return path", () => {
    savePending({ url: "https://t.me/b?start=x", poll_token: "t", until: Date.now() + 60_000, next: "/dashboard" });
    expect(loadPending()?.next).toBe("/dashboard");
    expect(loadPending(Date.now() + 120_000)).toBeNull();
    savePending({ url: "https://t.me/b?start=x", poll_token: "t", until: Date.now() + 60_000, next: "//evil.example" });
    expect(loadPending()).toBeNull();
  });

  it("carries on after the phone reloaded the page while Telegram was open", async () => {
    confirmAfter = 1;
    savePending({ url: "https://t.me/vemora_bot?start=login_abc", poll_token: "p".repeat(40), until: Date.now() + 300_000, next: "/dashboard/orders" });
    renderWith(<TelegramLogin next="/dashboard" />);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/dashboard/orders"), { timeout: 8000 });
    expect(calls).not.toContain("POST /api/v1/auth/telegram/start");
    expect(localStorage.getItem("vemora_tg_login")).toBeNull();
  }, 15000);

  it("on a phone links straight to the Telegram app instead of a new tab", async () => {
    confirmAfter = 99;
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)");
    renderWith(<TelegramLogin next="/dashboard" />);
    fireEvent.click(await screen.findByRole("button", { name: /Telegram/ }));
    await waitFor(() => expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toContain("tg://resolve?domain=vemora_bot&start=login_abc"));
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toContain("https://t.me/vemora_bot?start=login_abc");  // "did not open?" fallback
    expect(window.open).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

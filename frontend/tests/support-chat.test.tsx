import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockFetch, renderWith } from "./utils";
import { ContactPageView } from "@/features/contact-page";
import en from "@/lib/i18n/en";

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("contact page AI helper", () => {
  it("answers platform questions with service cards and hands off to the team", async () => {
    const bodies: Record<string, unknown>[] = [];
    mockFetch((url, init) => {
      if (url.includes("/support/chat")) {
        const b = JSON.parse(String(init?.body)); bodies.push(b);
        if (b.message.includes("2x")) return { body: { reply: "Sorry, platform only", on_topic: false, services: [], links: [], handoff: false, ai_available: true } };
        return { body: { reply: "A logo starts from 400 000 UZS.", on_topic: true, services: [{ slug: "logo-design", name: "Logo design", mode: "ONLINE", price: { type: "STARTING_FROM", label: "400 000 UZS" } }], links: ["/services"], handoff: true, ai_available: true } };
      }
      return { status: 404, body: { error: { code: "NOT_FOUND", message: "x" } } };
    });
    renderWith(<ContactPageView variant="chat" />);
    expect(screen.getByText(en.ct.aiHello)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: en.ct.quick[2]! }));
    expect(await screen.findByText("A logo starts from 400 000 UZS.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Logo design/ })).toHaveAttribute("href", "/services/logo-design");
    expect(screen.getByRole("link", { name: /Services/ })).toHaveAttribute("href", "/services");
    await userEvent.type(screen.getByLabelText(en.ct.aiPh), "2x+5=17{Enter}");
    expect(await screen.findByText("Sorry, platform only")).toBeInTheDocument();
    expect(bodies[1]!.history).toEqual([{ role: "user", content: en.ct.quick[2] }, { role: "assistant", content: "A logo starts from 400 000 UZS." }]);
    // hand-off: the team tab opens with the question already in the message
    await userEvent.click(screen.getAllByRole("button", { name: en.ct.toTeam })[0]!);
    await waitFor(() => expect(screen.getByRole("tab", { name: new RegExp(en.ct.teamTab) })).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByLabelText(en.pages.message)).toHaveValue("2x+5=17");
  });
});

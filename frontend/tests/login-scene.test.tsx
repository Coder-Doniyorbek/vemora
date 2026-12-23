import { renderWith } from "./utils";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authSignal, LoginScene } from "@/features/auth/login-scene";
import { paintScreen, type ScreenState } from "@/features/auth/retro-screen";
import en from "@/lib/i18n/en";
import ru from "@/lib/i18n/ru";
import uz from "@/lib/i18n/uz";

const stage = { typing: vi.fn(), result: vi.fn(), dispose: vi.fn() };
const createStage = vi.fn();
vi.mock("@/features/auth/retro-scene", () => ({ createStage: (o: unknown) => createStage(o) }));

const form = <LoginScene><input type="email" aria-label="e" /><input type="password" aria-label="p" /></LoginScene>;

describe("login scene", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createStage.mockResolvedValue(stage);
    window.matchMedia ??= (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  });

  it("tells the computer only how many characters were typed, passes on the result, and cleans up", async () => {
    const { container, unmount } = renderWith(form);
    await waitFor(() => expect(createStage).toHaveBeenCalledOnce());
    await act(async () => {}); // the scene is handed over once its files are in
    fireEvent.input(screen.getByLabelText("p"), { target: { value: "s3cret" } });
    expect(stage.typing).toHaveBeenLastCalledWith(6);
    act(() => authSignal("fail"));
    expect(stage.result).toHaveBeenLastCalledWith("fail");
    act(() => authSignal("ok"));
    expect(stage.result).toHaveBeenLastCalledWith("ok");
    expect(container.querySelector(".dv-room")!.getAttribute("data-state")).toBe("ok");
    expect(container.textContent).not.toContain("s3cret");
    unmount();
    expect(stage.dispose).toHaveBeenCalledOnce();
  });

  it("keeps the form working when the browser has no WebGL", async () => {
    createStage.mockRejectedValue(new Error("no WebGL"));
    renderWith(form);
    await waitFor(() => expect(createStage).toHaveBeenCalled());
    fireEvent.input(screen.getByLabelText("e"), { target: { value: "ali@example.com" } });
    act(() => authSignal("fail"));
    expect(screen.getByLabelText("e")).toHaveValue("ali@example.com");
  });

  it("writes the services and the sign-in result on the screen in every language", () => {
    for (const d of [en, uz, ru]) {
      const out: string[] = [];
      const g = new Proxy({}, { get: (_, k) => (k === "fillText" ? (s: string) => out.push(s) : k === "measureText" ? (s: string) => ({ width: s.length * 12 }) : () => (k === "createLinearGradient" || k === "createRadialGradient" ? { addColorStop() {} } : undefined)), set: () => true }) as CanvasRenderingContext2D;
      const state: ScreenState = { typed: 1, dots: 4, result: null, since: 0 };
      paintScreen(g, 13.5, d.auth.scene, state);
      expect(out).toContain(`> ${d.auth.scene.services[0]}`);
      expect(out).toContain("••••");
      paintScreen(g, 13.5, d.auth.scene, { ...state, result: "ok" });
      expect(out).toContain(d.auth.scene.welcome);
    }
  });
});

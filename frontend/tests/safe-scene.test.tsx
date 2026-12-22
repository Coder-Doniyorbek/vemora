import { renderWith } from "./utils";
import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { authSignal, dialAngle, SafeScene } from "@/features/auth/safe-scene";

describe("login safe", () => {
  it("turns the dial right three clicks, then left three", () => {
    expect([0, 1, 3, 4, 6].map(dialAngle)).toEqual([0, 33, 99, 66, 0]);
  });

  it("lights lamps from the fields and opens or shakes on the sign-in result", () => {
    const { container } = renderWith(<SafeScene><input type="email" aria-label="e" /><input type="password" aria-label="p" /></SafeScene>);
    const room = container.querySelector(".dv-room")!;
    const lamps = () => [...container.querySelectorAll(".sf-lamp")].map((l) => l.getAttribute("data-lit"));
    expect(lamps()).toEqual(["0", "0", "0"]);
    fireEvent.input(screen.getByLabelText("e"), { target: { value: "ali@example.com" } });
    fireEvent.input(screen.getByLabelText("p"), { target: { value: "abcd" } });
    expect(lamps()).toEqual(["1", "1", "0"]);
    expect((room as HTMLElement).style.getPropertyValue("--sf-dial")).toBe("66deg");
    act(() => authSignal("fail"));
    expect(room.getAttribute("data-state")).toBe("fail");
    act(() => authSignal("ok"));
    expect(room.getAttribute("data-state")).toBe("open");
    expect(lamps()[2]).toBe("1");
  });
});

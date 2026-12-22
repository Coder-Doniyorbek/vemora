import { renderWith } from "./utils";
import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { authSignal, BootScene, progress } from "@/features/auth/boot-scene";

describe("login boot screen", () => {
  it("fills the loading bar as the form is filled in", () => {
    expect(progress(false, false, false, false)).toBe(0);
    expect(progress(false, true, false, false)).toBe(15);
    expect(progress(true, true, true, false)).toBe(90);
    expect(progress(false, false, false, true)).toBe(100);
  });

  it("echoes the email, shows the password only as dots, and reacts to the sign-in result", () => {
    const { container } = renderWith(<BootScene><input type="email" aria-label="e" /><input type="password" aria-label="p" /></BootScene>);
    const room = container.querySelector(".dv-room")!;
    fireEvent.input(screen.getByLabelText("e"), { target: { value: "ali@example.com" } });
    fireEvent.input(screen.getByLabelText("p"), { target: { value: "s3cret" } });
    expect(room.textContent).toContain("ali@example.com");
    expect(room.textContent).toContain("••••••");
    expect(room.textContent).not.toContain("s3cret");
    expect(room.textContent).toContain("90%");
    act(() => authSignal("fail"));
    expect(room.getAttribute("data-state")).toBe("fail");
    act(() => authSignal("ok"));
    expect(room.getAttribute("data-state")).toBe("ok");
    expect(room.textContent).toContain("100%");
  });
});

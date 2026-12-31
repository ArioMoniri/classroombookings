/** src/test/setup.ts: a click waits until the control takes clicks, and still fails on one that never does. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

it("waits for a menu entry that takes clicks a moment later", async () => {
  const pressed = vi.fn();
  render(
    <div data-testid="menu" style={{ pointerEvents: "none" }}>
      <button type="button" onClick={pressed}>
        Kaldır
      </button>
    </div>,
  );
  setTimeout(() => (screen.getByTestId("menu").style.pointerEvents = "auto"), 120);
  await userEvent.setup().click(screen.getByRole("button"));
  expect(pressed).toHaveBeenCalledTimes(1);
});

it("fails on a control that never takes clicks", async () => {
  render(
    <button type="button" style={{ pointerEvents: "none" }}>
      Kapalı
    </button>,
  );
  await expect(userEvent.setup().click(screen.getByRole("button"))).rejects.toThrow("pointer-events: none");
});

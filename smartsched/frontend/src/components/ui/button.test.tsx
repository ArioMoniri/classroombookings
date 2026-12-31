// Flow-loop R5 #114: a button that goes `disabled` while its request runs drops keyboard focus to <body> (Chromium
// blurs a focused element that becomes disabled) and says nothing to assistive tech. `busy` is the shared primitive
// the screens adopt instead of `disabled={isPending}`.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { busyProps } from "@/components/ui/busy-label";
import { Button } from "@/components/ui/button";

describe("Button busy (flow-loop R5 #114)", () => {
  it("idle: no busy or disabled attributes", () => {
    render(<Button>Kaydet</Button>);
    const b = screen.getByRole("button", { name: "Kaydet" });
    expect(b).not.toHaveAttribute("aria-busy");
    expect(b).not.toHaveAttribute("aria-disabled");
    expect(b).not.toBeDisabled();
    expect(b).not.toHaveAttribute("data-busy");
  });

  it("busy: aria-busy + aria-disabled, never the disabled attribute, so a focused button keeps focus", () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick} data-testid="save">Kaydet</Button>);
    const b = screen.getByTestId("save");
    b.focus();
    expect(document.activeElement).toBe(b);
    rerender(<Button busy onClick={onClick} data-testid="save">Kaydet</Button>);
    expect(b).toHaveAttribute("aria-busy", "true");
    expect(b).toHaveAttribute("aria-disabled", "true");
    expect(b).toHaveAttribute("data-busy");
    expect(b).not.toBeDisabled();
    expect(document.activeElement).toBe(b);
  });

  it("busy ignores clicks and Enter / Space", async () => {
    const onClick = vi.fn();
    render(<Button busy onClick={onClick}>Kaydet</Button>);
    const b = screen.getByRole("button", { name: "Kaydet" });
    await userEvent.click(b);
    b.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("busy wins over disabled: still focusable (the request runs; the control may be disabled for other reasons)", () => {
    render(<Button busy disabled>Kaydet</Button>);
    const b = screen.getByRole("button", { name: "Kaydet" });
    expect(b).not.toBeDisabled();
    expect(b).toHaveAttribute("aria-disabled", "true");
    expect(b).toHaveAttribute("aria-busy", "true");
  });

  it("plain disabled keeps the native attribute (no request running, nothing to keep focus for)", () => {
    render(<Button disabled>Kaydet</Button>);
    expect(screen.getByRole("button", { name: "Kaydet" })).toBeDisabled();
  });

  it("the busy style is on the aria state, not the native attribute, and reads as work in progress", () => {
    render(<Button busy>Kaydet</Button>);
    const b = screen.getByRole("button", { name: "Kaydet" });
    expect(b).toHaveClass("aria-disabled:opacity-45", "aria-busy:cursor-progress");
  });

  it("busyProps() is the same primitive: it spreads to the busy prop", async () => {
    const onClick = vi.fn();
    render(<Button {...busyProps(true)} onClick={onClick}>Kaydet</Button>);
    const b = screen.getByRole("button", { name: "Kaydet" });
    expect(b).toHaveAttribute("aria-busy", "true");
    expect(b).toHaveAttribute("aria-disabled", "true");
    expect(b).not.toBeDisabled();
    await userEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
    expect(busyProps(false, true)).toEqual({ busy: false, disabled: true });
    expect(busyProps(false)).toEqual({ busy: false, disabled: false });
  });

  it("bare variant carries busy too (grid cells and rows that save in place)", () => {
    render(<Button variant="bare" busy>Hücre</Button>);
    const b = screen.getByRole("button", { name: "Hücre" });
    expect(b).toHaveAttribute("aria-busy", "true");
    expect(b).not.toBeDisabled();
  });
});

/** FLT R3 #59: a `once` Alert is a live region on mount only; the same text is never re-announced on a refetch. */
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Alert, ONCE_WINDOW_MS } from "@/components/ui/alert";

describe("#59 Alert once", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it("starts polite, turns aria-live=off after the announcement window and keeps role=status", () => {
    const { rerender } = render(<Alert tone="warning" once data-testid="a">Bu hafta için yayımlanmış ders programı yok</Alert>);
    const el = screen.getByTestId("a");
    expect(el).toHaveAttribute("role", "status");
    expect(el).toHaveAttribute("aria-live", "polite");
    act(() => vi.advanceTimersByTime(ONCE_WINDOW_MS + 1));
    expect(el).toHaveAttribute("aria-live", "off");
    rerender(<Alert tone="warning" once data-testid="a">Bu hafta için yayımlanmış ders programı yok</Alert>);
    expect(screen.getByTestId("a")).toHaveAttribute("aria-live", "off");
  });
  it("without once the default stays (polite for warnings, assertive for errors)", () => {
    render(<><Alert tone="warning" data-testid="w">w</Alert><Alert tone="error" data-testid="e">e</Alert></>);
    act(() => vi.advanceTimersByTime(ONCE_WINDOW_MS + 1));
    expect(screen.getByTestId("w")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByTestId("e")).toHaveAttribute("aria-live", "assertive");
  });
});

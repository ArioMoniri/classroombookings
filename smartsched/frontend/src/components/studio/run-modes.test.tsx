/** The run-mode switches write the draft params `app/services/studio.py` passes to the solver; a switch back at its
 * default clears the param again. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useReducer } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const ctx = vi.hoisted(() => ({ params: {} as Record<string, unknown>, rerender: () => {} }));
vi.mock("./studio-context", () => ({
  useStudio: () => ({
    local: { params: ctx.params },
    dispatch: (a: { type: string; params: Record<string, unknown> }) => {
      ctx.params = { ...ctx.params, ...a.params };
      ctx.rerender();
    },
  }),
}));

import { RunModes } from "./run-modes";

function Root() {
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  // eslint-disable-next-line react-hooks/immutability -- the mocked studio context re-renders through this
  ctx.rerender = rerender;
  return <RunModes />;
}

beforeEach(() => {
  ctx.params = {};
});

describe("studio run modes", () => {
  it("shows the bridge's defaults and stores only what differs", async () => {
    const user = userEvent.setup();
    render(
      <I18nProvider initialLocale="en">
        <Root />
      </I18nProvider>,
    );
    for (const k of ["trust_locked_rooms", "fixed_conflicts_as_warnings", "best_effort"]) expect(screen.getByTestId(`mode-${k}`)).toBeChecked();
    expect(screen.getByRole("radio", { name: "Keep" })).toBeChecked();

    await user.click(screen.getByTestId("mode-best_effort"));
    expect(ctx.params).toEqual({ best_effort: false });
    await user.click(screen.getByRole("radio", { name: "Prefer" }));
    expect(ctx.params).toEqual({ best_effort: false, definitive_rooms: "prefer" });
    expect(screen.getByText(/otherwise it may move/)).toBeInTheDocument();

    await user.click(screen.getByTestId("mode-best_effort"));
    await user.click(screen.getByRole("radio", { name: "Keep" }));
    expect(ctx.params).toEqual({ best_effort: null, definitive_rooms: null });
  });
});

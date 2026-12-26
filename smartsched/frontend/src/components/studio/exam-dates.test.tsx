/** Exam date choice: only in an exam draft, off by default, and never a period that ends before it starts. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useReducer } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const ctx = vi.hoisted(() => ({ kind: "EXAM", params: {} as Record<string, unknown>, rerender: () => {} }));
vi.mock("./studio-context", () => ({
  useStudio: () => ({
    kind: ctx.kind,
    local: { params: ctx.params },
    dispatch: (a: { params: Record<string, unknown> }) => {
      ctx.params = { ...ctx.params, ...a.params };
      ctx.rerender();
    },
  }),
}));

import { ExamDates } from "./exam-dates";

function Root() {
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  // eslint-disable-next-line react-hooks/immutability -- the mocked studio context re-renders through this
  ctx.rerender = rerender;
  return <ExamDates />;
}
const show = () =>
  render(
    <I18nProvider initialLocale="en">
      <Root />
    </I18nProvider>,
  );

beforeEach(() => {
  ctx.kind = "EXAM";
  ctx.params = {};
});

describe("exam date choice", () => {
  it("is not offered for classes", () => {
    ctx.kind = "COURSE";
    show();
    expect(screen.queryByTestId("exam-dates")).toBeNull();
  });

  it("is off by default; on, it asks for the period of the exams without a date", async () => {
    const user = userEvent.setup();
    show();
    expect(screen.getByTestId("schedule-exam-dates")).not.toBeChecked();
    expect(screen.queryByLabelText("First exam day")).toBeNull();
    await user.click(screen.getByTestId("schedule-exam-dates"));
    expect(ctx.params).toEqual({ schedule_exam_dates: true });
    await user.click(screen.getByTestId("schedule-exam-dates"));
    expect(ctx.params.schedule_exam_dates).toBeNull();
  });

  it("moves the last day along when the first day passes it", async () => {
    const user = userEvent.setup();
    ctx.params = { schedule_exam_dates: true, exam_window_end: "2026-06-05" };
    show();
    const first = screen.getByLabelText("First exam day");
    await user.type(first, "2026-06-15{Enter}");
    await user.tab();
    expect(ctx.params).toEqual({ schedule_exam_dates: true, exam_window_start: "2026-06-15", exam_window_end: "2026-06-15" });
  });
});

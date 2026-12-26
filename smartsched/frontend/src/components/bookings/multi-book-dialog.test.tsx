/** L1959: a week without a published timetable. The server asks once, the next press answers with confirm_unpublished. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { crbs } from "@/lib/api/crbs";
import { HttpError } from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n/provider";
import type { DateFormatter } from "./date-format";
import { MultiBookDialog } from "./multi-book-dialog";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/crbs", async (orig) => ({ ...(await orig<typeof import("@/lib/api/crbs")>()), useCrbsMe: () => ({ data: { id: 1, permissions: ["book_single.create"] } }), useDepartments: () => ({ data: [] }), useBookingUsers: () => ({ data: [] }) }));

const ASK = "Bu dönemin ders programı henüz yayımlanmadı.";
const refusal = () => new HttpError(409, "The timetable is not published.", { code: "timetable_unpublished", message: "The timetable is not published.", confirm_field: "confirm_unpublished", message_tr: ASK, message_en: "The timetable is not published." });
const fmt = { short: (d: string) => d, weekday: (d: string) => d } as unknown as DateFormatter;
const slot = (mbs_id: number, period_id: number) => ({ mbs_id, date: "2027-02-04", period_id, period_name: `P${period_id}`, room_id: 1, room_name: "A 101", status: "free" });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(crbs.bookings, "select").mockResolvedValue({ id: 7, term_id: 2, can_book_single: true, can_book_recur: false, slots: [slot(1, 3), slot(2, 4)] } as never);
  vi.spyOn(crbs.bookings, "dropSelection").mockResolvedValue(undefined as never);
  vi.spyOn(crbs.bookings, "multiDryRun").mockResolvedValue({ dry_run: true, problems: [], would_create: 2 });
});

function show() {
  const onBooked = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <MultiBookDialog open onOpenChange={() => undefined} slotKeys={["2027-02-04|3|1", "2027-02-04|4|1"]} termId={2} fmt={fmt} onBooked={onBooked} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return onBooked;
}

describe("MultiBookDialog in an unpublished week", () => {
  it("asks first and books only after the second press", async () => {
    const create = vi.spyOn(crbs.bookings, "multiCreate").mockRejectedValueOnce(refusal()).mockResolvedValue({ created: [{}, {}] });
    const onBooked = show();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("multi-check"));
    await user.click(await screen.findByTestId("multi-confirm"));
    expect(await screen.findByTestId("multi-unpublished")).toHaveTextContent(ASK);
    expect(create.mock.calls[0]![3]).toBe(false);
    expect(onBooked).not.toHaveBeenCalled();
    expect(screen.getByTestId("multi-confirm")).toHaveTextContent("Yine de 2 rezervasyonu yap");
    await user.click(screen.getByTestId("multi-confirm"));
    await waitFor(() => expect(onBooked).toHaveBeenCalled());
    expect(create.mock.calls[1]![3]).toBe(true);
  });

  it("asks again after the selection changed", async () => {
    const create = vi.spyOn(crbs.bookings, "multiCreate").mockRejectedValue(refusal());
    show();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("multi-check"));
    await user.click(await screen.findByTestId("multi-confirm"));
    await screen.findByTestId("multi-unpublished");
    await user.click(screen.getByTestId("multi-include-2"));
    expect(screen.queryByTestId("multi-unpublished")).toBeNull();
    await user.click(screen.getByTestId("multi-check"));
    await user.click(await screen.findByTestId("multi-confirm"));
    await screen.findByTestId("multi-unpublished");
    expect(create.mock.calls.map((c) => c[3])).toEqual([false, false]);
  });
});

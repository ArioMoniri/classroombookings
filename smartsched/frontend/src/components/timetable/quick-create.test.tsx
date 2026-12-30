/**
 * ROADMAP L2640: a dragged span of several lessons is one submission (a selection), so the server measures its whole
 * length against the shortest booking; a refusal reads in the user's language.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n/provider";
import type { CalendarModel } from "./model/index-model";

const calls = vi.hoisted(() => ({ list: [] as string[], fail: null as unknown }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/calendar", async (orig) => {
  const mod = await orig<typeof import("@/lib/api/calendar")>();
  return {
    ...mod,
    calendarApi: {
      ...mod.calendarApi,
      bookingPeriods: async () => [1, 2, 3].map((n) => ({ id: 100 + n, start_period: n, end_period: n })),
      createBooking: async (b: { period_id: number }) => {
        calls.list.push(`single ${b.period_id}`);
        if (calls.fail) throw calls.fail;
        return {};
      },
      createRecurring: async (b: { period_id: number }) => void calls.list.push(`recurring ${b.period_id}`),
    },
  };
});
vi.mock("@/lib/api/crbs", async (orig) => {
  const mod = await orig<typeof import("@/lib/api/crbs")>();
  return {
    ...mod,
    crbs: {
      ...mod.crbs,
      bookings: {
        ...mod.crbs.bookings,
        select: async (slots: { period_id: number }[]) => {
          calls.list.push(`select ${slots.map((s) => s.period_id).join(",")}`);
          return { id: 7, slots: slots.map((s) => ({ mbs_id: s.period_id })) };
        },
        multiCreate: async (id: number, kind: string, slots: unknown[]) => {
          calls.list.push(`create ${id} ${kind} ${slots.length}`);
          if (calls.fail) throw calls.fail;
          return {};
        },
        dropSelection: async (id: number) => void calls.list.push(`drop ${id}`),
      },
    },
  };
});

import { QuickCreate, type CreateRequest } from "./quick-create";

const model = {
  index: { run: { id: 1, term_id: 3 }, weeks: [{ index: 1, start_date: "2026-02-16", end_date: "2026-02-22" }] },
  unplaced: [],
  events: [],
  roomById: new Map([[5, { id: 5, name: "A 101", capacity: 40 }]]),
  allMask: 1,
  byRoomDay: new Map(),
  blocksByRoomDay: new Map(),
  bookingsByRoomDay: new Map(),
  closed: new Map(),
  closedByDay: [0, 0, 0, 0, 0, 0, 0, 0],
} as unknown as CalendarModel;
const drag = (ep: number) => ({ column: { day: 2 }, room: 5, sp: 1, ep, anchor: { x: 0, y: 0 }, defaultTab: "booking" }) as unknown as CreateRequest;

async function book(ep: number) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <QuickCreate model={model} req={drag(ep)} week={1} onClose={() => undefined} onMoveHere={async () => true} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  const button = await screen.findByTestId("booking-create");
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}

describe("quick create", () => {
  beforeEach(() => {
    calls.list = [];
    calls.fail = null;
    vi.mocked(toast.error).mockClear();
  });

  it("sends one lesson as a booking", async () => {
    await book(1);
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(calls.list).toEqual(["single 101"]);
  });

  it("keeps the span together and shows the refusal in Turkish", async () => {
    calls.fail = new HttpError(409, "the shortest booking is 4 periods in a row", {
      detail: { code: "min_length", message: "the shortest booking is 4 periods in a row", message_tr: "En kısa rezervasyon art arda 4 ders saati. Daha uzun bir süre seçin." },
    });
    await book(3);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(calls.list).toEqual(["select 101,102,103", "create 7 single 3", "drop 7"]);
    expect(vi.mocked(toast.error).mock.calls[0]![0]).toContain("art arda 4 ders saati");
  });
});

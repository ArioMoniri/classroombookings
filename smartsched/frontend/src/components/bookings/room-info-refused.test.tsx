/** #152: the room sheet on a day the grid refuses (outside the term): it says why instead of leaving its day out and
 *  claiming that no other room is free. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { dateFormatter } from "./date-format";
import { RoomInfoSheet } from "./room-info-sheet";

const room = { id: 5, name: "A 101", code: "A101", capacity: 40, tags: [], fields: [] };
const refusal = { detail: { code: "calendar", message: "outside", message_tr: "28.12.2026 tarihi Güz 2026-27 döneminin dışında.", message_en: "28.12.2026 is outside the term." } };

// the server says the page's language here (app/layout.tsx); the provider keeps it
beforeEach(() => void (document.documentElement.lang = "tr"));
afterEach(() => {
  document.documentElement.lang = "";
  vi.unstubAllGlobals();
});

describe("RoomInfoSheet on a day outside the term", () => {
  it("shows the refusal once and no 'no other room is free'", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const p = new URL(String(url), "http://localhost").pathname;
      const refused = p.endsWith("/bookings/grid");
      const body = refused ? refusal : p.endsWith("/bookings/rooms/5") ? room : p.endsWith("/bookings/rooms") ? [room] : p.endsWith("/bookings/dates") ? { term_id: 2, today: "2026-12-26", weeks: [], dates: [] } : p.endsWith("/bookings/context") ? { sessions: [], current_term_id: 2, room_groups: [], display: { type: "day", columns: "periods", use_room_groups: false }, date_patterns: {}, permissions: [], limits: {}, active_bookings: 0 } : [];
      return new Response(JSON.stringify(body), { status: refused ? 409 : 200, headers: { "Content-Type": "application/json" } });
    }));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <RoomInfoSheet roomId={5} onOpenChange={() => undefined} context={{ date: "2026-12-28", termId: 2 }} fmt={dateFormatter(undefined, "tr")} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByTestId("room-day-refused")).toHaveTextContent("28.12.2026 tarihi Güz 2026-27 döneminin dışında.");
    expect(screen.queryByTestId("alt-empty")).toBeNull();
  });
});

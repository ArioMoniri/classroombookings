/** FLT round 13: #317 (reasons and states of the audit log in words), #321 (tab bar), #322 (date field), #323 (subject search). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { translate, type Locale, type MessageKey } from "@/lib/i18n";
import { I18nProvider } from "@/lib/i18n/provider";
import { auditReason, bookingTail, codedValue } from "./audit/audit-model";
import { cancelReasonText } from "./bookings/cancel-reason";
import { SubjectPicker } from "./timetable/capsule-toolbar";

vi.mock("next/navigation", () => ({ usePathname: () => "/bookings", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
import { TabBar } from "./shell/tab-bar";

const say = (l: Locale) => (k: MessageKey, v?: Record<string, string | number>) => translate(l, k, v);
afterEach(() => vi.unstubAllGlobals());

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">{ui}</I18nProvider>
    </QueryClientProvider>,
  );

describe("#317: the audit log speaks the reader's language", () => {
  it.each([
    ["the slot was given to another request", "Aynı saat başka bir talebe verildi", "The slot was given to another request"],
    ["Aynı saat başka bir talebe verildi / the slot was given to another request", "Aynı saat başka bir talebe verildi", "The slot was given to another request"],
    ["Onaydan önce doldu / the slot was taken before approval", "Onaydan önce doldu", "Taken before it was approved"],
    ["closed: holiday Ramazan Bayramı", "Kapalı gün: Ramazan Bayramı", "Closed day: Ramazan Bayramı"],
    ["outside the dates of term 2026-GUZ (21.09.2026-27.12.2026)", "Dönem tarihlerinin dışında (21.09.2026-27.12.2026)", "Outside the dates of the term (21.09.2026-27.12.2026)"],
  ])("%s", (stored, tr, en) => {
    expect([auditReason(stored, say("tr")), auditReason(stored, say("en"))]).toEqual([tr, en]);
    expect(cancelReasonText(stored, say("tr") as never)).toBe(tr);
  });

  it("leaves a person's words alone", () => {
    expect(auditReason("Bakım / tadilat", say("tr"))).toBe("Bakım / tadilat");
  });

  it("names states and coded reasons, and no other field's value", () => {
    const t = say("tr");
    expect(["BOOKED", "CANCELLED", "PENDING", "REJECTED"].map((v) => codedValue("status", v, t))).toEqual(["Rezerve", "İptal edildi", "Bekliyor", "Reddedildi"]);
    expect(codedValue("reason_code", "slot_taken", t)).toBe("Aynı saat başka bir talebe verildi");
    expect(codedValue("notes", "BOOKED", t)).toBeNull();
  });

  it("names room, day and period of a booking's row", () => {
    const e = { entity_type: "booking", entity_id: "7", before: { room_id: 3, date: "2027-02-08", period_id: 2 }, after: { status: "CANCELLED" }, refs: { room_id: { "3": "A 206" }, period_id: { "2": "P3" } } };
    expect(bookingTail(e as never, () => "08.02.2027")).toBe("A 206 · 08.02.2027 · P3 · #7");
    expect(bookingTail({ ...e, refs: {} } as never, () => "x")).toBeNull();
  });
});

it("#321: the tab bar shows no tab that changes when the account's classes are known", async () => {
  let answer: (r: Response) => void = () => {};
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(url, "http://localhost").pathname;
      if (path === "/api/v1/auth/me") return Promise.resolve(json({ id: 7, email: "a@example.test", full_name: "A. T.", role: "TEACHER", permissions: ["book_single.create", "book_recur.create", "room.view"] }));
      if (path === "/api/v1/me/classes/week") return new Promise<Response>((done) => (answer = done));
      if (path === "/api/v1/terms") return Promise.resolve(json([]));
      return Promise.resolve(json({ detail: "not in this test" }, 404));
    }),
  );
  wrap(<TabBar />);
  await screen.findByTestId("tab-nav-reserve");
  expect(await screen.findByTestId("tab-pending")).toBeInTheDocument();
  expect(screen.queryByTestId("tab-nav-my-classes")).toBeNull();
  expect(screen.queryByTestId("tab-nav-bookings")).toBeNull();
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/me/classes/week"), expect.anything()));
  answer(json({ linked: false, classes: [] }));
  expect(await screen.findByTestId("tab-nav-bookings")).toHaveAttribute("aria-current");
  expect(screen.queryByTestId("tab-pending")).toBeNull();
});


it("#323: a subject search without a match says what it searches", async () => {
  const user = userEvent.setup();
  wrap(<SubjectPicker model={{ events: [], rooms: [] } as never} subject={null} onSubject={() => {}} />);
  await user.click(screen.getByTestId("subject-picker"));
  await user.type(await screen.findByRole("textbox"), "MAT 112");
  expect(screen.getByTestId("subject-none")).toHaveTextContent("“MAT 112” bulunamadı. Derslik, öğretim elemanı ya da program adıyla arayın");
});

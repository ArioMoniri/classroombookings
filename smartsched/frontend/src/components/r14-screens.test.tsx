/** Round 14 (administrator, academician, naive user): the smaller findings, one test each. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crbs, type AdminRoom } from "@/lib/api/crbs";
import { wave1 } from "@/lib/api/wave1";
import type { Diagnosis } from "@/lib/api/schemas";
import { I18nProvider } from "@/lib/i18n/provider";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("tab=rooms"), useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/lib/permissions", async (orig) => ({ ...(await orig<typeof import("@/lib/permissions")>()), usePermissions: () => ({ loading: false, can: () => true, canAll: () => true }) }));

import { toast } from "sonner";
import { RoomsAdmin } from "./admin/rooms-admin";
import { noteIn } from "./classes/notes-reading";
import { LearningHabits } from "./learning/learning-habits";
import { MyRequests } from "./moderation/moderation-console";
import { NotificationBell } from "./notifications/notification-bell";
import { ReviewPanel } from "./onboarding/review-panel";
import { MyStats } from "./profile/my-stats";
import { cardsBeyondList, reasonOf, UnplacedList } from "./runs/unplaced-list";
import type { RunTruth } from "./runs/run-truth";
import { AccountLocaleToggle } from "./shell/account-locale-toggle";
import { ReviewOut } from "@/lib/api/council";

const wrap = (ui: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">{ui}</I18nProvider>
    </QueryClientProvider>,
  );
const never = () => new Promise<never>(() => undefined);

beforeEach(() => vi.stubGlobal("fetch", vi.fn(never)));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("FL-R14-ADM-003 classes and exams without a place", () => {
  const truth = { unplaced_count: 3, unplaced_list: [{ id: 1, label: "MAT 101", request_ids: [11], weeks: null }, { id: 2, label: "FIZ 102", request_ids: [12], weeks: null }, { id: 3, label: "KIM 103", request_ids: [], weeks: null }] } as unknown as RunTruth;
  const finding = (id: string, event: number, over: Partial<Diagnosis> = {}): Diagnosis => ({ id, event_ids: [event], event_labels: [], constraint_kinds: [], message: "x", suggestions: [], severity: "high", code: "no_room", ...over });
  const found = [
    finding("0", 11, { text: { tr: "Uygun derslik yok: 51 öğrenci, en büyük boş derslik 40.", en: "x" }, suggestions: [{ id: "s0", index: 0, text: "Dersliği boşaltın", action: "release_room", applicable: true, params: {} }] }),
    finding("1", 2, { code: "bad_time", text: { tr: "İstenen saat dönemin dışında.", en: "x" } }),
    finding("2", 2, { code: "soft", severity: "low", text: { tr: "Küçük not.", en: "x" } }),
  ];
  const list = (onApply = vi.fn()) => {
    wrap(<UnplacedList truth={truth} diagnosis={found} termId={2} onApply={onApply} />);
    return { rows: screen.getAllByTestId("unplaced-row"), onApply };
  };

  it("every row says why, by request or event id", () => {
    list();
    const why = screen.getAllByTestId("unplaced-reason").map((x) => x.textContent);
    expect(why[0]).toContain("Uygun derslik yok");
    expect(why[1]).toContain("İstenen saat dönemin dışında");
    expect(why[2]).toBeTruthy();
  });

  it("a press opens the fix, or says there is none and where to go", () => {
    const { rows, onApply } = list();
    fireEvent.click(rows[0]!);
    expect(rows[0]).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByTestId("diagnosis-fix-option")).toHaveLength(1);
    fireEvent.click(screen.getByTestId("diagnosis-apply"));
    expect(onApply).toHaveBeenCalledWith(found[0], "s0");
    fireEvent.click(rows[1]!);
    expect(screen.getByTestId("unplaced-no-fix")).toBeInTheDocument();
    expect(screen.getAllByTestId("unplaced-open").map((a) => a.getAttribute("href"))).toEqual(["/requests?kind=meetings&id=11&term=2", "/requests?kind=meetings&id=12&term=2"]);
  });

  it("the fix may come from another finding of the same class", () => {
    const lock = finding("5", 12, { code: "locked_ineligible", text: { tr: "FIZ 102 kapalı bir dersliğe kilitli.", en: "x" }, suggestions: [{ id: "u0", index: 0, text: "Kilidi kaldırın", action: "unlock", applicable: true, params: {} }] });
    wrap(<UnplacedList truth={truth} diagnosis={[...found, lock]} onApply={vi.fn()} />);
    expect(screen.getAllByTestId("unplaced-reason")[1]).toHaveTextContent("İstenen saat dönemin dışında");
    fireEvent.click(screen.getAllByTestId("unplaced-row")[1]!);
    expect(screen.getByTestId("diagnosis-fix-option")).toBeInTheDocument();
    expect(screen.queryByTestId("unplaced-no-fix")).toBeNull();
  });

  it("a finding shown in the list has no second card", () => {
    expect(reasonOf(truth.unplaced_list[2]!, found)).toBeNull();
    const cards = { section: "input", codes: new Map([["no_room", [{ d: found[0]!, count: 1 }]], ["other", [{ d: finding("9", 99), count: 1 }]]]) } as never;
    expect([...cardsBeyondList(cards, truth.unplaced_list, found)!.codes.keys()]).toEqual(["other"]);
  });
});

it("FL-R14-ADM-005: a room row shows the exam seats, and says when there are none", async () => {
  const room = (id: number, exam_capacity: number) => ({ id, code: `R${id}`, display_name: `R ${id}`, capacity: 40, exam_capacity, is_bookable: true, room_group_id: null, building_code: "A", pos: id, fields: {} }) as unknown as AdminRoom;
  vi.spyOn(crbs.roomAdmin, "groups").mockResolvedValue([]);
  vi.spyOn(crbs.roomAdmin, "rooms").mockResolvedValue([room(1, 25), room(2, 0)]);
  wrap(<RoomsAdmin />);
  expect(await screen.findByTestId("room-title-R1")).toHaveTextContent(/sınav.*25|25.*sınav/i);
  expect(screen.getByTestId("room-title-R2")).toHaveTextContent("sınav kapasitesi yok");
});

it("FL-R14-ADM friction: an importer's note is read in one language", () => {
  const note = "Alternatif derslikler / room alternatives: A 101, A 102";
  expect(noteIn(note, "tr")).toBe("Alternatif derslikler: A 101, A 102");
  expect(noteIn(note, "en")).toBe("Room alternatives: A 101, A 102");
  expect(noteIn("Derslik dışı mekân (Spor salonu): derslik gerekmez / not a classroom, no room needed", "en")).toBe("Not a classroom (Spor salonu): no room needed");
  expect(noteIn("Kendi notum / my note", "tr")).toBe("Kendi notum / my note");
});

describe("FL-R14-ADM-008 only the pressed button says what it does", () => {
  const review = ReviewOut.parse({ job_id: 8, status: "REVIEW", blocking: 1, threshold: 0.8, plan: null, content: true, items: [{ id: "map:0", kind: "mapping", title: "Seats", blocking: true, decision: null, file_index: 0, confidence: 0.6, current: { field: "capacity" }, options: ["", "capacity"] }] });
  it("accept-all is busy with its gerund while the decisions are sent", async () => {
    const ui = (busy: boolean) => (
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="tr">
          <ReviewPanel review={review} busy={busy} onDecide={() => undefined} />
        </I18nProvider>
      </QueryClientProvider>
    );
    const { rerender } = render(ui(false));
    fireEvent.click(screen.getByTestId("review-accept-all"));
    rerender(ui(true));
    await waitFor(() => expect(screen.getByTestId("review-accept-all")).toHaveTextContent("Onaylanıyor…"));
    expect(screen.getByTestId("review-accept-all")).toHaveAttribute("aria-busy", "true");
  });
});

it("FL-R14-ACA-001: Taleplerim keeps one placeholder until the page's own requests are in", () => {
  wrap(<MyRequests />);
  expect(screen.getByTestId("moderation-skeleton")).toHaveAttribute("aria-busy", "true");
  for (const id of ["my-room-requests", "mine-term", "mine-table", "my-wishes"]) expect(screen.queryByTestId(id)).toBeNull();
});

describe("FL-R14-ACA-003 the language belongs to the account", () => {
  it("the choice is saved in the profile", async () => {
    const put = vi.spyOn(crbs.auth, "putProfile").mockResolvedValue({ language: "en" } as never);
    wrap(<AccountLocaleToggle />);
    fireEvent.click(screen.getByTestId("locale-option-en"));
    await waitFor(() => expect(put).toHaveBeenCalledWith({ language: "en" }));
    expect(screen.getByTestId("locale-option-en")).toHaveAttribute("aria-pressed", "true");
  });

  it("a failed save is said, the screen keeps the language", async () => {
    vi.spyOn(crbs.auth, "putProfile").mockRejectedValue(new Error("x"));
    wrap(<AccountLocaleToggle />);
    fireEvent.click(screen.getByTestId("locale-option-en"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("could not be saved to your account")));
    expect(screen.getByTestId("locale-option-en")).toHaveAttribute("aria-pressed", "true");
  });
});

it("FL-R14-ACA friction: opening a habit and saving it unchanged sends nothing", async () => {
  const prior = { id: 7, term_id: 2, attribute: "building", value: "A", value_label: { tr: "A blok", en: "Block A" }, weight: 3, confidence: 0.7, subject: { type: "instructor", id: 3, label: "E. Y." }};
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify([{ ...prior, evidence: {} }, { ...prior, id: 8, evidence: { habit: { state: "tuned", weight: 4 } } }]), { headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetcher);
  wrap(<LearningHabits termId={2} />);
  for (const i of [0, 1]) {
    fireEvent.click((await screen.findAllByTestId("habit-edit"))[i]!);
    if (i === 0) expect(within(screen.getByTestId("habit-form")).queryByRole("radio", { checked: true })).toBeNull();
    fireEvent.click(screen.getByTestId("habit-save"));
    await waitFor(() => expect(screen.queryByTestId("habit-form")).toBeNull());
  }
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(0);
});

it("FL-R14-NAI-001: the bell's panel shows a spinner while it loads, not the empty inbox", async () => {
  vi.spyOn(wave1.notifications, "list").mockImplementation(never);
  wrap(<NotificationBell />);
  fireEvent.click(screen.getByTestId("notification-bell"));
  const panel = await screen.findByTestId("notifications-none");
  expect(panel).toHaveAttribute("aria-busy", "true");
  expect(panel.querySelector("[data-busy-glyph]")).not.toBeNull();
  expect(panel.querySelector(".lucide-inbox")).toBeNull();
});

it("FL-R14-NAI-002: the first summary tile has its final name while the number loads", () => {
  wrap(<MyStats />);
  expect(screen.getByTestId("my-stat-active")).toHaveTextContent("Yaklaşan");
  expect(screen.getByTestId("my-stat-active")).not.toHaveTextContent("Etkin");
});

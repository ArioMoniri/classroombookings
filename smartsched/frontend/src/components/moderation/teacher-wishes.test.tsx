/**
 * P19-T2: Tercihlerim (status, the coordinator's reason, withdraw while pending, 409 once decided) and the
 * coordinator's Akademisyen tercihleri (pending first with counts, accept, reject only with a written reason and
 * an optional code, `with_submission` for a submission stored as several rules, accepted = soft rule after the
 * department's room). Real Bahar rows: PTL 102 §1 / PTL 152 §1 asked C 601; the wish is C 301.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ items: [] as Record<string, unknown>[], calls: [] as { method: string; path: string; body?: unknown }[], withdraw: null as null | (() => unknown), settle: false }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { method?: string; body?: unknown } = {}) => {
    const method = opts.method ?? "GET";
    state.calls.push({ method, path, body: opts.body });
    const counts = { pending: 0, accepted: 0, rejected: 0 } as Record<string, number>;
    for (const i of state.items) counts[String(i.status)]! += 1;
    if (path === "/moderation/me/preferences" && method === "GET") return { linked: true, instructor_id: 266, term_id: 1, counts, total: state.items.length, items: state.items };
    if (path === "/terms/1/moderation/teacher-preferences") return { term_id: 1, counts, total: state.items.length, items: state.items };
    const del = /^\/moderation\/me\/preferences\/(\d+)$/.exec(path);
    if (del && method === "DELETE") return state.withdraw ? state.withdraw() : undefined;
    const dec = /^\/moderation\/preferences\/(\d+)\/decide$/.exec(path);
    if (dec && method === "POST") {
      const b = opts.body as { decision: string };
      if (state.settle) state.items = state.items.map((i) => (i.id === Number(dec[1]) ? { ...i, status: b.decision === "accept" ? "accepted" : "rejected" } : i));
      return { decision: b.decision, status: b.decision === "accept" ? "accepted" : "rejected", decided_ids: [Number(dec[1])], notified: true, items: [], effective: null };
    }
    throw new Error(`unexpected ${method} ${path}`);
  },
}));

import { PRESS_ONCE } from "@/components/ui/press-once";
import { MyWishes } from "./my-wishes";
import { TeacherWishesReview } from "./teacher-wishes-review";

const item = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  constraint_id: id,
  term_id: 1,
  status: "pending",
  enabled: false,
  kind: "room_preference",
  kind_label: { tr: "Derslik tercihi", en: "Room preference" },
  submission: `s${id}`,
  request_ids: [590],
  labels: ["PTL 102 §1"],
  instructor: { id: 266, name: "Doç. Dr. D. Ş." },
  wish: { room_ids: [32], rooms: ["C 301"] },
  department: { room_ids: [50], rooms: ["C 601"] },
  rank: "below_department",
  text: { tr: "PTL 102 §1: derslik tercihi C 301", en: "PTL 102 §1: room preference C 301" },
  note: "deney düzeneği bu binada",
  hardness: "soft",
  weight: 1,
  submitted_at: "2026-10-16T04:31:58+00:00",
  decided_at: null,
  decided_by: null,
  reason: null,
  reason_code: null,
  ...over,
});

function wrap(ui: React.ReactNode, locale: "tr" | "en" = "tr") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </QueryClientProvider>,
  );
}

describe("Tercihlerim", () => {
  beforeEach(() => {
    state.calls = [];
    state.withdraw = null;
    state.items = [
      item(40),
      item(41, { status: "rejected", decided_at: "2026-10-16T06:00:00+00:00", reason: "C 301 bu saatlerde lisans laboratuvarına ayrılmış", reason_code: "room_unavailable", labels: ["PTL 152 §1"], text: { tr: "PTL 152 §1: derslik tercihi C 301", en: "PTL 152 §1: room preference C 301" } }),
      item(42, { status: "accepted", enabled: true, labels: ["PTL 184 §1"] }),
    ];
  });

  it("lists pending first with the counts, the reason on a rejection and the soft-rule note on an acceptance", async () => {
    wrap(<MyWishes termId={1} />);
    expect(await screen.findByTestId("my-wishes-counts")).toHaveTextContent("1 bekliyor · 1 kabul · 1 ret");
    const cards = screen.getAllByTestId("my-wish");
    expect(cards.map((c) => c.dataset.status)).toEqual(["pending", "rejected", "accepted"]);
    expect(within(cards[1]!).getByTestId("my-wish-reason")).toHaveTextContent("Gerekçe: Derslik uygun değil: C 301 bu saatlerde lisans laboratuvarına ayrılmış");
    expect(cards[2]).toHaveTextContent("bölüm talebinden sonra gelen bir tercih");
    expect(within(cards[0]!).getByTestId("wish-status")).toHaveTextContent("Bekliyor");
    expect(within(cards[1]!).queryByTestId("wish-withdraw")).toBeNull();
  });

  it("withdraws a pending wish after asking, and explains a 409 once it was decided", async () => {
    const user = userEvent.setup();
    wrap(<MyWishes termId={1} />);
    await user.click(await screen.findByTestId("wish-withdraw"));
    expect(await screen.findByTestId("wish-withdraw-dialog")).toHaveTextContent("PTL 102 §1 için gönderdiğiniz tercih silinir");
    state.withdraw = () => {
      throw new HttpError(409, "decided", { detail: { code: "decided", message: "the preference was already accepted", message_tr: "Tercih için karar verilmiş; geri çekilemez" } });
    };
    await user.click(screen.getByTestId("wish-withdraw-confirm"));
    expect(await screen.findByText("Bu tercih için zaten karar verildi; liste yenilendi.")).toBeInTheDocument();
    state.withdraw = null;
    await user.click(screen.getByTestId("wish-withdraw-confirm"));
    await waitFor(() => expect(state.calls.filter((c) => c.method === "DELETE").map((c) => c.path)).toEqual(["/moderation/me/preferences/40", "/moderation/me/preferences/40"]));
  });
});

it("a double click on Geri çek withdraws once and says so once (FL-R17-ACA-002)", async () => {
  state.calls = [];
  state.withdraw = null;
  state.items = [item(40)];
  vi.mocked(toast.success).mockClear();
  PRESS_ONCE.ms = 500;
  onTestFinished(() => void (PRESS_ONCE.ms = 0));
  const user = userEvent.setup();
  wrap(<MyWishes termId={1} />);
  await user.click(await screen.findByTestId("wish-withdraw"));
  await user.dblClick(await screen.findByTestId("wish-withdraw-confirm"));
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  expect(state.calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
  expect(toast.success).toHaveBeenCalledTimes(1);
});

describe("focus after Geri çek (#195)", () => {
  /** the server forgets the wish; the button that was pressed is gone when the dialog closes */
  const withdrawing = (id: number) => () => {
    state.items = state.items.filter((i) => i.id !== id);
  };
  const cardOf = (key: string) => document.querySelector(`[data-wish="${key}"]`);
  const byKeyboard = async (nth: number) => {
    const user = userEvent.setup();
    wrap(<MyWishes termId={1} />);
    (await screen.findAllByTestId("wish-withdraw"))[nth]!.focus();
    await user.keyboard("{Enter}");
    (await screen.findByTestId("wish-withdraw-confirm")).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByTestId("wish-withdraw-dialog")).toBeNull());
    await new Promise((r) => setTimeout(r, 100));
  };

  it("goes to the next wish, for the last one to the wish before it", async () => {
    state.items = [item(42), item(41), item(40)];
    state.withdraw = withdrawing(41);
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this); };
    await byKeyboard(1);
    // the dialog gives a card's focus to its first control
    expect(document.activeElement).toBe(cardOf("s40")!.querySelector("button"));
    expect(scrolled).toContain(cardOf("s40")); // on a phone it can be below the fold
    state.withdraw = withdrawing(40);
    (await screen.findAllByTestId("wish-withdraw"))[1]!.focus();
    await userEvent.keyboard("{Enter}");
    (await screen.findByTestId("wish-withdraw-confirm")).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(document.activeElement).toBe(cardOf("s42")!.querySelector("button")));
  });

  it("goes to the heading, with a visible ring, when it was the only wish", async () => {
    state.items = [item(40)];
    state.withdraw = withdrawing(40);
    await byKeyboard(0);
    const heading = screen.getByRole("heading", { name: "Tercihlerim" });
    expect(document.activeElement).toBe(heading);
    expect(heading).toHaveClass("focus-visible:outline-2");
  });

  it("Vazgeç: back to the button; after a 409 for a decided wish to its card, which has no button any more", async () => {
    const user = userEvent.setup();
    state.items = [item(40), item(39)];
    state.withdraw = () => {
      state.items = [item(40, { status: "accepted" }), item(39)];
      throw new HttpError(409, "decided", { detail: { code: "decided", message: "already accepted", message_tr: "" } });
    };
    wrap(<MyWishes termId={1} />);
    const button = (await screen.findAllByTestId("wish-withdraw"))[0]!;
    button.focus();
    await user.keyboard("{Enter}");
    await screen.findByTestId("wish-withdraw-dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(button));
    await user.keyboard("{Enter}");
    (await screen.findByTestId("wish-withdraw-confirm")).focus();
    await user.keyboard("{Enter}");
    await screen.findByText("Bu tercih için zaten karar verildi; liste yenilendi.");
    await waitFor(() => expect(cardOf("s40")).toHaveAttribute("data-status", "accepted"));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(cardOf("s40")));
  });
});

describe("focus after Kabul et / Reddet (coordinator)", () => {
  const cardOf = (key: string) => document.querySelector(`[data-wish="${key}"]`);
  beforeEach(() => {
    state.settle = true;
    state.items = [item(62), item(61), item(60)];
  });
  afterEach(() => {
    state.settle = false;
  });

  it("goes to the next wish, for the last one to the one before it, then to the heading", async () => {
    const user = userEvent.setup();
    wrap(<TeacherWishesReview termId={1} canEdit />);
    (await screen.findAllByTestId("wish-accept"))[1]!.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(cardOf("s61")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(cardOf("s60")));
    // Reddet closes a dialog whose button is gone as well
    within(cardOf("s60") as HTMLElement).getByTestId("wish-reject").focus();
    await user.keyboard("{Enter}");
    await user.type(await screen.findByTestId("wish-reject-reason"), "Derslik dolu");
    screen.getByTestId("wish-reject-confirm").focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(cardOf("s60")).toBeNull());
    await new Promise((r) => setTimeout(r, 700));
    expect(document.activeElement).toBe(cardOf("s62"));
    within(cardOf("s62") as HTMLElement).getByTestId("wish-accept").focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Akademisyen tercihleri" })));
  });
});

describe("Akademisyen tercihleri (coordinator)", () => {
  beforeEach(() => {
    state.calls = [];
    state.items = [
      // one submission over two classes with different department asks = two rules
      item(50, { submission: "two", labels: ["PTL 102 §1"] }),
      item(51, { submission: "two", labels: ["PTL 152 §1"], request_ids: [574], department: { room_ids: [7], rooms: ["A 306"] } }),
      item(52, { status: "accepted", enabled: true, labels: ["PTL 184 §1"], request_ids: [801] }),
    ];
  });

  it("shows the pending submission first with the counts, the department's ask and the note", async () => {
    wrap(<TeacherWishesReview termId={1} canEdit />);
    const card = await screen.findByTestId("wish-card");
    expect(screen.getByTestId("wish-filter-pending")).toHaveTextContent("Bekleyen 1");
    expect(screen.getByTestId("wish-filter-accepted")).toHaveTextContent("Kabul edilen 1");
    expect(card).toHaveTextContent("PTL 102 §1, PTL 152 §1");
    expect(card).toHaveTextContent("Bölümün istediği önce: C 601");
    expect(card).toHaveTextContent("Bu başvuru 2 kural olarak saklandı");
    expect(card).toHaveTextContent("Akademisyenin notu: “deney düzeneği bu binada”");
    await userEvent.setup().click(screen.getByTestId("wish-filter-accepted"));
    expect(await screen.findByTestId("wish-soft-rule")).toHaveTextContent("Yumuşak kural · bölüm dersliğinden sonra");
  });

  it("refuses a rejection without a written reason, then sends the reason, the code and the whole submission", async () => {
    const user = userEvent.setup();
    wrap(<TeacherWishesReview termId={1} canEdit />);
    await user.click(await screen.findByTestId("wish-reject"));
    const dialog = await screen.findByTestId("wish-reject-dialog");
    await user.type(within(dialog).getByTestId("wish-reject-reason"), "ok");
    await user.click(within(dialog).getByTestId("wish-reject-confirm"));
    expect(within(dialog).getByText("Gerekçe en az 3 karakter olmalı.")).toBeInTheDocument();
    expect(state.calls.some((c) => c.path.endsWith("/decide"))).toBe(false);
    await user.type(within(dialog).getByTestId("wish-reject-reason"), " değil: C 301 lisans laboratuvarına ayrılmış");
    await user.selectOptions(within(dialog).getByTestId("wish-reject-code"), "room_unavailable");
    await user.click(within(dialog).getByTestId("wish-reject-confirm"));
    await waitFor(() => expect(state.calls.find((c) => c.path.endsWith("/decide"))).toBeTruthy());
    expect(state.calls.find((c) => c.path.endsWith("/decide"))).toEqual({
      method: "POST",
      path: "/moderation/preferences/50/decide",
      body: { decision: "reject", reason: "ok değil: C 301 lisans laboratuvarına ayrılmış", reason_code: "room_unavailable", with_submission: true },
    });
  });

  it("accepts only one rule of the submission when narrowed", async () => {
    const user = userEvent.setup();
    wrap(<TeacherWishesReview termId={1} canEdit />, "en");
    await user.click(await screen.findByTestId("decide-scope-one"));
    await user.click(screen.getByTestId("wish-accept"));
    await waitFor(() => expect(state.calls.find((c) => c.path.endsWith("/decide"))?.body).toEqual({ decision: "accept", with_submission: false }));
  });

  it("is read-only without planning.edit", async () => {
    wrap(<TeacherWishesReview termId={1} canEdit={false} />);
    await screen.findByTestId("wish-card");
    expect(screen.queryByTestId("wish-accept")).toBeNull();
    expect(screen.queryByTestId("wish-reject")).toBeNull();
  });
});

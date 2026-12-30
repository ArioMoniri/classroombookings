/**
 * F-05 S03 (P19-T2) "Tercih ekle": the sheet sends only the chosen kind's fields for the classes picked; before
 * sending, the server previews the same body (`?dry_run=1`, debounced) and the summary shows its own `items[].text`
 * and `effective` (a local sentence only while it loads); a preview refusal reads like the real one. Rooms come
 * from `GET /moderation/me/rooms`, grouped by building with the capacity; typed codes are still accepted. Every
 * refusal code reads as TR/EN text, and a time wish on a class whose time the department fixed explains why. Real
 * Bahar rows: R601 PTL 102 §1 (Tue P4, asked C 601) and PTL 184 §1; real server answers in
 * __fixtures__/wish-preview-bahar.json.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { Matching } from "@/lib/api/moderation";
import { I18nProvider } from "@/lib/i18n/provider";
import fx from "./__fixtures__/wish-preview-bahar.json";

// every test waits for the debounced server preview (400 ms) besides typing: more than vitest's 5 s on a loaded runner
vi.setConfig({ testTimeout: 20_000 });

const state = vi.hoisted(() => ({
  posted: [] as unknown[],
  previewed: [] as unknown[],
  reply: null as null | ((body: unknown) => unknown),
  preview: null as null | ((body: unknown) => unknown),
  rooms: null as null | (() => unknown),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { method?: string; body?: unknown; query?: Record<string, unknown> } = {}) => {
    if (path === "/moderation/me/rooms") return state.rooms!();
    if (path === "/moderation/me/preferences" && opts.method === "POST" && opts.query?.dry_run) {
      state.previewed.push(opts.body);
      return state.preview!(opts.body);
    }
    if (path === "/moderation/me/preferences" && opts.method === "POST") {
      state.posted.push(opts.body);
      return state.reply!(opts.body);
    }
    throw new Error(`unexpected ${opts.method ?? "GET"} ${path}`);
  },
}));

import { WishSheet, sameSentence } from "./wish-sheet";

const row = (request_id: number, label: string, start: number | null): Matching =>
  Matching.parse({
    request_id,
    section_id: request_id + 1000,
    term_id: 1,
    label,
    requested: { day: start ? 2 : null, start_period: start, end_period: start ? start + 1 : null, rooms: ["C 601"] },
    definitive: { rooms: ["C 601"] },
    verdict: "not_evaluated",
    verdict_text: { tr: "Değerlendirilmedi", en: "Not evaluated" },
    priority: { value: 0, source: "default" },
  });
const classes = [row(590, "PTL 102 §1", 4), row(801, "PTL 184 §1", null)];
const created = (body: { request_ids: number[] }) => ({
  submission: "fe71960fd30a",
  status: "pending",
  items: [{ id: 40, constraint_id: 40, term_id: 1, status: "pending", kind: "room_preference", request_ids: body.request_ids, labels: ["PTL 102 §1"], text: { tr: "PTL 102 §1: derslik tercihi C 301", en: "PTL 102 §1: room preference C 301" } }],
  effective: { tr: "Koordinatör onaylarsa bir sonraki çözümde bölüm talebinden sonra gelen bir tercih olarak uygulanır", en: "If the coordinator accepts it, it applies at the next solve, ranked below the department's request" },
});
const refuse = (status: number, code: string, message_tr: string, message: string) => () => {
  throw new HttpError(status, message, { detail: { code, message, message_tr } });
};
/** the real dry-run answers: a building wish previews as the building answer, everything else as the room one */
const previewOf = (body: unknown) => ((body as { kind: string }).kind === "building_preference" ? fx.preview_building : fx.preview_room);
const real = (answer: { detail: unknown }, status = 422) => () => {
  throw new HttpError(status, `${status}`, answer);
};

function renderSheet(locale: "tr" | "en" = "tr", initial = [590]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale={locale}>
        <WishSheet open onOpenChange={() => undefined} classes={classes} initial={initial} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("Tercih ekle sheet", () => {
  beforeEach(() => {
    state.posted = [];
    state.previewed = [];
    state.reply = (b) => created(b as { request_ids: number[] });
    state.preview = previewOf;
    state.rooms = () => fx.rooms;
  });

  it("preselects the row's class, shows the summary before sending and the server's effective text after", async () => {
    const user = userEvent.setup();
    renderSheet();
    const sheet = await screen.findByTestId("wish-sheet");
    expect(within(sheet).getByRole("checkbox", { name: /PTL 102 §1/ })).toBeChecked();
    expect(within(sheet).getByRole("checkbox", { name: /PTL 184 §1/ })).not.toBeChecked();
    await user.click(await within(sheet).findByRole("checkbox", { name: /C 301/ }));
    // the local sentence only while the server's preview is on its way, then the server's own words
    const summary = within(sheet).getByTestId("wish-summary");
    expect(summary).toHaveAttribute("data-source", "local");
    expect(summary).toHaveTextContent("PTL 102 §1: derslik tercihi C 301");
    await waitFor(() => expect(summary).toHaveAttribute("data-source", "server"));
    expect(within(summary).getByTestId("wish-summary-item")).toHaveTextContent("PTL 102 §1: derslik tercihi C 301");
    expect(within(summary).getByTestId("wish-effective")).toHaveTextContent(fx.preview_room.effective.tr);
    expect(summary).toHaveTextContent("bölüm talebinden sonra gelir");
    expect(state.previewed.at(-1)).toEqual({ kind: "room_preference", request_ids: [590], room_ids: [32] });
    await user.type(within(sheet).getByTestId("wish-note"), "deney düzeneği bu binada");
    await user.click(within(sheet).getByTestId("wish-submit"));
    await waitFor(() => expect(state.posted).toHaveLength(1));
    expect(state.posted[0]).toEqual({ kind: "room_preference", request_ids: [590], room_ids: [32], note: "deney düzeneği bu binada" });
    const sent = await screen.findByTestId("wish-sent");
    expect(sent).toHaveTextContent("PTL 102 §1: derslik tercihi C 301");
    expect(screen.getByText(/Koordinatör onaylarsa bir sonraki çözümde/)).toBeInTheDocument();
  });

  // #140 (FL-R6-ACA-001): the refresh after the 201 asked for the preview of the wish just sent, and the server's
  // `duplicate_pending` was read out as a refusal before the receipt
  it("never asks about a wish again once it is sent: no refusal before the receipt, nor on 'Bir tercih daha'", async () => {
    const user = userEvent.setup();
    const duplicate = refuse(409, "duplicate_pending", "Bu tercih zaten gönderildi ve koordinatörün kararını bekliyor.", "dup");
    state.preview = (b) => (state.posted.length ? duplicate() : previewOf(b));
    const refused: string[] = [];
    const watch = new MutationObserver(() => {
      const el = document.querySelector('[data-testid="wish-preview-error"]');
      if (el) refused.push(el.textContent ?? "");
    });
    renderSheet();
    await user.click(await screen.findByRole("checkbox", { name: /C 301/ }));
    await waitFor(() => expect(screen.getByTestId("wish-summary")).toHaveAttribute("data-source", "server"));
    const asked = state.previewed.length;
    watch.observe(document.body, { childList: true, subtree: true });
    await user.click(screen.getByTestId("wish-submit"));
    await screen.findByTestId("wish-sent");
    // coming back to the tab refetches stale queries: the sent form is not one of them
    window.dispatchEvent(new Event("visibilitychange"));
    await user.click(screen.getByTestId("wish-another"));
    await new Promise((r) => setTimeout(r, 600));
    expect(state.previewed).toHaveLength(asked);
    expect(refused).toEqual([]);
    // the same wish written again is a real duplicate: asked afresh (not the cached "yes") and refused
    await user.click(await screen.findByRole("checkbox", { name: /C 301/ }));
    expect(await screen.findByTestId("wish-preview-error")).toHaveTextContent("Bu tercih zaten gönderildi");
    expect(state.previewed).toHaveLength(asked + 1);
    watch.disconnect();
  });

  it("refuses an empty wish without calling the server: the send is disabled with the reason (T-R1-16)", async () => {
    const user = userEvent.setup();
    renderSheet("en", []);
    const send = await screen.findByTestId("wish-submit");
    expect(send).toBeDisabled();
    expect(screen.getByTestId("wish-blocked")).toHaveTextContent("Select at least one class.");
    expect(send).toHaveAttribute("aria-describedby", screen.getByTestId("wish-blocked").id);
    await user.click(send);
    expect(state.posted).toHaveLength(0);
    expect(state.previewed).toHaveLength(0);
    expect(screen.getByTestId("wish-summary")).toHaveAttribute("data-source", "none");
  });

  it("a time wish on classes the department fixed cannot be sent: disabled with the reason, nothing asked (T-R1-16)", async () => {
    const user = userEvent.setup();
    state.reply = real(fx.refused_fixed);
    state.preview = real(fx.refused_fixed);
    renderSheet();
    await user.click(await screen.findByTestId("wish-kind-day_window"));
    expect(screen.getByTestId("wish-fixed")).toHaveTextContent("gün ve saatini bölüm formu sabitliyor");
    await user.selectOptions(screen.getByTestId("wish-latest"), "6");
    const send = screen.getByTestId("wish-submit");
    expect(send).toBeDisabled();
    expect(screen.getByTestId("wish-blocked")).toHaveTextContent("gün ve saatini bölüm formu sabitliyor");
    await user.click(send);
    // no 422 round trip (the console stays clean): neither a preview nor a send
    await new Promise((r) => setTimeout(r, 500));
    expect(state.previewed).toHaveLength(0);
    expect(state.posted).toHaveLength(0);
  });

  it("a preview refusal disables the send until the wish changes (T-R1-16)", async () => {
    const user = userEvent.setup();
    state.preview = () => {
      throw new HttpError(409, "dup", { detail: { code: "duplicate_pending", message: "dup", message_tr: "Bu tercih zaten gönderildi ve koordinatörün kararını bekliyor." } });
    };
    renderSheet();
    const list = await screen.findByTestId("wish-room-list");
    await user.click(within(list).getAllByRole("checkbox")[0]!);
    expect(await screen.findByTestId("wish-preview-error")).toHaveTextContent("Bu tercih zaten gönderildi");
    expect(screen.getByTestId("wish-submit")).toBeDisabled();
    expect(screen.getByTestId("wish-blocked")).toHaveTextContent("Önizleme bu tercihi geri çeviriyor");
  });

  it.each([
    ["already_requested", 422, "The department form already asks for this for these classes; no preference is needed."],
    ["not_yours", 403, "You can add preferences only for the classes you teach."],
    ["room_closed", 422, "This room is not used for classes; choose another room."],
    ["too_many_pending", 409, "Many of your preferences are waiting for review; add a new one once some are decided."],
  ])("reads %s in English", async (code, status, text) => {
    const user = userEvent.setup();
    state.reply = refuse(status, code, "", "server words");
    renderSheet("en");
    await user.click(await screen.findByRole("checkbox", { name: /C 301/ }));
    await user.click(screen.getByTestId("wish-submit"));
    expect(await screen.findByTestId("wish-error")).toHaveTextContent(text);
  });

  it("groups the rooms by building with the capacity, searches code, block and tags", async () => {
    const user = userEvent.setup();
    renderSheet();
    const list = await screen.findByTestId("wish-room-list");
    const groups = within(list).getAllByTestId("wish-room-group");
    expect(groups.map((g) => g.getAttribute("data-building"))).toEqual(["A", "C"]);
    expect(groups[0]).toHaveTextContent("A Blok · 2 derslik");
    expect(groups[1]).toHaveTextContent("C Blok · 3 derslik");
    expect(within(groups[1]!).getAllByTestId("wish-room").map((r) => r.getAttribute("data-code"))).toEqual(["C301", "C302", "C601"]);
    expect(within(groups[1]!).getAllByTestId("wish-room")[0]).toHaveTextContent("72 kişilik");
    const search = screen.getByTestId("wish-room-search");
    await user.type(search, "pc");
    expect(within(screen.getByTestId("wish-room-list")).getAllByTestId("wish-room").map((r) => r.getAttribute("data-code"))).toEqual(["A103"]);
    await user.clear(search);
    await user.type(search, "c blok");
    expect(within(screen.getByTestId("wish-room-list")).getAllByTestId("wish-room")).toHaveLength(3);
    await user.clear(search);
    await user.type(search, "zz");
    expect(screen.getByTestId("wish-rooms-none")).toBeInTheDocument();
  });

  it("takes a typed code: a listed room by its id, any other code as typed (the server checks it)", async () => {
    const user = userEvent.setup();
    renderSheet("tr", [590, 801]);
    await screen.findByTestId("wish-room-list");
    await user.type(screen.getByTestId("wish-room-search"), "c302{Enter}");
    expect(screen.getByTestId("wish-rooms-picked")).toHaveTextContent("C 302");
    expect(screen.getByRole("checkbox", { name: /C 302/ })).toBeChecked();
    state.preview = real(fx.refused_unknown_room);
    await user.type(screen.getByTestId("wish-room-search"), "z999{Enter}");
    expect(screen.getByTestId("wish-rooms-picked")).toHaveTextContent("Z 999");
    const pre = await screen.findByTestId("wish-preview-error");
    expect(pre.querySelector("[data-code]")).toHaveAttribute("data-code", "unknown_room");
    expect(pre).toHaveTextContent("Bilinmeyen oda: Z 999");
    // T-R1-16: the send waits while the preview refuses; dropping the unknown code lets it through
    expect(screen.getByTestId("wish-submit")).toBeDisabled();
    state.preview = previewOf;
    await user.click(screen.getByRole("button", { name: "Z 999 dersliğini çıkar" }));
    await waitFor(() => expect(screen.getByTestId("wish-submit")).toBeEnabled());
    state.reply = (b) => created(b as { request_ids: number[] });
    await user.click(screen.getByTestId("wish-submit"));
    await waitFor(() => expect(state.posted).toHaveLength(1));
    expect(state.posted[0]).toEqual({ kind: "room_preference", request_ids: [590, 801], room_ids: [33] });
  });

  it("an account without the room list (403 not_linked) still types codes", async () => {
    const user = userEvent.setup();
    state.rooms = () => {
      throw new HttpError(403, "403", { detail: { code: "not_linked", message: "no instructor record is linked to this account", message_tr: "Bu hesaba bağlı öğretim elemanı kaydı yok" } });
    };
    renderSheet();
    expect(await screen.findByTestId("wish-rooms-typed-hint")).toHaveTextContent("derslik kodunu");
    await user.type(screen.getByTestId("wish-room-search"), "c 404");
    await user.click(screen.getByTestId("wish-room-add-code"));
    expect(screen.getByTestId("wish-rooms-picked")).toHaveTextContent("C 404");
  });

  it("sends a building wish from the chips", async () => {
    const user = userEvent.setup();
    renderSheet("tr");
    await user.click(await screen.findByTestId("wish-kind-building_preference"));
    await user.click(await screen.findByTestId("wish-building-A"));
    await waitFor(() => expect(screen.getByTestId("wish-summary")).toHaveAttribute("data-source", "server"));
    expect(screen.getByTestId("wish-summary-item")).toHaveTextContent("PTL 102 §1: A blok tercihi");
    expect(state.previewed.at(-1)).toEqual({ kind: "building_preference", request_ids: [590], buildings: ["A"] });
    await user.click(screen.getByTestId("wish-submit"));
    await waitFor(() => expect(state.posted[0]).toEqual({ kind: "building_preference", request_ids: [590], buildings: ["A"] }));
  });

  it("reads a preview refusal in English (already_requested, real answer) and asks again when the form changes", async () => {
    const user = userEvent.setup();
    state.preview = (b) => ((b as { buildings?: string[] }).buildings?.includes("C") ? real(fx.refused_already_requested)() : previewOf(b));
    renderSheet("en");
    await user.click(await screen.findByTestId("wish-kind-building_preference"));
    await user.click(await screen.findByTestId("wish-building-C"));
    const pre = await screen.findByTestId("wish-preview-error");
    expect(pre).toHaveTextContent("This cannot be sent as it is:");
    expect(pre).toHaveTextContent("The department form already asks for this for these classes; no preference is needed.");
    await user.click(screen.getByTestId("wish-building-C"));
    await user.click(screen.getByTestId("wish-building-A"));
    await waitFor(() => expect(screen.getByTestId("wish-summary-item")).toHaveTextContent("PTL 102 §1: building A preferred"));
    expect(screen.queryByTestId("wish-preview-error")).toBeNull();
  });
});

describe("a refused duplicate wish (FLT R5 #118 / #115)", () => {
  beforeEach(() => {
    state.posted = [];
    state.previewed = [];
    state.preview = previewOf;
    state.rooms = () => fx.rooms;
  });

  it("EN: the sentence reads once, the server's lowercase copy is not repeated as a detail; the alert takes the focus", async () => {
    const user = userEvent.setup();
    state.reply = refuse(409, "duplicate_pending", "Bu tercih zaten gönderildi ve koordinatörün kararını bekliyor.", "this preference was already sent and is waiting for the coordinator");
    renderSheet("en");
    await user.click(await screen.findByTestId("wish-kind-building_preference"));
    await user.click(await screen.findByTestId("wish-building-A"));
    await user.click(screen.getByTestId("wish-submit"));
    const alert = await screen.findByTestId("wish-error");
    expect(alert.textContent!.match(/already sent/gi)).toHaveLength(1);
    expect(alert).toHaveTextContent("This preference was already sent and is waiting for the coordinator.");
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(document.activeElement).not.toBe(document.body);
  });

  it("TR: identical texts show once too; a server text that says more stays as the detail", async () => {
    const user = userEvent.setup();
    state.reply = refuse(409, "duplicate_pending", "Bu tercih zaten gönderildi ve koordinatörün kararını bekliyor.", "dup");
    renderSheet("tr");
    await user.click(await screen.findByTestId("wish-kind-building_preference"));
    await user.click(await screen.findByTestId("wish-building-A"));
    await user.click(screen.getByTestId("wish-submit"));
    const alert = await screen.findByTestId("wish-error");
    expect(alert.textContent!.match(/zaten gönderildi/g)).toHaveLength(1);
    expect(sameSentence("This preference was already sent and is waiting for the coordinator.", "this preference was already sent and is waiting for the coordinator", "en")).toBe(true);
    expect(sameSentence("Bu tercih zaten gönderildi.", "Bu tercih zaten gönderildi; 2 ders için.", "tr")).toBe(false);
  });
});

describe("joint classes (P19-T2)", () => {
  beforeEach(() => {
    state.reply = (b) => created(b as { request_ids: number[] });
    state.preview = previewOf;
    state.rooms = () => ({ count: 2, items: [{ id: 1, code: "A101", name: "A 101", capacity: 90, building: "A", tags: [] }, { id: 2, code: "A204", name: "A 204", capacity: 156, building: "A", tags: [] }] });
  });
  const show = (joint: Matching["joint"], initial = [590]) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <I18nProvider initialLocale="tr">
          <WishSheet open onOpenChange={() => undefined} classes={[{ ...classes[0]!, joint }, classes[1]!]} initial={initial} />
        </I18nProvider>
      </QueryClientProvider>,
    );
  };

  it("says which rooms seat all groups together", async () => {
    show({ labels: ["PTL 102 §1", "HEM 104"], students: 140, complete: true });
    const rows = await screen.findAllByTestId("wish-room");
    expect(screen.getByTestId("wish-joint")).toHaveTextContent("Ortak ders (PTL 102 §1 + HEM 104): bütün gruplar birlikte 140 öğrenci.");
    expect(within(rows[0]!).getByTestId("wish-room-fit")).toHaveTextContent("hepsi sığmaz");
    expect(within(rows[1]!).getByTestId("wish-room-fit")).toHaveTextContent("hepsi sığar");
  });

  it("does not promise a fit while a group's number is missing", async () => {
    show({ labels: ["PTL 102 §1"], students: 140, complete: false });
    const rows = await screen.findAllByTestId("wish-room");
    expect(screen.getByTestId("wish-joint")).toHaveTextContent("en az 140 öğrenci");
    expect(within(rows[0]!).getByTestId("wish-room-fit")).toHaveTextContent("hepsi sığmaz");
    expect(within(rows[1]!).queryByTestId("wish-room-fit")).toBeNull();
  });

  it("shows nothing new for an ordinary class", async () => {
    show(null);
    await screen.findAllByTestId("wish-room");
    expect(screen.queryByTestId("wish-joint")).toBeNull();
    expect(screen.queryByTestId("wish-room-fit")).toBeNull();
  });
});

describe("#336 (FL-R16-ACA-003): a note that is too long", () => {
  it("says so at the note, marks it invalid and moves the focus there; nothing is sent", async () => {
    state.posted = [];
    state.rooms = () => ({ items: [], total: 0 });
    state.preview = previewOf;
    renderSheet();
    const note = await screen.findByTestId("wish-note");
    fireEvent.change(note, { target: { value: "x".repeat(512) } });
    await userEvent.click(screen.getByTestId("wish-submit"));
    expect(await screen.findByTestId("wish-note-error")).toHaveTextContent("Not en çok 500 karakter olabilir.");
    expect(note).toHaveAttribute("aria-invalid", "true");
    expect(note.getAttribute("aria-describedby")).toContain(screen.getByTestId("wish-note-error").id);
    await waitFor(() => expect(note).toHaveFocus());
    expect(state.posted).toEqual([]);
  });
});

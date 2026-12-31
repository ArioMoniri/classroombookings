/** M-46 (L1959): "Her bina için bir grup" asks first and names the buildings; cancelling changes nothing. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { crbs, crbsAdmin, type AdminRoom } from "@/lib/api/crbs";
import { I18nProvider } from "@/lib/i18n/provider";
import { PRESS_ONCE } from "@/components/ui/press-once";
import { RoomsAdmin } from "./rooms-admin";

const nav = vi.hoisted(() => ({ query: "tab=groups" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(nav.query), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/admin/rooms" }));
vi.mock("@/lib/permissions", async (orig) => ({ ...(await orig<typeof import("@/lib/permissions")>()), usePermissions: () => ({ loading: false, can: () => true, canAll: () => true }) }));

const room = (id: number, building_code: string, room_group_id: number | null) => ({ id, code: `R${id}`, display_name: `R ${id}`, capacity: 40, is_bookable: true, room_group_id, building_code, pos: id, fields: {} }) as unknown as AdminRoom;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(crbs.roomAdmin, "groups").mockResolvedValue([]);
  vi.spyOn(crbs.roomAdmin, "rooms").mockResolvedValue([room(1, "B", null), room(2, "A", null), room(3, "A", null), room(4, "C", 9)]);
});

describe("groups from buildings", () => {
  it("creates the groups only after the question is answered", async () => {
    const make = vi.spyOn(crbs.roomAdmin, "groupsFromBuildings").mockResolvedValue([]);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <RoomsAdmin />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    const button = await screen.findByTestId("groups-from-buildings");
    await waitFor(() => expect(crbs.roomAdmin.rooms).toHaveBeenCalled());
    await user.click(button);
    let ask = await screen.findByRole("alertdialog");
    await waitFor(() => expect(ask).toHaveTextContent("A (2), B (1)"));
    expect(ask).not.toHaveTextContent("C (");
    await user.click(within(ask).getByRole("button", { name: "Vazgeç" }));
    expect(make).not.toHaveBeenCalled();
    await user.click(button);
    ask = await screen.findByRole("alertdialog");
    await user.click(within(ask).getByRole("button", { name: "Grupları oluştur" }));
    await waitFor(() => expect(make).toHaveBeenCalledTimes(1));
  });
});

describe("a room of a block that is not listed (M-46)", () => {
  it("says what would be added and adds it on the next press; another code asks afresh", async () => {
    nav.query = "tab=rooms&new=1";
    const said = "Z Blok listede yok; bu derslikle birlikte eklenecek.";
    const create = vi.spyOn(crbsAdmin.rooms, "create").mockImplementation(async (body) => {
      if (!body.create_building) throw new HttpError(409, "x", { detail: { code: "building_missing", message: "x", message_tr: said } });
      return { id: 5, code: "Z101", display_name: "Z 101" } as never;
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <RoomsAdmin />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    const code = await screen.findByTestId("room-new-code");
    await user.type(code, "Z 10");
    await user.type(screen.getByTestId("room-new-capacity"), "40");
    await user.click(screen.getByTestId("room-create"));
    expect(await screen.findByTestId("room-new-block")).toHaveTextContent(said);
    expect(screen.getByTestId("room-create")).toHaveTextContent("Bloku ve dersliği ekle");
    await user.type(code, "1");
    expect(screen.queryByTestId("room-new-block")).toBeNull();
    await user.click(screen.getByTestId("room-create"));
    await screen.findByTestId("room-new-block");
    await user.click(screen.getByTestId("room-create"));
    await waitFor(() => expect(create.mock.calls.map(([b]) => b.create_building)).toEqual([undefined, undefined, true]));
  });
});

describe("round 17: the room's code and name", () => {
  it("a double press on Oluştur does not answer the question it asks (FL-R17-ADM-002)", async () => {
    nav.query = "tab=rooms&new=1";
    const create = vi.spyOn(crbsAdmin.rooms, "create").mockRejectedValue(new HttpError(409, "x", { detail: { code: "building_missing", message: "x", message_tr: "Z Blok listede yok." } }));
    PRESS_ONCE.ms = 500;
    try {
      show();
      const user = userEvent.setup();
      await user.type(await screen.findByTestId("room-new-code"), "Z 101");
      await user.type(screen.getByTestId("room-new-capacity"), "40");
      await user.click(screen.getByTestId("room-create"));
      await screen.findByTestId("room-new-block");
      await user.click(screen.getByTestId("room-create"));
      expect(create).toHaveBeenCalledTimes(1);
    } finally {
      PRESS_ONCE.ms = 0;
    }
  });

  const show = () =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <RoomsAdmin />
        </I18nProvider>
      </QueryClientProvider>,
    );

  it("a refused code is said under the code, and a name that is too long is not cut without a word (FL-R17-ADM-001)", async () => {
    nav.query = "tab=rooms&new=1";
    const said = "Kodda < ve > kullanılamaz.";
    const long = "n".repeat(70);
    const create = vi.spyOn(crbsAdmin.rooms, "create").mockRejectedValue(
      new HttpError(422, "422", { detail: [{ loc: ["body", "code"], type: "value_error", msg: "Value error, x", ctx: { code: "code_characters", message_tr: said, message_en: "x" } }] }),
    );
    show();
    const user = userEvent.setup();
    await user.type(await screen.findByTestId("room-new-code"), "<b>Z 998</b>");
    await user.type(screen.getByTestId("room-new-capacity"), "40");
    await user.click(screen.getByTestId("room-new-name"));
    await user.paste(long);
    await user.click(screen.getByTestId("room-create"));
    const line = await screen.findByText(said);
    expect(line).toHaveAttribute("id", "rm-new-code-error");
    const code = screen.getByTestId("room-new-code");
    expect(code).toHaveAttribute("aria-invalid", "true");
    expect(code).toHaveFocus();
    expect(create.mock.calls[0]![0]).toMatchObject({ code: "<b>Z 998</b>", display_name: long });
    await user.type(code, "1");
    expect(screen.queryByText(said)).toBeNull();
  });

  it("the phone row keeps the code in one piece and the group readable (FL-R17-ADM-005)", async () => {
    nav.query = "tab=rooms";
    vi.spyOn(crbs.roomAdmin, "rooms").mockResolvedValue([{ ...room(1, "A", null), code: "A301", display_name: "Küçük amfi" }]);
    show();
    const title = await screen.findByTestId("room-title-A301");
    expect(title).toHaveTextContent("A 301 · Küçük amfi");
    expect(title.firstElementChild).toHaveTextContent(/^A 301$/);
    expect(title.firstElementChild).toHaveClass("whitespace-nowrap");
    const sub = screen.getByTestId("room-sub-A301");
    expect(sub).toHaveTextContent("Grupsuz");
    expect(sub).not.toHaveClass("truncate"); // cut from sm up only
  });
});

describe("deleting a room (FL-R19-ADM-001)", () => {
  it("the next room's edit button has the focus, not <body>", async () => {
    nav.query = "tab=rooms";
    const rooms = [room(1, "B", null), room(2, "A", null), room(3, "A", null)];
    vi.spyOn(crbs.roomAdmin, "rooms").mockImplementation(async () => [...rooms]);
    vi.spyOn(crbsAdmin.rooms, "remove").mockImplementation(async (id) => void rooms.splice(rooms.findIndex((r) => r.id === id), 1) as never);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <RoomsAdmin />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("room-delete-R2"));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Sil" }));
    await waitFor(() => expect(screen.queryByTestId("room-delete-R2")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("room-edit-R3")));
  });
});

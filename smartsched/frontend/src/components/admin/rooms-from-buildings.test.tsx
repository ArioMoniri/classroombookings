/** M-46 (L1959): "Her bina için bir grup" asks first and names the buildings; cancelling changes nothing. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { crbs, crbsAdmin, type AdminRoom } from "@/lib/api/crbs";
import { I18nProvider } from "@/lib/i18n/provider";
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

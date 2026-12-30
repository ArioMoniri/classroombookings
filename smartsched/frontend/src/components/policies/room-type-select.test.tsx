/** #284: the room type of a rule is chosen among the types rooms have; a stored one that matches nothing says so. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { roomTypeName } from "@/lib/api/room-types";
import { I18nProvider } from "@/lib/i18n/provider";
import { RoomTypeSelect } from "./room-type-select";

const TYPES = [
  { tag: "PC", label_tr: "Bilgisayar laboratuvarı", label_en: "Computer lab", rooms: 5 },
  { tag: "TIP", label_tr: "Tıp Fakültesi dersliği", label_en: "Medical faculty room", rooms: 3 },
];
let types: unknown = TYPES;
beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(types), { status: 200, headers: { "Content-Type": "application/json" } }))));
afterEach(() => {
  types = TYPES;
  vi.unstubAllGlobals();
});
const show = (value: string, onChange = vi.fn()) => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <RoomTypeSelect value={value} onChange={onChange} testId="type" label="Derslik türü" />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return onChange;
};

it("offers the types that rooms have, with the number of rooms", async () => {
  const onChange = show("");
  await screen.findByRole("option", { name: "Bilgisayar laboratuvarı · 5 derslik" });
  fireEvent.change(screen.getByTestId("type"), { target: { value: "PC" } });
  expect(onChange).toHaveBeenCalledWith("PC");
  expect(screen.queryByTestId("room-type-warning")).toBeNull();
});

it("keeps a stored type no room has, and warns", async () => {
  show("LABORATUVAR");
  expect(await screen.findByTestId("room-type-warning")).toHaveTextContent("Hiçbir dersliğin türü “LABORATUVAR” değil");
  expect(screen.getByTestId("type")).toHaveValue("LABORATUVAR");
});

it("says where types come from when no room has one", async () => {
  types = [];
  show("");
  expect(await screen.findByRole("link", { name: "Derslik özelliklerini aç" })).toHaveAttribute("href", "/admin/rooms?tab=features");
});

it("names a type in the language of the reader", () => {
  expect(roomTypeName("PC", TYPES, "en")).toBe("Computer lab");
  expect(roomTypeName("XX", TYPES, "tr")).toBe("XX");
});

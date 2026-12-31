/** FL-R19-ADM-005: an empty "Kişi sayısı" on "Yeni derslik" was saved as 0 seats without a word. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { I18nProvider } from "@/lib/i18n/provider";

const sent = vi.hoisted(() => [] as unknown[]);
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (_path: string, opts: { method?: string; body?: unknown } = {}) => {
    if (opts.method === "POST") sent.push(opts.body);
    return { id: 9, code: "Z997", display_name: "Z 997" };
  },
}));
import { RoomCreateForm } from "./rooms-admin";

beforeEach(() => void (sent.length = 0));

it("asks for the number of seats and takes a written 0", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <Dialog open><DialogContent><RoomCreateForm groups={[]} defaultGroup="" onClose={() => undefined} /></DialogContent></Dialog>
      </I18nProvider>
    </QueryClientProvider>,
  );
  await userEvent.type(screen.getByTestId("room-new-code"), "Z 997{Enter}");
  expect(sent).toEqual([]);
  const seats = screen.getByTestId("room-new-capacity");
  expect(seats).toHaveFocus();
  expect(seats).toHaveAccessibleDescription(/Kişi sayısını yazın/);
  await userEvent.type(seats, "0{Enter}");
  await waitFor(() => expect(sent[0]).toMatchObject({ code: "Z 997", capacity: 0 }));
});

/** #243 (FL-R8-ADM-004): "Yeni dönem" with an end before the start says why it cannot be saved. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

vi.mock("@/lib/api/client", async (orig) => ({ ...(await orig<typeof import("@/lib/api/client")>()), request: async () => [] }));

import { SessionDialog } from "./session-forms";

it("shows the reason below the end field, tied to it, and takes it away with a right date", async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <SessionDialog open session={null} onClose={() => undefined} onSaved={() => undefined} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  const put = (id: string, v: string) => {
    const el = screen.getByTestId(id);
    fireEvent.change(el, { target: { value: v } });
    fireEvent.blur(el);
  };
  fireEvent.change(await screen.findByTestId("session-name"), { target: { value: "2027 Güz" } });
  put("session-start", "21.09.2027");
  // the calendar of the empty end field opens at the start, as before
  fireEvent.keyDown(screen.getByTestId("session-end"), { key: "ArrowDown", altKey: true });
  expect(await screen.findByRole("grid", { name: "Eylül 2027" })).toBeInTheDocument();
  put("session-end", "01.09.2027");
  const end = screen.getByTestId("session-end");
  expect(screen.getByText("Bitiş tarihi başlangıç tarihinden önce.")).toHaveAttribute("role", "alert");
  expect(end).toHaveAttribute("aria-invalid", "true");
  expect(end).toHaveAccessibleDescription("Bitiş tarihi başlangıç tarihinden önce.");
  expect(screen.getByTestId("session-save")).toBeDisabled();
  put("session-end", "27.12.2027");
  expect(screen.queryByText("Bitiş tarihi başlangıç tarihinden önce.")).toBeNull();
  expect(screen.getByTestId("session-save")).toBeEnabled();
});

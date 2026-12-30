import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "sonner";
import { I18nProvider } from "@/lib/i18n/provider";
import { BulkPriority } from "./bulk-priority";

Element.prototype.setPointerCapture ??= () => {}; // the toast captures the pointer; jsdom has no such method
afterEach(() => vi.unstubAllGlobals());

describe("bulk priority of the selected classes", () => {
  it("sends one step and undoes it with what the server said was there before", async () => {
    const bodies: unknown[] = [];
    const previous = [{ request_id: 4, priority: null }, { request_id: 9, priority: -1 }];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ changed: 2, previous }), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="tr">
          <BulkPriority ids={[4, 9, 12]} />
          <Toaster />
        </I18nProvider>
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByTestId("bulk-priority"));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Yüksek" }));
    expect(bodies[0]).toEqual({ items: [4, 9, 12].map((request_id) => ({ request_id, priority: "high" })) });
    expect(await screen.findByText("2 dersin önceliği kaydedildi")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Geri al" }));
    expect(bodies[1]).toEqual({ items: previous });
  });
});

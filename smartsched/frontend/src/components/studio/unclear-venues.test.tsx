import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/endpoints";
import { I18nProvider } from "@/lib/i18n/provider";
import { UnclearVenues } from "./unclear-venues";

vi.mock("./studio-context", () => ({ useStudio: () => ({ termId: 3, kind: "EXAM" }) }));
const item = { text: "Sıralar olan sınıf (kolçaklı sandalye olmasın)", row: 262, request_ids: [5, 8], courses: ["RTT 294"] };

function mount() {
  const p = { onRead: vi.fn(), onError: vi.fn(), onRule: vi.fn() };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <UnclearVenues {...p} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return p;
}
beforeEach(() => void vi.restoreAllMocks());

describe("venue requests no rule could be read from", () => {
  it("without AI: listed for review, no AI button, a rule can be made for exactly those exams", async () => {
    vi.spyOn(api.studio, "unclearVenues").mockResolvedValue({ items: [item], ai: false });
    const p = mount();
    await userEvent.click(await screen.findByText("Listedeki 1 derslik isteği okunamadı"));
    expect(screen.getByText(item.text)).toBeInTheDocument();
    expect(screen.queryByTestId("read-venues")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Kural oluştur…" }));
    expect(p.onRule).toHaveBeenCalledWith([5, 8]);
  });
  it("with AI: the answer goes to the review, a refusal to the message line", async () => {
    vi.spyOn(api.studio, "unclearVenues").mockResolvedValue({ items: [item], ai: true });
    const answer = { proposals: [], section_edits: [], unparsed: [], assistant_message: "", warnings: [], detected_columns: {}, source_rows: [] };
    const read = vi.spyOn(api.studio, "readUnclearVenues").mockResolvedValueOnce(answer).mockRejectedValueOnce(new Error("x"));
    const p = mount();
    await userEvent.click(await screen.findByText("Listedeki 1 derslik isteği okunamadı"));
    await userEvent.click(screen.getByTestId("read-venues"));
    await waitFor(() => expect(p.onRead).toHaveBeenCalledWith(answer));
    expect(read).toHaveBeenCalledWith(3, "EXAM", "tr");
    await userEvent.click(screen.getByTestId("read-venues"));
    await waitFor(() => expect(p.onError).toHaveBeenCalled());
  });
  it("nothing to look at: nothing shown", async () => {
    const list = vi.spyOn(api.studio, "unclearVenues").mockResolvedValue({ items: [], ai: true });
    mount();
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(screen.queryByTestId("unclear-venues")).toBeNull();
  });
});

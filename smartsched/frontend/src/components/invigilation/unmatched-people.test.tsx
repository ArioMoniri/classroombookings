// The exam list's people without a record: linked to an offered record, or added to the pool by name.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invigilationApi } from "@/lib/api/invigilation";
import { I18nProvider } from "@/lib/i18n/provider";
import { UnmatchedPeople } from "./unmatched-people";

const person = (key: string, candidates: { id: number; name: string; title: string | null }[]) => ({ key, name: key.toUpperCase(), reason: "unmatched" as const, exams: 2, candidates });

function show() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <UnmatchedPeople examRunId={5} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("UnmatchedPeople", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("links a person to the picked record only, and adds another to the pool", async () => {
    vi.spyOn(invigilationApi, "unmatched").mockResolvedValue({ exam_run_id: 5, term_id: 2, total: 2, items: [person("a. b.", [{ id: 9, name: "A. Bulut", title: "Dr." }]), person("c. d.", [])] });
    const link = vi.spyOn(invigilationApi, "linkUnmatched").mockResolvedValue({ key: "a. b.", instructor: "A. Bulut" });
    const add = vi.spyOn(invigilationApi, "createMember").mockResolvedValue({} as never);
    show();
    const [first, second] = await screen.findAllByTestId("invig-unmatched-person");
    const button = within(first!).getByTestId("invig-unmatched-link");
    expect(button).toBeDisabled(); // a suggestion is never preselected
    fireEvent.change(within(first!).getByRole("combobox"), { target: { value: "9" } });
    fireEvent.click(button);
    await waitFor(() => expect(link).toHaveBeenCalledWith({ name: "A. B.", instructor_id: 9 }));
    expect(within(second!).queryByRole("combobox")).toBeNull();
    fireEvent.click(within(second!).getByTestId("invig-unmatched-add"));
    await waitFor(() => expect(add).toHaveBeenCalledWith({ full_name: "C. D.", kind: "INSTRUCTOR", term_id: 2 }));
  });

  it("shows nothing when everybody is matched", async () => {
    const get = vi.spyOn(invigilationApi, "unmatched").mockResolvedValue({ exam_run_id: 5, term_id: 2, total: 0, items: [] });
    show();
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByTestId("invig-unmatched")).toBeNull();
  });
});

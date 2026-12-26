import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DataIssueGroup } from "@/lib/api/shell-extra";
import { I18nProvider } from "@/lib/i18n/provider";

const { get, link } = vi.hoisted(() => ({ get: vi.fn(), link: vi.fn() }));
vi.mock("@/lib/api/board-links", () => ({ boardLinksApi: { get, link } }));

import { IssueGroups } from "./issue-groups";

const item = (message: string, params: Record<string, unknown>) => ({ code: "board_unknown_code", message, params });
const group = DataIssueGroup.parse({ code: "board_unknown_code", title: { tr: "Pano", en: "Board" }, count: 2, items: [item("The board's ABC 999 is not in the planning list", { assignment_ids: [11, 12] }), item("Nothing to link", {})] });
const cell = { label: "ABC 999", day: 1, start_period: 3, end_period: 4, room_codes: ["A 101"], weeks: [1, 2, 3], request_id: null };
const row = (request_id: number, label: string) => ({ request_id, label, day: 1, start_period: 3, end_period: 4, room_codes: [], weeks: [], source_row: 7 });

const mount = (canEdit = true) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="en">
        <IssueGroups runId={5} groups={[group]} canEdit={canEdit} />
      </I18nProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  get.mockReset().mockImplementation(async (_run: number, _ids: number[], code: string) => ({ cells: [cell], code: code || "ABC 999", manual: false, options: code ? [row(41, "ABC 101 §1"), row(42, "ABC 101 §2")] : [] }));
  link.mockReset().mockResolvedValue({ linked: 2 });
});

describe("linking a board cell to a list row", () => {
  it("finds the row by another course code and links all cells of the issue", async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole("button", { name: /Board/ }));
    // only the issue that names board cells has the action
    await user.click(screen.getByTestId("board-link-open"));
    expect(await screen.findByText("ABC 999")).toBeInTheDocument();
    expect(screen.getByTestId("board-link-save")).toBeDisabled();
    await user.type(screen.getByLabelText("Another course code"), "abc 101{Enter}");
    await user.click(await screen.findByRole("radio", { name: /ABC 101 §2/ }));
    await user.click(screen.getByTestId("board-link-save"));
    expect(link).toHaveBeenCalledWith(5, [11, 12], 42);
    await waitFor(() => expect(screen.queryByTestId("board-link")).toBeNull());
  });

  it("someone who may not edit the plan sees the issue without the action", async () => {
    mount(false);
    await userEvent.click(screen.getByRole("button", { name: /Board/ }));
    expect(screen.queryByTestId("board-link-open")).toBeNull();
  });
});

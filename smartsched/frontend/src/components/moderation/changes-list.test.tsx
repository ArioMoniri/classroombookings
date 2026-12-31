/**
 * FLT R5 #123: "Yayından beri değişenler" lists one row per subject, not per save: three priority saves on PSY 277 §1
 * (two requests) read as one row "PSY 277 · 2 talep: şube önceliği Yüksek" with the save count as a caption, and the
 * staged-link badge counts subjects.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Change } from "@/lib/api/moderation";
import { I18nProvider } from "@/lib/i18n/provider";
import { ChangesLink, ChangesList, collapseChanges } from "./changes-list";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
const save = (audit_id: number, priority: number, ts: string) =>
  Change.parse({ audit_id, ts, action: "section.priority.set", kind: "priority", entity_type: "section", entity_id: 77, request_ids: [1156, 1157], labels: ["PSY 277", "PSY 277"], actor: "A. K.", after: { priority } });
const rule = Change.parse({ audit_id: 9, ts: "2026-10-18T09:00:00Z", action: "preference.changed", kind: "preference", entity_type: "constraint", entity_id: 5, request_ids: [], labels: [] });
// newest first, as the server sends them: High (3rd save), Low, High
const items = [save(3, 2, "2026-10-18T10:02:00Z"), save(2, -1, "2026-10-18T10:01:00Z"), save(1, 2, "2026-10-18T10:00:00Z"), rule];

const wrap = (ui: React.ReactNode, locale: "tr" | "en" = "tr") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </QueryClientProvider>,
  );

afterEach(() => vi.unstubAllGlobals());

describe("collapseChanges", () => {
  it("keeps the newest row per subject and counts the saves", () => {
    const out = collapseChanges(items);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ saves: 3, labels: ["PSY 277"], requests: 2 });
    expect(out[0]!.c.audit_id).toBe(3);
    expect(out[1]).toMatchObject({ saves: 1, requests: 0 });
  });
});

describe("ChangesList (#123)", () => {
  it("three saves on one section are one row naming the class once, with the request count and the net tier", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ term_id: 2, published_run_id: 7, total: 4, counts: {}, changed_request_ids: [1156, 1157], items })));
    wrap(<ChangesList termId={2} />, "en");
    const rows = await screen.findAllByTestId("change-row");
    expect(rows).toHaveLength(2);
    const row = rows[0]!;
    expect(row.textContent!.match(/PSY 277/g)).toHaveLength(1);
    expect(row).toHaveTextContent("2 requests");
    expect(row).toHaveTextContent("High");
    expect(row).not.toHaveTextContent("Low");
    expect(row).toHaveAttribute("data-saves", "3");
    expect(screen.getByTestId("change-saves")).toHaveTextContent("3 saves");
  });
  it("the staged link counts subjects, not saves", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ term_id: 2, published_run_id: 7, total: 4, counts: {}, changed_request_ids: [1156, 1157], items })));
    wrap(<ChangesLink termId={2} canEdit />);
    const link = await screen.findByTestId("staged-link");
    await waitFor(() => expect(link).toHaveTextContent("2 değişiklik yayında değil"));
  });
});

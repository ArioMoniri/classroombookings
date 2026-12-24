/**
 * Round-1 R1-M-05: the timetable banner reads the run's truth through the real run adapter (the structured stats
 * live in `stats_detail`; `stats` keeps only flat numbers) and names the broken rule with the forced move's reason.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { BrokenRulesBanner } from "./broken-banner";

const raw = {
  id: 7, term_id: 1, term_code: "2026-BAHAR", kind: "COURSE", horizon: "WEEK", horizon_params: { weeks: [3] }, status: "FEASIBLE_PARTIAL",
  params: {}, objective_value: null, soft_score: 80, hard_score: 99, is_active: true, diagnosis: [], parent_run_id: null, prompt_text: null,
  created_at: "2026-10-16T10:00:00Z", finished_at: "2026-10-16T10:01:00Z", label: null,
  stats: {
    placed: 682, events_total: 716,
    truth: {
      verdict: "broken", placed: 682, total: 716, unplaced: 34, hard_score: 99, broken_count: 1, exceptions: [], exceptions_total: 0,
      broken: [{ rule: "room_double_booking", message: "C201 week 3 day 1 P2: HEM 242, MAT 112 §1", request_ids: [518, 738], explained: true, reason: "Bölüm başkanı onayı, tek seferlik", by_name: "Administrator", at: null }],
      headline: { tr: "682/716 ders yerleşti · 1 kesin kural bozuk (1 gerekçeli zorunlu taşıma)", en: "x" },
    },
  },
};

/** a board import: the same rule once per room × week (the backend caps the list at 200) */
const perInstance = {
  ...raw,
  id: 1,
  is_active: false,
  stats: {
    placed: 700, events_total: 719,
    truth: {
      ...raw.stats.truth, hard_score: 0, broken_count: 200,
      broken: Array.from({ length: 200 }, (_, i) => ({
        rule: "locked_room", request_ids: [600 + (i % 40)], explained: false, reason: null, by_name: null, at: null,
        message: `ING 202 §${10 + (i % 40)}: locked to A${101 + (i % 9)}, placed in B203 in week(s) [${1 + (i % 15)}]`,
        message_tr: `ING 202 §${10 + (i % 40)}: kilitli derslik A${101 + (i % 9)}, yerleştiği derslik B203 in ${1 + (i % 15)}. hafta`,
      })),
      headline: { tr: "700/719 ders yerleşti · 200 kesin kural bozuk", en: "x" },
    },
  },
};

afterEach(() => vi.unstubAllGlobals());

describe("broken-rule banner (R1-M-05)", () => {
  it("names the published run's broken rule and the reason", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(raw), { status: 200, headers: { "Content-Type": "application/json" } })));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="tr">
          <BrokenRulesBanner runId={7} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const banner = await screen.findByTestId("run-broken-banner");
    expect(banner).toHaveTextContent("Yayımdaki program 1 kesin kuralı bozuyor (katı puan 99)");
    expect(banner).toHaveTextContent("derslik çakışması");
    expect(banner).toHaveTextContent("Bölüm başkanı onayı, tek seferlik");
  });

  it("groups 200 per-instance entries into one line per rule with a count and the first class, Turkish throughout (#69)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(perInstance), { status: 200, headers: { "Content-Type": "application/json" } })));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="tr">
          <BrokenRulesBanner runId={1} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const banner = await screen.findByTestId("run-broken-banner");
    const items = banner.querySelectorAll("li");
    expect(items.length).toBeLessThanOrEqual(3);
    expect(items[0]).toHaveTextContent("planlayıcının kilitli dersliği · 40 ders, ör. ING 202 §10");
    expect(banner.textContent).not.toContain(" in ");
    const alert = banner.querySelector("[role=alert]")!;
    expect(alert.textContent!.length).toBeLessThanOrEqual(200);
    expect(alert).toHaveTextContent("Çalıştırma #1 200 kesin kuralı bozuyor (katı puan 0)");
    expect(banner.querySelector("[role=status]")).toBe(banner.querySelector("ul"));
  });

  it("phones: one collapsed line with the report link (#69)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(perInstance), { status: 200, headers: { "Content-Type": "application/json" } })));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="tr">
          <BrokenRulesBanner runId={1} compact />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const banner = await screen.findByTestId("run-broken-banner");
    expect(banner.querySelectorAll("li")).toHaveLength(0);
    expect(banner).toHaveTextContent("200 kesin kural bozuluyor");
    expect(screen.getByTestId("run-broken-report")).toHaveTextContent("Raporda gör");
    expect(screen.getByTestId("run-broken-report").className).toContain("pointer-coarse:min-h-11");
  });
});

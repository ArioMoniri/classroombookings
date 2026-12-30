/** #220: the published privacy notice can be read without signing in, in the reader's language or, without one, in Turkish. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ answer: null as unknown, asked: [] as unknown[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/api/client", async (orig) => {
  const real = await orig<typeof import("@/lib/api/client")>();
  return {
    ...real,
    request: async (path: string, opts: { query?: unknown } = {}) => {
      state.asked.push([path, opts.query]);
      if (state.answer instanceof Error) throw state.answer;
      return state.answer;
    },
  };
});

import { PrivacyNoticePage } from "./notice-page";

const notice = (language: string) => ({ id: 3, version: 2, language, title: "Aydınlatma metni", body_md: "## Hangi veriler\n\n- Ad", published_at: "2026-12-29T22:30:00" });
const renderIt = (locale: "tr" | "en") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale={locale}>
        <PrivacyNoticePage />
      </I18nProvider>
    </QueryClientProvider>,
  );

describe("/privacy-notice", () => {
  beforeEach(() => {
    state.asked = [];
  });

  it("shows the notice with its version and Istanbul date, asked for in the reader's language", async () => {
    state.answer = notice("tr");
    renderIt("tr");
    expect(await screen.findByRole("heading", { level: 1, name: "Aydınlatma metni" })).toBeInTheDocument();
    expect(await screen.findByText("Hangi veriler")).toBeInTheDocument();
    expect(screen.getByTestId("notice-version")).toHaveTextContent("Sürüm 2 · 30 Aralık 2026 tarihinde yayımlandı");
    expect(state.asked).toEqual([["/public/privacy-notice", { lang: "tr" }]]);
    expect(screen.queryByTestId("notice-fallback")).toBeNull();
  });

  it("says that the Turkish text is shown when there is no English one, and marks its language", async () => {
    state.answer = notice("tr");
    renderIt("en");
    expect(await screen.findByTestId("notice-fallback")).toHaveTextContent("the Turkish text is shown");
    expect(screen.getByTestId("notice-text")).toHaveAttribute("lang", "tr");
    expect(state.asked).toEqual([["/public/privacy-notice", { lang: "en" }]]);
  });

  it("says plainly that nothing is published; another failure is not called that", async () => {
    state.answer = new HttpError(404, "404", { detail: "not found" });
    const { unmount } = renderIt("tr");
    expect(await screen.findByTestId("notice-none")).toHaveTextContent("henüz bir aydınlatma metni yayımlamadı");
    unmount();
    state.answer = new HttpError(502, "502");
    renderIt("tr");
    expect(await screen.findByRole("alert")).toHaveTextContent("şu an yüklenemiyor");
    expect(screen.queryByTestId("notice-none")).toBeNull();
  });
});

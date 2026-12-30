/** W3E-01: the AI notice names the configured provider and region, or says there is none; it never guesses. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aiAdminApi, type AiDestination, type AiPlace } from "@/lib/api/ai-admin";
import { I18nProvider } from "@/lib/i18n/provider";
import { AiNotice } from "./ai-kit";

const place = (over: Partial<AiPlace> = {}): AiPlace => ({ provider: "azure_openai", label_tr: "Azure OpenAI", label_en: "Azure OpenAI", region: "westeurope", local: false, ...over });

function show(d: AiDestination | Error, locale: "tr" | "en" = "tr") {
  const spy = vi.spyOn(aiAdminApi, "destination").mockImplementation(() => (d instanceof Error ? Promise.reject(d) : Promise.resolve(d)));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale={locale}>
        <AiNotice feature="chat" />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return spy;
}
afterEach(() => vi.restoreAllMocks());

describe("AiNotice", () => {
  it("names the provider and region of its own feature, and the fallback", async () => {
    const spy = show({ feature: "chat", primary: place(), fallback: place({ label_tr: "OpenAI", region: null }) });
    const line = await screen.findByTestId("ai-destination");
    expect(line).toHaveTextContent("Azure OpenAI (bölge: westeurope)");
    expect(line).toHaveTextContent("OpenAI (bölge kaydedilmemiş) kullanılır");
    expect(spy).toHaveBeenCalledWith("chat");
  });

  it("says a local server is the organisation's own", async () => {
    show({ feature: "chat", primary: place({ label_en: "OpenAI-compatible server", region: null, local: true }), fallback: null }, "en");
    expect(await screen.findByTestId("ai-destination")).toHaveTextContent("your organisation's own server");
  });

  it("says so when no provider is set up", async () => {
    show({ feature: "chat", primary: null, fallback: null });
    expect(await screen.findByTestId("ai-destination")).toHaveTextContent("ayarlı bir yapay zekâ sağlayıcısı yok");
  });

  it("claims nothing while the answer is missing", async () => {
    const spy = show(new Error("offline"));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(screen.getByTestId("ai-notice")).toBeInTheDocument();
    expect(screen.queryByTestId("ai-destination")).toBeNull();
  });
});

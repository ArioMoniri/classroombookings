import { afterEach, describe, expect, it, vi } from "vitest";
import { publishRefusals } from "@/components/runs/publish-run";
import { HttpError, request } from "./client";
import { crbsError } from "./crbs";
import { problemText, serverMessage } from "./error-text";
import { errorText, wave1Error } from "./wave1";

function answer(status: number, body: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })));
}
const refused = (): Promise<HttpError> => request("/x", { silent: true }).then(() => Promise.reject(new Error("answered")), (e: HttpError) => e);

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.lang = "";
});

describe("the words of a refusal on a Turkish page (L197)", () => {
  it("shows the server's Turkish sentence that sits beside an English detail", async () => {
    document.documentElement.lang = "tr";
    answer(404, { detail: "room not found", message_tr: "Derslik bulunamadı." });
    const e = await refused();
    expect(e.message).toBe("Derslik bulunamadı.");
    expect(e.raw).toBe("room not found");
    expect(serverMessage(e, "tr")).toBe("Derslik bulunamadı.");
    expect(serverMessage(e, "tr", true)).toBe("Derslik bulunamadı.");
    expect(errorText(wave1Error(e), "tr")).toBe("Derslik bulunamadı.");
    expect(crbsError(e).message).toBe("Derslik bulunamadı.");
  });

  it("falls back to a Turkish line for the status, never to the English detail", async () => {
    document.documentElement.lang = "tr";
    answer(422, { detail: "horizon must be positive" });
    const e = await refused();
    expect(e.message).toBe("Girilen bilgiler kabul edilmedi. Denetleyip yeniden deneyin.");
    expect(problemText(e, "tr")).toBeNull();
    answer(409, { detail: { code: "busy", message: "the row is busy" } });
    const coded = await refused();
    expect(errorText(wave1Error(coded), "tr")).toBe("İşlem şu anki durumla çakışıyor. Sayfayı yenileyip yeniden deneyin.");
  });

  it("keeps the English sentence on an English page", async () => {
    document.documentElement.lang = "en";
    answer(404, { detail: "room not found", message_tr: "Derslik bulunamadı." });
    const e = await refused();
    expect(e.message).toBe("room not found");
    expect(serverMessage(e, "en")).toBe("room not found");
  });

  it("shows the coded English sentence on an English page, not the status line (#250)", async () => {
    document.documentElement.lang = "en";
    answer(409, { detail: { code: "no_credentials", message_tr: "Önce anahtarı girin.", message_en: "Enter the key first." } });
    expect((await refused()).message).toBe("Enter the key first.");
    document.documentElement.lang = "tr";
    expect((await refused()).message).toBe("Önce anahtarı girin.");
  });

  it("keeps a text the server already wrote in Turkish, not an English one that quotes a Turkish name", () => {
    document.documentElement.lang = "tr";
    expect(new HttpError(503, "Bakım çalışması 14:00'te bitecek").message).toBe("Bakım çalışması 14:00'te bitecek");
    expect(new HttpError(409, "department Çocuk already exists").message).toBe("İşlem şu anki durumla çakışıyor. Sayfayı yenileyip yeniden deneyin.");
  });

  it("lists the publish guard's reasons in Turkish", () => {
    document.documentElement.lang = "tr";
    const detail = { message: "run cannot be published", message_tr: "Bu çalıştırma yayımlanamaz.", issues: ["run 12 breaks hard rules"], issues_tr: ["Kesin kuralları bozuyor."] };
    expect(publishRefusals(new HttpError(409, "409", { detail }))).toEqual(["Kesin kuralları bozuyor."]);
  });
});

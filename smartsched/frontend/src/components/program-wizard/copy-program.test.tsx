/** P19-C6: "Önceki programdan kopyala" in the wizard's first step adds an earlier programme's courses to the draft. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { Validation } from "@/lib/api/program-drafts";
import { I18nProvider } from "@/lib/i18n/provider";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const api = vi.hoisted(() => ({ copy: null as null | (() => unknown), asked: [] as unknown[] }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, o?: { query?: Record<string, unknown> }) => {
    if (path === "/faculties") return { items: [], total: 0 };
    if (path === "/program-drafts/copy-sources") {
      const items = [{ program_id: 9, program_name: "Moleküler Biyoloji ve Genetik Tezli Yüksek Lisans", term_id: 1, term_code: "2026-BAHAR", courses: 1, sections: 1 }];
      return o?.query?.q === "yok" ? { total: 0, items: [] } : { total: 1, items };
    }
    if (path === "/program-drafts/7/copy") {
      api.asked.push(o?.query);
      return api.copy!();
    }
    throw new Error(`unexpected ${path}`);
  },
}));

import { ProgramStep } from "./steps";
import { newPayload, type Payload } from "./wizard-model";

const copied = {
  program_id: 9, program_name: "MBG", term_id: 1, term_code: "2026-BAHAR",
  program: { faculty_id: 4, faculty_name: "Lisansüstü Eğitim Enstitüsü", prefix: "MBG", years: 2 },
  courses: [{ key: "c1x", course_id: 11, code: "MBG 534", name: "Proteomiks", t: 3, year: 1, sections: [{ key: "s1x", label: "1", enrolment: 75, enrolment_estimated: true }] }],
};

let current: Payload;
function Host() {
  const local = useRef(newPayload());
  const [p, setP] = useState(local.current);
  // like useWizard: the updater runs at once on the latest payload
  const update = (fn: (x: Payload) => Payload) => {
    local.current = fn(local.current);
    current = local.current;
    setP(local.current);
  };
  return <ProgramStep p={p} update={update} v={Validation.parse({ draft_id: 7, version: 1, can_commit: false, summary: {}, counts: {} })} termId={3} termCode="2027-BAHAR" draftId={7} />;
}
function mount(locale: "tr" | "en" = "tr") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><I18nProvider initialLocale={locale}><Host /></I18nProvider></QueryClientProvider>);
}

describe("copy from an earlier programme", () => {
  it("adds the courses, says the numbers are old, and can be taken back", async () => {
    api.copy = () => copied;
    mount();
    await userEvent.click(screen.getByRole("button", { name: "Önceki programdan kopyala" }));
    const option = await screen.findByTestId("copy-option");
    expect(option).toHaveTextContent("2026-BAHAR · 1 ders · 1 şube");
    await userEvent.click(option);
    await waitFor(() => expect(screen.queryByTestId("copy-dialog")).not.toBeInTheDocument());
    expect(api.asked).toEqual([{ program_id: 9, term_id: 1 }]);
    expect(current.courses.map((c) => c.code)).toEqual(["MBG 534"]);
    expect(current.program).toMatchObject({ faculty_id: 4, prefix: "MBG", name: "" });
    const [text, opts] = toast.success.mock.calls[0]!;
    expect(text).toContain("1 ders kopyalandı. Öğrenci sayıları geçmiş dönemindir");
    act(() => opts.action.onClick());
    expect(current.courses).toEqual([]);
  });

  it("shows why it could not copy and stays open", async () => {
    api.copy = () => {
      throw new HttpError(404, "x", { detail: { message: "MBG has no classes in 2026-BAHAR", message_tr: "yok" } });
    };
    mount("en");
    await userEvent.click(screen.getByTestId("wizard-copy"));
    await userEvent.click(await screen.findByTestId("copy-option"));
    expect(await screen.findByRole("alert")).toHaveTextContent("MBG has no classes in 2026-BAHAR");
    expect(screen.getByTestId("copy-dialog")).toBeInTheDocument();
    await userEvent.type(screen.getByTestId("copy-search"), "yok");
    expect(await screen.findByTestId("copy-none")).toHaveTextContent("No programme matches.");
  });
});

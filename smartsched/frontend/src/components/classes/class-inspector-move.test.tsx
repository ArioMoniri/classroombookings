/**
 * FL-R13-ADM-003: right after "Yine de taşı" the panel said "room overlap: A 204 with #98" beside the green "free"
 * checks of the old place, until a reload. A placement's checks belong to that placement: a move asks again at once,
 * for the moved row, and the old answer is not shown meanwhile.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { assignment } from "@/test/fixtures/calendar-index";
import { I18nProvider } from "@/lib/i18n/provider";
import { classesApi, ClassDetail } from "@/lib/api/classes";
import { ClassInspector, type InspectorProps } from "./class-inspector";

const check = (state: "ok" | "fail", tr: string, en: string) => ({ key: "room", state, text: { tr, en } });
const answer = (c: ReturnType<typeof check>, issues: unknown[] = []) =>
  ClassDetail.parse({
    row: { id: 42, kind: "meeting", course_code: "BME 102", req: {}, definitive: {}, placement: null, placement_status: "placed", provenance: { kind: "planning_list" }, issues },
    checks: [c],
  });
const FREE = answer(check("ok", "A 204 bu saatte boş", "A 204 is free at this time"));
const TAKEN = answer(check("fail", "A 204 bu saatte MAT 112 ile dolu", "A 204 is taken by MAT 112 at this time"));

const before = assignment({ id: 9, mr: 42, label: "BME 102 §1", day: 1, sp: 1, ep: 3, rooms: [4], size: 150 });
const after = { ...before, day: 3, reasons: ["room overlap: A 204 with #98"] };
const props = (a: InspectorProps["assignment"]): InspectorProps => ({
  termId: 1, runId: 5, kind: "meetings", assignment: a, roomName: () => "A 204", roomCap: () => 156, allWeeks: [1, 2],
  surface: "calendar", onClose: vi.fn(), appear: false, labelOf: (id) => (id === 98 ? "MAT 112 §1" : null),
}); // prettier-ignore
const tree = (ui: ReactNode, qc: QueryClient) => (
  <QueryClientProvider client={qc}>
    <I18nProvider initialLocale="tr">{ui}</I18nProvider>
  </QueryClientProvider>
);

describe("the inspector right after a move (FL-R13-ADM-003)", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("asks again for the moved row, hides the old place's checks meanwhile, and names the other class", async () => {
    let release: (d: ClassDetail) => void = () => undefined;
    const detail = vi.spyOn(classesApi, "detail").mockResolvedValueOnce(FREE).mockImplementationOnce(() => new Promise((r) => (release = r)));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = render(tree(<ClassInspector {...props(before)} />, qc));
    expect(await screen.findByText("A 204 bu saatte boş")).toBeInTheDocument();
    expect(detail).toHaveBeenLastCalledWith(1, 42, "meetings", 5, 9);

    rerender(tree(<ClassInspector {...props(after)} />, qc));
    await waitFor(() => expect(detail).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("A 204 bu saatte boş")).toBeNull();
    expect(screen.getByTestId("inspector-checking")).toHaveTextContent("Yeni yer denetleniyor");
    expect(screen.getByTestId("class-inspector")).toHaveTextContent("A 204 bu saatte MAT 112 §1 ile dolu");
    expect(screen.getByTestId("class-inspector")).not.toHaveTextContent(/room overlap|#98/);

    release(TAKEN);
    expect(await screen.findByText("A 204 bu saatte MAT 112 ile dolu")).toBeInTheDocument();
    expect(screen.queryByTestId("inspector-checking")).toBeNull();
  });

  it("a joint lecture counts every programme's students against the seats", () => {
    vi.spyOn(classesApi, "detail").mockResolvedValue(FREE);
    render(tree(<ClassInspector {...props({ ...before, joint: [10], joint_size: 175 })} />, new QueryClient()));
    expect(screen.getByTestId("inspector-room")).toHaveTextContent("175 öğrenci");
    expect(screen.getByTestId("inspector-joint")).toHaveTextContent("bu grup 150, bütün programlar birlikte 175 öğrenci");
  });
});

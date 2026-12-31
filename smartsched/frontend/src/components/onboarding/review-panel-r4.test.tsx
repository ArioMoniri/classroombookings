/** Round-4 flow loop, lane FE-2: #94 (accept-all confirms, badge 0, focus kept) and #98 (44 px term inputs on touch). */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ReviewOut } from "@/lib/api/council";
import { I18nProvider } from "@/lib/i18n/provider";
import { PlanTermFields, ReviewPanel } from "./review-panel";

const open = ReviewOut.parse({
  job_id: 2,
  status: "REVIEW",
  blocking: 1,
  threshold: 0.8,
  plan: null,
  content: true,
  items: [{ id: "merge:0:1", kind: "merge", title: "PHAR 240 §1 iki dosyada: birleştirilsin mi?", blocking: true, decision: null, file_index: 0 }],
});
const decided = ReviewOut.parse({ ...open, status: "READY", blocking: 0, saved: 1, items: [{ ...open.items[0], decision: { action: "accept" } }] });

/** The flow around the panel: a decision answers with the decided review, "Farkı göster" sits below. */
function Harness({ onDecide }: { onDecide: (d: unknown) => void }) {
  const [review, setReview] = useState(open);
  return (
    <I18nProvider initialLocale="tr">
      <ReviewPanel
        review={review}
        busy={false}
        onDecide={(d) => {
          onDecide(d);
          setReview(decided);
        }}
      />
      <button type="button" data-testid="onboarding-diff-button">
        Farkı göster
      </button>
    </I18nProvider>
  );
}

describe("ReviewPanel · accept all blocking (FLT R4 #94)", () => {
  it("reads 0 engelleyen, confirms the saved count and moves focus off <body>", async () => {
    const onDecide = vi.fn();
    render(<Harness onDecide={onDecide} />);
    expect(screen.getByTestId("blocking-count")).toHaveTextContent("1 engelleyen");
    await userEvent.setup().click(screen.getByTestId("review-accept-all"));
    expect(onDecide).toHaveBeenCalledWith([{ id: "merge:0:1", action: "accept" }]);
    expect(screen.getByTestId("blocking-count")).toHaveTextContent("0 engelleyen");
    expect(screen.queryByTestId("review-accept-all")).toBeNull(); // the pressed button is gone…
    expect(screen.getByRole("status")).toHaveTextContent("1 karar kaydedildi");
    await waitFor(() => expect(document.activeElement).not.toBe(document.body)); // …and focus did not fall to <body>
    expect(document.activeElement).toBe(screen.getByTestId("onboarding-diff-button"));
  });
});

describe("ReviewPanel · one decision (motion audit #11)", () => {
  it("the pressed Onayla keeps the focus while the request runs", async () => {
    function Busy() {
      const [busy, setBusy] = useState(false);
      return (
        <I18nProvider initialLocale="tr">
          <ReviewPanel review={open} busy={busy} onDecide={() => setBusy(true)} />
        </I18nProvider>
      );
    }
    render(<Busy />);
    const accept = screen.getByRole("button", { name: "Onayla" });
    await userEvent.setup().click(accept);
    expect(accept).toHaveAttribute("aria-busy", "true");
    expect(accept).not.toHaveAttribute("disabled");
    expect(document.activeElement).toBe(accept);
  });
});

describe("ReviewPanel · long lists (L581)", () => {
  it("lists every item of a long kind, near the viewport, instead of stopping at 100", () => {
    const items = Array.from({ length: 140 }, (_, i) => ({ ...open.items[0], id: `merge:0:${i}` }));
    render(
      <I18nProvider initialLocale="tr">
        <ReviewPanel review={{ ...open, items }} busy={false} onDecide={() => undefined} />
      </I18nProvider>,
    );
    expect(document.querySelector("ul[data-virtual]")).toHaveAttribute("data-count", "140");
    expect(screen.queryAllByTestId(/^review-merge:/).length).toBeLessThan(140);
  });
});

describe("PlanTermFields (FLT R4 #98, MOBILE M-02)", () => {
  it("gives the three inputs the 44 px coarse-pointer height", () => {
    render(
      <I18nProvider initialLocale="tr">
        <PlanTermFields value={{ code: "2026-BAHAR", name: "Bahar 2026", weekCount: 14 }} existing={false} onChange={() => undefined} />
      </I18nProvider>,
    );
    for (const id of ["term-code", "term-name", "term-weeks"]) expect(screen.getByTestId(id).className).toContain("pointer-coarse:h-11");
    expect(screen.getByTestId("term-code").className).toContain("pointer-coarse:text-base");
  });
});

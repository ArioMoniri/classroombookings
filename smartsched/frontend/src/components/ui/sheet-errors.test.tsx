/**
 * #336 (FL-R16-ACA-003): a refused press in a sheet brings the first error into view and gives it the focus. At 200 %
 * zoom the errors of the wish sheet were drawn under its sticky footer and the press looked dead.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { Sheet, SheetContent, SheetFooter, SheetTitle } from "./sheet";

type Kind = "field" | "alert" | "late" | "none";
function Form({ kind }: { kind: Kind }) {
  const [tried, setTried] = useState(false);
  return (
    <>
      <SheetTitle>Tercih</SheetTitle>
      <p data-slot="alert" data-tone="warning">Uyarı</p>
      <textarea aria-label="Not" aria-invalid={(tried && kind === "field") || undefined} />
      {tried && kind !== "none" ? <div data-slot="alert" data-tone="error" data-testid="err">Olmadı</div> : null}
      <SheetFooter>
        <button type="button" onClick={() => (kind === "late" ? window.setTimeout(() => setTried(true), 200) : setTried(true))}>Gönder</button>
      </SheetFooter>
    </>
  );
}
const show = (kind: Kind) =>
  render(
    <I18nProvider initialLocale="tr">
      <Sheet open>
        <SheetContent>
          <Form kind={kind} />
        </SheetContent>
      </Sheet>
    </I18nProvider>,
  );
const press = async () => {
  const b = await screen.findByRole("button", { name: "Gönder" });
  b.focus();
  fireEvent.click(b);
  return b;
};

describe("#336 the first error of a sheet after a refused press", () => {
  it("a field marked invalid comes before the summary", async () => {
    const seen = vi.fn();
    Element.prototype.scrollIntoView = seen;
    show("field");
    await press();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveFocus());
    expect(seen.mock.contexts).toContain(screen.getByRole("textbox"));
  });
  it("an error alert takes the focus, also when the server's answer comes later", async () => {
    show("late");
    await press();
    await waitFor(() => expect(screen.getByTestId("err")).toHaveFocus());
  });
  it("the same refusal again: the error is shown again", async () => {
    show("alert");
    await press();
    await waitFor(() => expect(screen.getByTestId("err")).toHaveFocus());
    await press();
    await waitFor(() => expect(screen.getByTestId("err")).toHaveFocus());
  });
  it("no error: the focus stays on the button", async () => {
    show("none");
    const b = await press();
    await act(async () => void (await new Promise((r) => setTimeout(r, 150))));
    expect(b).toHaveFocus();
  });
});

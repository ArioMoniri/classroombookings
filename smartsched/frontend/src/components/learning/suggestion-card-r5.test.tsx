/**
 * Flow-loop round 5 on the suggestion card:
 *  #116 a fifth reject chip "Diğer neden" reveals a labelled field with the focus in it; its Reddet sends the text;
 *  #117 on a phone the weight menu, the snooze options and the reject reasons are bottom sheets (M-04), desktop keeps
 *       the dropdown menus;
 *  #115 a working button keeps the focus (aria-busy, no `disabled`).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PHONE } from "@/components/moderation/use-media";
import { I18nProvider } from "@/lib/i18n/provider";
import { suggestion } from "./learning-model.test";
import { SuggestionCard } from "./suggestion-card";

const orig = window.matchMedia;
const phone = (on: boolean) => {
  window.matchMedia = ((query: string) => ({ matches: query === PHONE ? on : false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as typeof window.matchMedia;
};
afterEach(() => {
  window.matchMedia = orig;
});

function card(over: Partial<Parameters<typeof SuggestionCard>[0]> = {}) {
  const props = { s: suggestion(), canAct: true, onAccept: vi.fn(), onReject: vi.fn(), onSnooze: vi.fn(), ...over };
  const view = render(
    <I18nProvider initialLocale="tr">
      <SuggestionCard {...props} />
    </I18nProvider>,
  );
  return { ...props, view };
}

describe("reject reasons · 'Diğer neden' (#116)", () => {
  it("offers the chip, reveals a labelled field with the focus in it and sends the typed reason", async () => {
    const p = card();
    fireEvent.click(screen.getByTestId("suggestion-reject"));
    const other = screen.getByTestId("dismiss-other");
    expect(other).toHaveTextContent("Diğer neden");
    fireEvent.click(other);
    const field = screen.getByLabelText("Diğer neden");
    expect(field).toHaveAttribute("data-testid", "dismiss-other-text");
    expect(document.activeElement).toBe(field);
    expect(screen.getByTestId("dismiss-other-send")).toBeDisabled(); // nothing typed yet
    await userEvent.type(field, "Oda değişti");
    fireEvent.click(screen.getByTestId("dismiss-other-send"));
    expect(p.onReject).toHaveBeenCalledWith("Oda değişti");
  });
  it("Enter in the field sends too; an empty field sends nothing", async () => {
    const p = card();
    fireEvent.click(screen.getByTestId("suggestion-reject"));
    fireEvent.click(screen.getByTestId("dismiss-other"));
    const field = screen.getByTestId("dismiss-other-text");
    await userEvent.type(field, "{Enter}");
    expect(p.onReject).not.toHaveBeenCalled();
    await userEvent.type(field, "Bina kapandı{Enter}");
    expect(p.onReject).toHaveBeenCalledWith("Bina kapandı");
  });
});

describe("phone: card menus are bottom sheets (#117, MOBILE M-04)", () => {
  it("Ertele opens a dialog sheet with 44 px options, the first one focused; a tap snoozes", async () => {
    phone(true);
    const p = card();
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByTestId("suggestion-snooze"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAttribute("data-testid", "suggestion-snooze-sheet");
    expect(dialog).toHaveAttribute("data-variant", "sheet");
    const opts = within(dialog).getAllByRole("button").filter((b) => b.dataset.testid?.startsWith("snooze-"));
    expect(opts).toHaveLength(3);
    for (const o of opts) expect(o.className).toMatch(/\bh-11\b/);
    await vi.waitFor(() => expect(document.activeElement).toBe(opts[0]));
    fireEvent.click(within(dialog).getByTestId("snooze-P7D"));
    expect(p.onSnooze).toHaveBeenCalledWith("P7D");
  });
  it("the weight arrow opens a sheet with the weights (and the persistent choice for an administrator)", async () => {
    phone(true);
    const p = card({ onAcceptPersistent: vi.fn() });
    fireEvent.click(screen.getByTestId("suggestion-weight"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAttribute("data-testid", "suggestion-weight-sheet");
    expect(within(dialog).getByTestId("suggestion-accept-persistent")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByTestId("weight-low"));
    expect(p.onAccept).toHaveBeenCalledWith(2);
  });
  it("Reddet opens the reasons in a sheet, 'Diğer neden' included", async () => {
    phone(true);
    const p = card();
    fireEvent.click(screen.getByTestId("suggestion-reject"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAttribute("data-testid", "suggestion-reject-sheet");
    expect(within(dialog).getByTestId("dismiss-other")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByTestId("dismiss-stale"));
    expect(p.onReject).toHaveBeenCalledWith("Artık geçerli değil");
  });
  it("desktop keeps the dropdown menu for Ertele", async () => {
    phone(false);
    card();
    await userEvent.click(screen.getByTestId("suggestion-snooze"));
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a working card keeps the focus (#115)", () => {
  it("busy: Kabul et reads aria-busy, is not `disabled` and stays the active element", () => {
    const { view } = card();
    const accept = screen.getByTestId("suggestion-accept");
    accept.focus();
    view.rerender(
      <I18nProvider initialLocale="tr">
        <SuggestionCard s={suggestion()} canAct busy onAccept={vi.fn()} onReject={vi.fn()} onSnooze={vi.fn()} />
      </I18nProvider>,
    );
    expect(accept).toHaveAttribute("aria-busy", "true");
    expect(accept).not.toHaveAttribute("disabled");
    expect(document.activeElement).toBe(accept);
    expect(screen.getByTestId("suggestion-card")).toHaveAttribute("aria-busy", "true");
  });
});

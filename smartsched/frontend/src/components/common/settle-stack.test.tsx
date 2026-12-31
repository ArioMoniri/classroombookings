/**
 * FL-R20-ADM-003: a column of cards whose queries answer one after another. While a card can still change its height
 * nothing is painted below it, so no painted card ever moves; what stands above it stays on screen.
 */
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { HELD_BACK, SettleStack, Settling, SettlingCard } from "./settle-stack";
import { SETTLE_CAP_MS } from "./settle-gate";

const held = (id: string) => screen.getByTestId(id).closest(HELD_BACK) !== null;
const settled = () => act(async () => {}); // the observer answers in a microtask

function Page({ first, second }: { first: boolean; second: boolean }) {
  return (
    <I18nProvider initialLocale="en">
      <SettleStack data-testid="stack">
        <h1 data-testid="title">Title</h1>
        <section data-testid="one">{first ? <SettlingCard title="Solver" rows={2} data-testid="one-loading" /> : <p>solver</p>}</section>
        <section data-testid="two" data-settling={second || undefined}>
          two
        </section>
        <section data-testid="three">three</section>
      </SettleStack>
    </I18nProvider>
  );
}

describe("SettleStack: nothing is painted below a card that can still grow", () => {
  afterEach(() => vi.useRealTimers());

  it("the title and the first unsettled card are on screen, everything below waits, then follows card by card", async () => {
    const { rerender } = render(<Page first second />);
    expect(held("title")).toBe(false);
    expect(held("one")).toBe(false);
    expect(held("two")).toBe(true);
    expect(held("three")).toBe(true);
    // the first card settles: the second one shows (it may still grow), the third waits for it
    rerender(<Page first={false} second />);
    await settled();
    expect(held("two")).toBe(false);
    expect(held("three")).toBe(true);
    rerender(<Page first={false} second={false} />);
    await settled();
    expect(held("three")).toBe(false);
    expect(screen.getByTestId("stack")).not.toHaveAttribute("data-holding");
  });

  it("held cards are mounted (their queries run); a later loading state hides nothing again", async () => {
    const { rerender } = render(<Page first second={false} />);
    expect(screen.getByTestId("three")).toBeInTheDocument();
    rerender(<Page first={false} second={false} />);
    await settled();
    rerender(<Page first second />);
    await settled();
    expect(held("three")).toBe(false);
  });

  it("one slow query holds the page for SETTLE_CAP_MS at most: then only its own card is a placeholder", () => {
    vi.useFakeTimers();
    render(<Page first second={false} />);
    act(() => vi.advanceTimersByTime(SETTLE_CAP_MS - 10));
    expect(held("three")).toBe(true);
    act(() => vi.advanceTimersByTime(20));
    expect(held("three")).toBe(false);
    expect(screen.getByTestId("one-loading")).toBeInTheDocument();
  });

  it("nested stacks: what follows the inner stack waits for all of it", () => {
    render(
      <SettleStack>
        <SettleStack>
          <p data-testid="in-one">a</p>
          <Settling when />
          <p data-testid="in-two">b</p>
        </SettleStack>
        <p data-testid="after">c</p>
      </SettleStack>,
    );
    expect(held("in-one")).toBe(false);
    expect(held("in-two")).toBe(true);
    expect(held("after")).toBe(true);
  });

  it("the class that hides them says the same as HELD_BACK; `below` keeps it to the widths where the cards are one column", () => {
    render(
      <>
        <SettleStack data-testid="always" className="flex gap-4" />
        <SettleStack data-testid="lg" below="lg" />
        <SettleStack data-testid="xl" below="xl" />
      </>,
    );
    const rule = "data-holding:[&>:is([data-settling],:has([data-settling]))~*]:hidden";
    expect(screen.getByTestId("always").className.split(" ")).toEqual(expect.arrayContaining(["flex", "gap-4", rule]));
    expect(screen.getByTestId("lg")).toHaveClass(`max-lg:${rule}`);
    expect(screen.getByTestId("lg")).not.toHaveClass(rule);
    expect(screen.getByTestId("xl")).toHaveClass(`max-xl:${rule}`);
  });
});

describe("SettlingCard: the card's own heading at once, its fields as placeholders", () => {
  it("shows the title and the description, says that it loads, and grows with the text size (no px height, no clipping)", () => {
    render(
      <I18nProvider initialLocale="en">
        <SettlingCard title="Solver" description="Defaults of a run" rows={3} data-testid="card" />
      </I18nProvider>,
    );
    const card = screen.getByTestId("card");
    expect(card).toHaveAttribute("data-settling");
    expect(card).toHaveAttribute("aria-busy", "true");
    expect(card).toHaveTextContent("Solver");
    expect(card).toHaveTextContent("Defaults of a run");
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(card.querySelectorAll("[data-slot=settling-row]")).toHaveLength(3);
    expect(card.innerHTML).not.toMatch(/(?<!max-)h-\[\d+px\]/);
  });
});

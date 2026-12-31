/**
 * R19 ACA-001: a popup trapped the Tab key of the popup opened from it (React events bubble through portals), so the
 * second button of a confirmation on a sheet could not be reached. Every nesting the app has, Tab both ways, and Esc
 * back to the control that opened it.
 */
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { DateField } from "@/components/ui/date-field";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { I18nProvider } from "@/lib/i18n/provider";

const settled = () => act(() => new Promise<void>((r) => setTimeout(r, 60)));
const button = (name: string) => screen.getByRole("button", { name });

function Confirm({ children }: { children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>opener</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent role="alertdialog" data-testid="confirm" showCloseButton={false}>
          <DialogTitle>Sure</DialogTitle>
          <DialogDescription>text</DialogDescription>
          <input aria-label="reason" />
          <button>no</button>
          <button>yes</button>
          {children}
        </DialogContent>
      </Dialog>
    </>
  );
}

const onSheet = (inner: ReactNode) => (
  <Sheet open>
    <SheetContent data-testid="below">
      <SheetTitle>Booking</SheetTitle>
      <SheetDescription>text</SheetDescription>
      <button>first below</button>
      {inner}
      <button>last below</button>
    </SheetContent>
  </Sheet>
);
const onDialog = (inner: ReactNode) => (
  <Dialog open>
    <DialogContent data-testid="below">
      <DialogTitle>Form</DialogTitle>
      <DialogDescription>text</DialogDescription>
      <button>first below</button>
      {inner}
      <button>last below</button>
    </DialogContent>
  </Dialog>
);
const show = async (ui: ReactNode) => {
  render(<I18nProvider initialLocale="tr">{ui}</I18nProvider>);
  await settled();
  return userEvent.setup();
};

describe.each([["a sheet", onSheet], ["a dialog", onDialog]])("on %s", (_, below) => {
  it("a confirmation keeps Tab and Shift+Tab, and Esc returns to its opener", async () => {
    const user = await show(below(<Confirm />));
    button("opener").focus();
    await user.keyboard("{Enter}");
    await settled();
    screen.getByLabelText("reason").focus();
    for (const name of ["no", "yes"]) {
      await user.tab();
      expect(button(name)).toHaveFocus();
    }
    await user.tab();
    expect(screen.getByLabelText("reason")).toHaveFocus();
    await user.tab({ shift: true });
    expect(button("yes")).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("confirm")).toBeNull());
    await waitFor(() => expect(button("opener")).toHaveFocus());
    expect(screen.getByTestId("below")).toBeInTheDocument();
  });

  it("a popover keeps Tab among its own controls and gives it back to the popup below", async () => {
    const user = await show(
      below(
        <Popover>
          <PopoverTrigger>opener</PopoverTrigger>
          <PopoverContent data-testid="pop">
            <button>one</button>
            <button>two</button>
          </PopoverContent>
        </Popover>,
      ),
    );
    button("opener").focus();
    await user.keyboard("{Enter}");
    await settled();
    button("one").focus();
    await user.tab();
    expect(button("two")).toHaveFocus();
    await user.tab({ shift: true });
    expect(button("one")).toHaveFocus();
    button("two").focus();
    await user.tab();
    await settled();
    expect(screen.getByTestId("below")).toContainElement(document.activeElement as HTMLElement);
    button("opener").focus();
  });

  it("Esc in a menu, a select and a date picker returns to the control, and the popup below stays", async () => {
    const user = await show(
      below(
        <>
          <DropdownMenu>
            <DropdownMenuTrigger>menu</DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem>a</DropdownMenuItem>
              <DropdownMenuItem>b</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Select defaultValue="x">
            <SelectTrigger aria-label="select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="x">x</SelectItem>
              <SelectItem value="y">y</SelectItem>
            </SelectContent>
          </Select>
          <DateField id="d" value="2027-02-08" onChange={() => undefined} />
        </>,
      ),
    );
    const date = document.querySelector<HTMLElement>('[data-slot="date-field"] button')!;
    for (const [opener, role] of [[button("menu"), "menu"], [screen.getByRole("combobox", { name: "select" }), "listbox"], [date, "grid"]] as const) {
      opener.focus();
      await user.keyboard("{Enter}");
      await settled();
      expect(await screen.findByRole(role), role).toBeInTheDocument();
      expect(opener).not.toHaveFocus();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole(role)).toBeNull());
      await waitFor(() => expect(opener).toHaveFocus());
      expect(screen.getByTestId("below")).toBeInTheDocument();
    }
  });

  it("Tab in the date picker of the popup moves inside the calendar first", async () => {
    const user = await show(below(<DateField id="d" value="2027-02-08" onChange={() => undefined} />));
    const date = document.querySelector<HTMLElement>('[data-slot="date-field"] button')!;
    date.focus();
    await user.keyboard("{Enter}");
    await settled();
    const grid = await screen.findByRole("grid");
    const pop = grid.closest<HTMLElement>('[role="dialog"], [data-slot="popover-content"]')!;
    const first = pop.querySelector<HTMLElement>("button")!;
    first.focus();
    await user.tab();
    expect(pop).toContainElement(document.activeElement as HTMLElement);
    expect(first).not.toHaveFocus();
  });
});

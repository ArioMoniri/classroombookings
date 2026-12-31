/** FL-R18-ACA-003: the palette's hidden heading stayed on the page after it closed and took 56 px of a phone's width. */
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { Command, CommandDialog, CommandInput } from "./command";

const palette = (open: boolean) => (
  <div data-testid="shell">
    <CommandDialog open={open} onOpenChange={() => undefined} title="Komut paleti" description="Ara">
      <Command>
        <CommandInput />
      </Command>
    </CommandDialog>
  </div>
);

it("the heading is in the dialog and leaves nothing on the page", () => {
  const { rerender } = render(palette(false));
  expect(screen.getByTestId("shell")).toBeEmptyDOMElement();
  rerender(palette(true));
  expect(screen.getByRole("dialog", { name: "Komut paleti" })).toHaveAccessibleDescription("Ara");
  expect(screen.getByTestId("shell").querySelector('[data-slot="dialog-header"]')).toBeNull();
});

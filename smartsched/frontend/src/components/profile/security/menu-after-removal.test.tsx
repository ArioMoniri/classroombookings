/** Pod run #293: a menu opened within the 320 ms before `focusAfter` places the focus must stay open. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { focusAfter } from "@/components/bookings/focus-after";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

it("a menu opened right after a removal stays open and its item takes the click", async () => {
  render(
    <>
      <h3 tabIndex={-1}>Geçiş anahtarları</h3>
      <DropdownMenu>
        <DropdownMenuTrigger>Seçenekler</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Kaldır</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>,
  );
  focusAfter(["h3"]);
  await userEvent.setup().click(screen.getByText("Seçenekler"));
  const item = await screen.findByText("Kaldır");
  await new Promise((done) => setTimeout(done, 600));
  expect(item).toBeInTheDocument();
  expect(screen.getByText("Geçiş anahtarları")).not.toHaveFocus();
});

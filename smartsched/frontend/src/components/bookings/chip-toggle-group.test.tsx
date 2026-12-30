/** FL-R19-NAI-005: the period chips are one tab stop; the arrows walk, Space and Enter toggle. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it } from "vitest";
import { ChipToggleGroup } from "./chip-toggle-group";

function Host() {
  const [on, setOn] = useState([1]);
  return (
    <>
      <ChipToggleGroup items={[0, 1, 2, 3].map((i) => ({ id: i, label: `P${i + 1}`, selected: on.includes(i) }))} onToggle={(i) => setOn((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]))} />
      <input aria-label="note" />
    </>
  );
}

it("one tab stop on the first chosen chip; arrows, Home and End move; Space and Enter toggle", async () => {
  const user = userEvent.setup();
  render(<Host />);
  const chip = (n: number) => screen.getByRole("button", { name: `P${n}` });
  await user.tab();
  expect(chip(2)).toHaveFocus();
  await user.keyboard("{ArrowRight}");
  expect(chip(3)).toHaveFocus();
  expect(chip(3)).toHaveAttribute("aria-pressed", "false");
  await user.keyboard(" ");
  expect(chip(3)).toHaveAttribute("aria-pressed", "true");
  await user.keyboard("{End}{ArrowRight}");
  expect(chip(1)).toHaveFocus();
  await user.keyboard("{ArrowLeft}{Home}{Enter}");
  expect(chip(1)).toHaveAttribute("aria-pressed", "true");
  await user.tab();
  expect(screen.getByLabelText("note")).toHaveFocus();
  await user.tab({ shift: true });
  expect(chip(1)).toHaveFocus();
});

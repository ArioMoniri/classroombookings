/** DateField `invalid`: the caller's validity (a server 409 on this field) lands on the input itself as aria-invalid. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { DateField } from "./date-field";

const mount = (invalid?: boolean) =>
  render(
    <I18nProvider initialLocale="tr">
      <DateField value="2027-02-04" onChange={() => undefined} invalid={invalid} data-testid="df" aria-label="Tarih" />
    </I18nProvider>,
  );

describe("DateField invalid", () => {
  it("sets aria-invalid on the input when the caller says so, nothing otherwise", () => {
    mount(true);
    expect(screen.getByTestId("df")).toHaveAttribute("aria-invalid", "true");
  });

  it("a valid field has no aria-invalid; unparsable text still marks it on its own", async () => {
    mount(false);
    const input = screen.getByTestId("df");
    expect(input).not.toHaveAttribute("aria-invalid");
    await userEvent.clear(input);
    await userEvent.type(input, "abc");
    await userEvent.tab();
    expect(input).toHaveAttribute("aria-invalid", "true");
  });
});

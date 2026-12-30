/** DateField `invalid`: the caller's validity (a server 409 on this field) lands on the input itself as aria-invalid. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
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

  it("a real date outside min / max names the days that can be chosen; unreadable text stays invalid (#224)", async () => {
    render(
      <I18nProvider initialLocale="tr">
        <DateField value="2026-12-30" min="2026-12-23" max="2027-04-29" onChange={() => undefined} data-testid="df" aria-label="Tarih" />
      </I18nProvider>,
    );
    const input = screen.getByTestId("df");
    await userEvent.clear(input);
    await userEvent.type(input, "01.01.2030{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("23.12.2026 ile 29.04.2027 arasında bir gün seçin");
    await userEvent.clear(input);
    await userEvent.type(input, "abc{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("Geçersiz tarih");
  });

  it("a default that arrives late does not replace a date that is being typed", async () => {
    const onChange = vi.fn();
    const field = (value: string) => (
      <I18nProvider initialLocale="tr">
        <DateField value={value} onChange={onChange} data-testid="df" aria-label="Tarih" />
      </I18nProvider>
    );
    const { rerender } = render(field(""));
    const input = screen.getByTestId("df");
    await userEvent.type(input, "18.02.2026");
    rerender(field("2026-02-16"));
    expect(input).toHaveValue("18.02.2026");
    await userEvent.tab();
    expect(onChange).toHaveBeenCalledWith("2026-02-18");
    // left alone, the field follows its value again
    rerender(field("2026-02-20"));
    expect(input).toHaveValue("20.02.2026");
  });
});

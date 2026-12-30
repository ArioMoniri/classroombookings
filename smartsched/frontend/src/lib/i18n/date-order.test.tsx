/**
 * FL-R15-ADM-003 / NAI-003: English shows and reads every numeric date day first, as the organisation's date patterns
 * do ("04/02/2027" is 4 February). `scripts/check-design.mjs` refuses a bare date input and a date formatted with the
 * short locale code ("en" is American to Intl).
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { DateField, formatDateField, parseDateField } from "@/components/ui/date-field";
import { rangeTitle } from "@/components/timetable/model/dates";
import { intlLocale } from "@/lib/i18n";
import { I18nProvider } from "@/lib/i18n/provider";
import { formatDate } from "@/lib/time";

it("Intl gets a day-first English", () => {
  expect(new Intl.DateTimeFormat(intlLocale("en"), { timeZone: "UTC" }).format(new Date("2027-02-04T00:00:00Z"))).toBe("04/02/2027");
  expect(formatDate("2027-02-04", "en")).toBe("4 Feb");
  expect(rangeTitle("2027-02-01", "2027-02-07", "en")).toBe("1–7 February 2027");
});

it("the date field writes and reads English day first, whatever tag it is given", () => {
  for (const tag of ["en", "en-GB", "en-US"]) {
    expect(formatDateField("2027-02-04", tag)).toBe("04/02/2027");
    expect(parseDateField("4/2/2027")).toBe("2027-02-04");
    expect(parseDateField("2027-02-04")).toBe("2027-02-04");
    expect(parseDateField("2/25/2027")).toBeNull();
  }
});

it("typing 4/2/2027 in English means 4 February", async () => {
  const onChange = vi.fn();
  render(
    <I18nProvider initialLocale="en">
      <DateField value="" onChange={onChange} data-testid="df" aria-label="Date" />
    </I18nProvider>,
  );
  const input = screen.getByTestId("df");
  expect(input).toHaveAttribute("placeholder", "dd/mm/yyyy");
  await userEvent.type(input, "4/2/2027");
  await userEvent.tab();
  expect(onChange).toHaveBeenCalledWith("2027-02-04");
});

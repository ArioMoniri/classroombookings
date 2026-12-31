import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { LinkResult } from "./steps";

const show = (https: string) => render(<I18nProvider initialLocale="tr"><LinkResult urls={{ https }} name="Derslerim" /></I18nProvider>);

it("offers the calendars only for a link they can reach (FL-R20-ACA-001)", () => {
  const { unmount } = show("https://panel.uni.edu.tr/api/v1/calendar/feeds/x.ics");
  for (const k of ["apple", "google", "outlook"]) expect(screen.getByTestId(`cal-link-${k}`)).toBeInTheDocument();
  unmount();
  show("/api/v1/calendar/feeds/x.ics");
  for (const k of ["apple", "google", "outlook"]) expect(screen.queryByTestId(`cal-link-${k}`)).toBeNull();
  expect(screen.getByTestId("cal-link-no-url")).toBeInTheDocument();
});

/** #188: the approval deadline is a time on the organisation's clock, sent with its offset. The screen shows that clock,
 *  as the periods beside it, also in a browser of another zone (here New York). */
process.env.TZ = "America/New_York";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { dateFormatter } from "@/components/bookings/date-format";
import { I18nProvider } from "@/lib/i18n/provider";
import { ApprovalRequest } from "@/lib/api/wave1";
import { RequestTimeline } from "./request-parts";

const req = (expires_at: string) =>
  ApprovalRequest.parse({
    id: 1, status: "PENDING", step: 1, steps: 1, room_id: 7, room_name: "A 202", requester_name: "P. T.", requested_at: "2027-01-28T08:00:00", expires_at,
    bookings: [{ id: 3, type: "single", room_name: "A 202", weekday: 4, period_id: 7, term_id: 1, date: expires_at.slice(0, 10), start_period: 7, end_period: 7, period_name: "P7", time_start: "13:30", time_end: "14:15", status: "PENDING", room_id: 7 }],
    decisions: [], approvers: [], competing: [],
  });

const show = (expires: string, locale: "tr" | "en") =>
  render(
    <I18nProvider initialLocale={locale}>
      <RequestTimeline req={req(expires)} fmt={dateFormatter({ pattern_weekday: "EEE d MMM" }, locale)} />
    </I18nProvider>,
  );

describe("#188 the deadline of a request", () => {
  it.each([
    ["Istanbul", "2027-02-04T13:30:00+03:00", "Per 4 Şub 13:30"],
    ["Berlin, winter", "2027-02-04T13:30:00+01:00", "Per 4 Şub 13:30"],
    ["Berlin, summer", "2027-07-01T13:30:00+02:00", "Per 1 Tem 13:30"],
  ])("reads the start of the period: %s", (_zone, expires, text) => {
    show(expires, "tr");
    expect(screen.getByTestId("request-timeline")).toHaveTextContent(text);
  });

  it("moments of the server (UTC without a zone) stay in the reader's own time", () => {
    show("2027-02-04T13:30:00+03:00", "en");
    expect(screen.getByTestId("request-timeline")).toHaveTextContent("Thu 28 Jan 03:00");
  });
});

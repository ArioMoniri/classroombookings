import { afterEach, expect, it, vi } from "vitest";
import { changePassword } from "./shell-extra";

/** The backend ends every token on a password change; the proxy puts this device's continued session into the cookie and
 *  answers `signed_out: false` (route.test.ts). */
const backend = (answer: object) => {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify(answer), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
  return urls;
};
afterEach(() => vi.unstubAllGlobals());

it("#298: no second sign-in from the page: with two-step login on it is a challenge, not a session", async () => {
  const urls = backend({ ok: true, signed_out: false });
  expect(await changePassword({ current_password: "a", new_password: "b" })).toEqual({ ok: true, signedOut: false });
  expect(urls).toEqual(["/api/v1/auth/change-password"]);
});

it("says so when this device was signed out too", async () => {
  backend({ ok: true, signed_out: true });
  expect(await changePassword({ current_password: null, new_password: "b" })).toEqual({ ok: true, signedOut: true });
});

// @vitest-environment node
/**
 * docs/SECURITY.md F3: the same-origin API handler forwards the client address nginx wrote (`x-forwarded-for`,
 * `x-real-ip`) so the backend's per-address sign-in caps count the browser, not the frontend container.
 */
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

import { GET, POST } from "./route";

let seen: Request[] = [];
beforeEach(() => {
  seen = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (req: Request) => {
      seen.push(req);
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function ctx(...path: string[]) {
  return { params: Promise.resolve({ path }) };
}

describe("API proxy route: client address", () => {
  it("forwards x-forwarded-for and x-real-ip as nginx sent them", async () => {
    const req = new NextRequest("http://app.test/api/v1/auth/password-reset/confirm", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9", "x-real-ip": "203.0.113.9" },
      body: JSON.stringify({ token: "t", password: "p" }),
    });
    await POST(req, ctx("auth", "password-reset", "confirm"));
    expect(seen).toHaveLength(1);
    expect(seen[0]!.headers.get("x-forwarded-for")).toBe("203.0.113.9");
    expect(seen[0]!.headers.get("x-real-ip")).toBe("203.0.113.9");
  });

  it("sends nothing it did not receive", async () => {
    await GET(new NextRequest("http://app.test/api/v1/health"), ctx("health"));
    expect(seen[0]!.headers.get("x-forwarded-for")).toBeNull();
    expect(seen[0]!.headers.get("x-real-ip")).toBeNull();
  });
});

describe("#298: a password change continues this device", () => {
  const post = async (answer: object, status = 200) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(answer), { status, headers: { "content-type": "application/json" } })));
    return POST(new NextRequest("http://app.test/api/v1/auth/change-password", { method: "POST", body: "{}" }), ctx("auth", "change-password"));
  };

  it("puts the session into the cookie and never into the page's answer", async () => {
    const token = ["continued", "session"].join("-");
    const out = await post({ ok: true, signed_out: true, session: { access_token: token, token_type: "bearer", expires_in: 1234 } });
    expect(await out.json()).toEqual({ ok: true, signed_out: false });
    const cookie = out.headers.getSetCookie().join("\n");
    expect(cookie).toContain(`=${token};`);
    expect(cookie).toMatch(/Max-Age=1234/);
    expect(cookie).toMatch(/HttpOnly/i);
  });

  it("without a session it says that this device is signed out; a refusal passes through", async () => {
    expect(await (await post({ ok: true, signed_out: true })).json()).toEqual({ ok: true, signed_out: true });
    const refused = await post({ detail: "current password is wrong" }, 403);
    expect(refused.status).toBe(403);
    expect(refused.headers.getSetCookie()).toEqual([]);
  });
});

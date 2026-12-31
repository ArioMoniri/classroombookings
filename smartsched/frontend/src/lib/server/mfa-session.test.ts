// AU-17 (AU-B API.md §1, §5, §7): the generic proxy no longer answers 502 for a second step; the challenge goes into
// the httpOnly ss_mfa cookie, verify / reset / invite answers set the session, and ss_td travels as X-Trusted-Device.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (jar.has(n) ? { value: jar.get(n) } : undefined) }) }));
vi.mock("@/lib/server/config", () => ({ AUTH_COOKIE: "smartsched_token", COOKIE_MAX_AGE: 43200, backendBaseUrl: () => "http://api.test" }));

const { POST } = await import("@/app/api/v1/[...path]/route");
const { NextRequest } = await import("next/server");

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const call = (path: string, body: unknown) => POST(new NextRequest(`http://web.test/api/v1/${path}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://web.test" } }), { params: Promise.resolve({ path: path.split("/") }) });
const cookieOf = (res: Response, name: string) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`)) ?? null;

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  jar.clear();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const sentHeaders = (i = 0) => new Headers((fetchMock.mock.calls[i][0] as Request).headers);

describe("generic proxy (AU-17)", () => {
  it("auth/login with a second step: 200, methods only, the challenge in ss_mfa; ss_td forwarded", async () => {
    jar.set("ss_td", "TD1");
    fetchMock.mockResolvedValueOnce(json(200, { access_token: null, expires_in: 0, mfa_required: true, challenge_token: "SECRET-CH", mfa_methods: ["totp"] }));
    const res = await call("auth/login", { username: "behcet", password: "x" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ status: "mfa", methods: ["totp"], masked: "be•••" });
    expect(JSON.stringify(body)).not.toContain("SECRET");
    expect(cookieOf(res, "ss_mfa")).toMatch(/HttpOnly/i);
    expect(sentHeaders().get("x-trusted-device")).toBe("TD1");
    expect(sentHeaders().get("origin")).toBe("http://web.test");
  });

  it("verify answers set the session and ss_td and strip the tokens", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { access_token: "JWT", expires_in: 3600, trusted_device_token: "TD2", trusted_device_days: 7 })).mockResolvedValueOnce(json(200, { id: 5 }));
    const res = await call("auth/mfa/verify", { challenge_token: "c", code: "123456" });
    const body = await res.json();
    expect(body).toMatchObject({ status: "signed_in", user: { id: 5 } });
    expect(JSON.stringify(body)).not.toMatch(/JWT|TD2/);
    expect(cookieOf(res, "smartsched_token")).toMatch(/smartsched_token=JWT/);
    expect(cookieOf(res, "ss_td")).toMatch(/Max-Age=604800/);
  });

  it("reset confirm and invite acceptance: session.access_token becomes the cookie", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { ok: true, user_id: 3, session: { access_token: "JWT3", expires_in: 3600 } })).mockResolvedValueOnce(json(200, { id: 3 }));
    let res = await call("auth/password-reset/confirm", { token: "abcdefgh", password: "a long sentence" });
    expect(await res.json()).toMatchObject({ status: "signed_in", ok: true });
    expect(cookieOf(res, "smartsched_token")).toMatch(/JWT3/);
    fetchMock.mockResolvedValueOnce(json(200, { ok: true, email: "a@b.c", session: { access_token: "JWT4", expires_in: 3600 } })).mockResolvedValueOnce(json(200, { id: 4 }));
    res = await call("auth/sso/invites/tok123/password", { password: "a long sentence" });
    expect(cookieOf(res, "smartsched_token")).toMatch(/JWT4/);
  });

  it("auth/login in the grace period: the session cookie plus mfa_setup_required / grace passed through", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { access_token: "JWT5", expires_in: 3600, mfa_setup_required: true, mfa_grace_until: "2026-11-01T00:00:00", mfa_setup_methods: ["totp", "passkey"] })).mockResolvedValueOnce(json(200, { id: 5 }));
    const res = await call("auth/login", { username: "behcet", password: "x" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ user: { id: 5 }, mfa_setup_required: true, mfa_grace_until: "2026-11-01T00:00:00", mfa_setup_methods: ["totp", "passkey"] });
    expect(cookieOf(res, "smartsched_token")).toMatch(/JWT5/);
  });

  it("auth/login with neither a token nor a second step is still a 502", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { access_token: null }));
    const res = await call("auth/login", { username: "behcet", password: "x" });
    expect(res.status).toBe(502);
  });
});

describe("#215: the new session is recorded with the browser that signed in", () => {
  const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
  const FROM = { "user-agent": UA, "x-forwarded-for": "203.0.113.9", "x-real-ip": "203.0.113.9" };
  const OK = { access_token: "JWT", expires_in: 3600 };
  const post = async (url: string, body: unknown, headers: Record<string, string>) => {
    const req = new NextRequest(`http://web.test${url}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", origin: "http://web.test", ...headers } });
    if (url.startsWith("/api/auth/mfa/")) {
      const step = await import("@/app/api/auth/mfa/[step]/route");
      return step.POST(req, { params: Promise.resolve({ step: url.split("/").pop()! }) });
    }
    return POST(req, { params: Promise.resolve({ path: url.replace("/api/v1/", "").split("/") }) });
  };
  /** the headers of the token's first use, `GET /auth/me`: the backend labels the session row from them */
  const firstUse = () => {
    const call = fetchMock.mock.calls.find((c) => String(c[0] instanceof Request ? c[0].url : c[0]).endsWith("/auth/me"))!;
    return new Headers(call[0] instanceof Request ? call[0].headers : (call[1] as RequestInit).headers);
  };
  it.each([
    ["the sign-in form", "/api/auth/mfa/login", { identifier: "a.k", password: "x" }, OK],
    ["the proxied login", "/api/v1/auth/login", { username: "a.k", password: "x" }, OK],
    ["the SSO ticket", "/api/v1/auth/sso/exchange", { ticket: "t" }, OK],
    ["a second step", "/api/v1/auth/mfa/verify", { challenge_token: "c", code: "123456" }, OK],
    ["a new password", "/api/v1/auth/password-reset/confirm", { token: "abcdefgh", password: "a long sentence" }, { ok: true, session: OK }],
  ])("%s", async (_name, url, body, answer) => {
    fetchMock.mockResolvedValueOnce(json(200, answer)).mockResolvedValueOnce(json(200, { id: 5 }));
    const res = await post(url, body, FROM);
    expect(res.status).toBe(200);
    const h = firstUse();
    expect(h.get("authorization")).toBe("Bearer JWT");
    expect(h.get("user-agent")).toBe(UA);
    expect(h.get("x-forwarded-for")).toBe("203.0.113.9");
    expect(h.get("x-real-ip")).toBe("203.0.113.9");
  });
  it("a script keeps its own name, and a request without one gets none invented", async () => {
    fetchMock.mockResolvedValueOnce(json(200, OK)).mockResolvedValueOnce(json(200, { id: 5 }));
    await post("/api/v1/auth/login", { username: "a.k", password: "x" }, { "user-agent": "curl/8.5.0" });
    expect(firstUse().get("user-agent")).toBe("curl/8.5.0");
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(json(200, OK)).mockResolvedValueOnce(json(200, { id: 5 }));
    await post("/api/auth/mfa/login", { identifier: "a.k", password: "x" }, {});
    expect(firstUse().get("user-agent")).toBeNull();
  });
});

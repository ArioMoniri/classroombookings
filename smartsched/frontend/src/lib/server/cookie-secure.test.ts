import { afterEach, describe, expect, it, vi } from "vitest";
import { cookieSecure } from "./cookie-secure";

const over = (proto?: string) => cookieSecure(new Headers(proto ? { "x-forwarded-proto": proto } : {}));

afterEach(() => vi.unstubAllEnvs());

describe("cookieSecure (COOKIE_SECURE)", () => {
  it("unset: always in production, never in development", () => {
    vi.stubEnv("COOKIE_SECURE", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(over("http")).toBe(true);
    vi.stubEnv("NODE_ENV", "development");
    expect(over("https")).toBe(false);
  });

  it("auto: what the browser used; Secure when nobody says", () => {
    vi.stubEnv("COOKIE_SECURE", "auto");
    vi.stubEnv("NODE_ENV", "production");
    expect(over("http")).toBe(false);
    expect(over("https")).toBe(true);
    expect(over("https, http")).toBe(true);
    expect(over()).toBe(true);
  });

  it("true and false are fixed", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("COOKIE_SECURE", "false");
    expect(over("https")).toBe(false);
    vi.stubEnv("COOKIE_SECURE", "true");
    expect(over("http")).toBe(true);
  });
});

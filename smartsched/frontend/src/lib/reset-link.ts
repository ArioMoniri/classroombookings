/** The one-time code of an e-mailed password reset link (#444), read from the address and taken out of it. */
type Place = Pick<Location, "pathname" | "search" | "hash">;

/** `#token=…`, or `?token=…` of a mail sent before the code moved behind the `#`. */
export function linkCode(at: Place): string {
  return new URLSearchParams(at.hash.replace(/^#/, "")).get("token") ?? new URLSearchParams(at.search).get("token") ?? "";
}

/** The same address without the code; every other parameter stays. */
export function withoutLinkCode(at: Place): string {
  const q = new URLSearchParams(at.search);
  q.delete("token");
  const h = new URLSearchParams(at.hash.replace(/^#/, ""));
  const had = h.has("token");
  h.delete("token");
  const hash = had ? h.toString() : at.hash.replace(/^#/, "");
  return `${at.pathname}${q.size ? `?${q}` : ""}${hash ? `#${hash}` : ""}`;
}

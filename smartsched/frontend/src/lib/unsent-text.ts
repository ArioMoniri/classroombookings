"use client";
/**
 * Text typed into a page and not saved yet, kept over the end of a session (#303).
 *
 * - Written only when a session ends (the 401 redirect, "Şimdi yeniden giriş yap", a reload after the end), never while
 *   the person types, into this tab's sessionStorage, for at most {@link KEEP_MS}.
 * - Belongs to one person: the stored user id must be the one who signs in, else it is deleted unread. Signing out
 *   deletes it too.
 * - Never a credential: no password field (also not one whose text is being shown), one-time code, key or token.
 * - A field is filled in again only on the same page and only when it still shows what it showed before the person
 *   typed; the rest (a field in a dialog, another record in the form) is offered for copying instead.
 */
const KEY = "smartsched.unsentText";
export const KEEP_MS = 12 * 60 * 60_000;
const MAX_FIELDS = 40;
const MAX_CHARS = 20_000;
const TYPES = new Set(["text", "email", "tel", "url", "number", "date", "time", "month", "week"]);
const CREDENTIAL = /pass(word|code|phrase)|parola|şifre|secret|gizli|token|api.?key|anahtar|credential|\botp\b|kurtarma|recovery/i;

type TextField = HTMLInputElement | HTMLTextAreaElement;
export interface KeptField {
  /** which field: tag, type, its id / name / test id / label, and its place among equal ones */
  key: string;
  /** its label, for the list of texts that could not be put back */
  label: string;
  value: string;
  /** what it showed before the person typed */
  was: string;
  /** it sat in a dialog: which record that was is not in the address, so it is never filled in by itself */
  offer?: boolean;
}
interface Stored {
  user: string;
  path: string;
  at: number;
  fields: KeptField[];
}

/* ------------------------------------------------------------------------------------- what was typed */

const before = new WeakMap<Element, string>();
const secret = new WeakSet<Element>();
const typed = new Set<TextField>();

const isField = (el: EventTarget | null): el is TextField => el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;

/** The visible name of a field. */
export function fieldLabel(el: TextField): string {
  const by = el.getAttribute("aria-labelledby");
  const named = by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ") : "";
  return (el.getAttribute("aria-label") || named || el.labels?.[0]?.textContent || el.placeholder || "").replace(/\s+/g, " ").trim().slice(0, 120);
}

function keepable(el: TextField): boolean {
  if (secret.has(el) || el.readOnly || el.disabled || el.closest("[data-no-keep], [cmdk-root]")) return false;
  if (el instanceof HTMLInputElement && !TYPES.has(el.type)) return false;
  if (/password|one-time-code|^cc-/.test(el.autocomplete)) return false;
  return !CREDENTIAL.test([el.id, el.name, el.dataset.testid ?? "", fieldLabel(el)].join(" "));
}

/** ids React or base-ui made up differ from page load to page load */
const madeUp = (id: string) => /^[:«_]|^(base-ui|radix)/.test(id) || /[:«»]/.test(id);

function baseKey(el: TextField): string {
  const name = (el.id && !madeUp(el.id) && `#${el.id}`) || el.name || el.dataset.testid || fieldLabel(el);
  return `${el.tagName.toLowerCase()}:${el.type}:${name}`;
}

const allFields = (): TextField[] => [...document.querySelectorAll<TextField>("input, textarea")];

function keyOf(el: TextField): string {
  const base = baseKey(el);
  return `${base}:${allFields().filter((x) => baseKey(x) === base).indexOf(el)}`;
}

/** Notes which fields the person changes, and from what. Returns the way to stop. */
export function watchTyping(): () => void {
  const onFocus = (e: Event) => {
    const el = e.target;
    if (!isField(el)) return;
    if (el.type === "password") secret.add(el);
    if (!before.has(el)) before.set(el, el.value);
  };
  const onInput = (e: Event) => {
    const el = e.target;
    // a field that was filled in by script has no "before"
    if (!isField(el) || !before.has(el)) return;
    if (el.type === "password") secret.add(el);
    typed.add(el);
  };
  document.addEventListener("focusin", onFocus, true);
  document.addEventListener("input", onInput, true);
  return () => {
    document.removeEventListener("focusin", onFocus, true);
    document.removeEventListener("input", onInput, true);
    typed.clear();
  };
}

function collect(): KeptField[] {
  const out: KeptField[] = [];
  for (const el of typed) {
    if (!el.isConnected) {
      typed.delete(el);
      continue;
    }
    const was = before.get(el) ?? "";
    if (!el.value.trim() || el.value === was || !keepable(el)) continue;
    out.push({ key: keyOf(el), label: fieldLabel(el), value: el.value.slice(0, MAX_CHARS), was, ...(el.closest('[aria-modal="true"]') ? { offer: true } : {}) });
  }
  return out.slice(0, MAX_FIELDS);
}

/* ---------------------------------------------------------------------------------------- the store */

function write(s: Stored | null): void {
  try {
    if (s && s.fields.length) window.sessionStorage.setItem(KEY, JSON.stringify(s));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked or full: nothing is kept */
  }
}

function read(user: string): Stored | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Stored;
    if (s.user === user && Array.isArray(s.fields) && Date.now() - s.at < KEEP_MS) return s;
  } catch {
    /* unreadable: gone */
  }
  write(null); // someone else's, too old, or broken
  return null;
}

/** The session is over: keep what `user` typed on this page. Texts still waiting from the last time stay as offers. */
export function keepUnsent(user: string, path: string = `${window.location.pathname}${window.location.search}`): number {
  if (!user) return 0;
  const now = collect();
  const old = read(user)?.fields.filter((f) => !now.some((n) => n.key === f.key)).map((f) => ({ ...f, offer: true })) ?? [];
  const fields = [...now, ...old].slice(0, MAX_FIELDS);
  if (fields.length) write({ user, path, at: Date.now(), fields });
  return now.length;
}

export function clearUnsent(): void {
  typed.clear();
  write(null);
}

/** What is kept for `user`; anything of another person is deleted. */
export function unsentOf(user: string): { path: string; fields: KeptField[] } | null {
  const s = read(user);
  return s && { path: s.path, fields: s.fields };
}

/** The texts that are still kept after some went back into their fields (or were dismissed). */
export function setUnsent(user: string, fields: KeptField[]): void {
  const s = read(user);
  if (s) write({ ...s, fields });
}

/* ------------------------------------------------------------------------------------ putting it back */

/** Fills one field as if the person had typed it. `true` once the field shows the text. */
export function putBack(f: KeptField): boolean {
  const el = allFields().find((x) => keepable(x) && keyOf(x) === f.key);
  if (!el || el.closest('[aria-modal="true"]')) return false;
  if (el.value === f.value) return true;
  if (el.value !== f.was) return false;
  before.set(el, f.was);
  // React listens to the property it replaced on the element: the prototype's setter gets past it
  Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")?.set?.call(el, f.value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return false; // asked again: the page may still replace the field with loaded data
}

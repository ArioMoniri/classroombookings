"use client";
import { useEffect, useSyncExternalStore } from "react";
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
 * - A field that names its record (`data-keep`, with {@link useKept} in its form) is filled in when that record is
 *   opened again, on whichever page: the booking sheet of the same room, day and period (R15 NAI-002).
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
  /** the record it belongs to (`data-keep`): put back when that record's form is open again, see useKept */
  keep?: string;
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
  if (el.dataset.keep) return `${base}@${el.dataset.keep}`;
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
    const { keep, keepPlace } = el.dataset;
    const label = [fieldLabel(el), keep ? keepPlace : ""].filter(Boolean).join(" · ");
    out.push({ key: keyOf(el), label, value: el.value.slice(0, MAX_CHARS), was, ...(keep ? { keep } : el.closest('[aria-modal="true"]') ? { offer: true } : {}) });
  }
  return out.slice(0, MAX_FIELDS);
}

/* ---------------------------------------------------------------------------------------- the store */

/** who is signed in (`GET /auth/me`): kept text is handed to nobody else, and to nobody while this is not known */
let person = "";
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function setPerson(user: string): void {
  if (user === person) return;
  person = user;
  changed();
}

function write(s: Stored | null): void {
  try {
    if (s && s.fields.length) window.sessionStorage.setItem(KEY, JSON.stringify(s));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked or full: nothing is kept */
  }
  changed();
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
  const old = read(user)?.fields.filter((f) => !now.some((n) => n.key === f.key)).map((f) => (f.keep ? f : { ...f, offer: true })) ?? [];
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

/** The kept text of one record, read without touching the store (it is asked while rendering). */
export function keptFor(keep: string): string | null {
  if (!person || !keep || typeof window === "undefined") return null;
  try {
    const s = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as Stored | null;
    if (!s || s.user !== person || Date.now() - s.at >= KEEP_MS) return null;
    return s.fields.find((f) => f.keep === keep)?.value ?? null;
  } catch {
    return null;
  }
}

/** The record was saved: its kept text has done its work. */
export function dropKept(keep: string): void {
  const s = person ? read(person) : null;
  if (s?.fields.some((f) => f.keep === keep)) write({ ...s, fields: s.fields.filter((f) => f.keep !== keep) });
}

/** the records whose form is on screen now with their text in it */
const open = new Map<string, number>();

/**
 * The text kept for `keep` (its field carries `data-keep={keep}`), or `null`. It stays kept while the form is open and
 * after it was closed unsent; `dropKept` ends it. `shown`: the field is on screen, so the list of texts leaves it out.
 */
export function useKept(keep: string, shown = true): string | null {
  const kept = useSyncExternalStore(subscribe, () => keptFor(keep), () => null);
  const here = shown && kept !== null;
  useEffect(() => {
    if (!here) return;
    open.set(keep, (open.get(keep) ?? 0) + 1);
    changed();
    return () => {
      const n = (open.get(keep) ?? 1) - 1;
      if (n > 0) open.set(keep, n);
      else open.delete(keep);
      changed();
    };
  }, [keep, here]);
  return kept;
}

/** Of `fields`, those worth listing: not the ones that were saved since, nor those that stand in their open form. */
export function useListed(fields: KeptField[]): KeptField[] {
  const gone = (f: KeptField) => !!f.keep && (open.has(f.keep) || keptFor(f.keep) === null);
  const ids = useSyncExternalStore(subscribe, () => fields.filter((f) => !gone(f)).map((f) => f.key).join("\n"), () => "");
  const keys = new Set(ids.split("\n"));
  return fields.filter((f) => keys.has(f.key));
}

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
  // the date field takes a typed date when it is left
  if (el.closest('[data-slot="date-field"]')) el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  return false; // asked again: the page may still replace the field with loaded data
}

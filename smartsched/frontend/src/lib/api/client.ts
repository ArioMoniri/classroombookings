/**
 * Fetch wrapper: same-origin `/api/v1/*` (proxied by the Next route handler, which
 * attaches the JWT from the httpOnly cookie and forwards to the FastAPI backend).
 */
import type { z } from "zod";
import type { ApiError } from "./schemas";

/**
 * `ApiError` checked by hand (F-CH-1: client.ts is in every page's root main chunk through
 * instrumentation-client → ops; the zod schema pulled zod and the whole schema module in with it).
 */
function asApiError(json: unknown): ApiError | null {
  if (typeof json !== "object" || json === null) return null;
  const { detail, error_id } = json as { detail?: unknown; error_id?: unknown };
  if (error_id !== undefined && typeof error_id !== "string") return null;
  const okList = Array.isArray(detail) && detail.every((d) => typeof d === "object" && d !== null && typeof (d as { msg?: unknown }).msg === "string" && ((d as { loc?: unknown }).loc === undefined || (Array.isArray((d as { loc?: unknown }).loc) && ((d as { loc: unknown[] }).loc).every((x) => typeof x === "string" || typeof x === "number"))));
  if (typeof detail !== "string" && !okList) return null;
  return json as ApiError;
}

export const API_PREFIX = "/api/v1";

/* ---------------------------------------------------------------- the words of an error, in the page's language
 * L197: about forty screens show `error.message` as it is. The backend's plain refusals are English, so the message
 * is chosen here, once: Turkish pages get the server's Turkish sentence, else a plain Turkish line for the status.
 * This file stays free of the message dictionaries (it is in every page's first chunk), so the lines live here. */

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const said = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/** The language of the page (`<html lang>`, kept current by the I18nProvider); English where there is no page. */
export const pageIsTurkish = (): boolean => typeof document !== "undefined" && /^tr\b/i.test(document.documentElement.lang);

/** A text the server already wrote in Turkish (an organisation's maintenance notice, a localised import line). */
export const looksTurkish = (text: string): boolean => /[çğışöüÇĞİŞÖÜ]/.test(text) && !/\b(the|is|are|not|and|of|must|cannot|with|to|already|needs?)\b/i.test(text);

/** The Turkish sentence a refusal carries, wherever the endpoint puts it; null when it sent only English. */
function turkishOf(detail: unknown): string | null {
  const outer = obj(detail);
  const inner = obj(outer?.detail);
  for (const b of [inner, outer]) {
    const text = said(b?.message_tr) ?? said(b?.tr);
    if (text) return text;
  }
  const plain = said(detail) ?? said(outer?.detail);
  return plain && looksTurkish(plain) ? plain : null;
}

/**
 * The English sentence of a coded refusal (#250). FastAPI wraps a dict detail (`{detail: {code, message_en, …}}`), so
 * the message was the bare status line, "409 Conflict", on about forty screens and the reason stayed unseen.
 */
function englishOf(detail: unknown): string | null {
  const outer = obj(detail);
  for (const b of [obj(outer?.detail), outer]) {
    const text = said(b?.message_en) ?? said(b?.en) ?? said(b?.message);
    if (text) return text;
  }
  return null;
}
/** "409 Conflict": what is left when the body had no plain text. */
const STATUS_LINE = /^\d{3}(?: |$)/;

/** What a Turkish page says when the server gave no Turkish sentence. */
function turkishStatus(status: number, raw: string): string {
  if (raw.startsWith("Invalid response for ")) return "İşlem sunucuda tamamlandı ama yanıtı okunamadı. Sayfayı yenileyin.";
  if (status === 0) return "Sunucuya ulaşılamadı. Bağlantınızı denetleyip yeniden deneyin.";
  if (status === 401) return "Oturumunuz sona ermiş. Yeniden giriş yapın.";
  if (status === 403) return "Bu işlem için yetkiniz yok.";
  if (status === 404) return "Aradığınız kayıt bulunamadı.";
  if (status === 409) return "İşlem şu anki durumla çakışıyor. Sayfayı yenileyip yeniden deneyin.";
  if (status === 413) return "Dosya çok büyük.";
  if (status === 429) return "Çok fazla istek gönderildi. Biraz sonra yeniden deneyin.";
  if (status >= 500) return "Sunucuda bir sorun oluştu. Biraz sonra yeniden deneyin.";
  return "Girilen bilgiler kabul edilmedi. Denetleyip yeniden deneyin.";
}

export class HttpError extends Error {
  readonly status: number;
  readonly errorId: string | undefined;
  readonly detail: unknown;
  /** the server's own (English) text: for matching and for error reports, never for the screen */
  readonly raw: string;
  /** the server's Turkish sentence, when it sent one */
  readonly messageTr: string | null;
  constructor(status: number, message: string, detail?: unknown, errorId?: string, messageTr?: string | null) {
    const tr = messageTr ?? turkishOf(detail) ?? (looksTurkish(message) ? message : null);
    super(pageIsTurkish() ? (tr ?? turkishStatus(status, message)) : ((STATUS_LINE.test(message) ? englishOf(detail) : null) ?? message));
    this.name = "HttpError";
    this.status = status;
    this.detail = detail;
    this.errorId = errorId;
    this.raw = message;
    this.messageTr = tr;
  }
}

type Listener = (error: HttpError) => void;
const errorListeners = new Set<Listener>();

type UnauthorizedListener = (path: string) => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();
let signingOut = false;

/**
 * The person is signing out: the 401s of requests still on their way are expected and are not an expired session.
 * Without this the shell loaded /login?next=…&reason=expired over "Çıkış yaptınız". Ends with the next app shell.
 */
export function setSigningOut(on: boolean): void {
  signingOut = on;
}

/**
 * Every 401 (silent requests included): the session is gone (expired, revoked after a password change or a
 * sign-out elsewhere). The app shell subscribes and sends the user to /login?next=… instead of rendering
 * false empty states. Not for the sign-in call itself.
 */
export function onUnauthorized(listener: UnauthorizedListener): () => void {
  signingOut = false; // a shell that mounts belongs to a new session
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

/** UI layers (toaster, auth guard) subscribe here; keeps the client free of React. */
export function onApiError(listener: Listener): () => void {
  errorListeners.add(listener);
  return () => errorListeners.delete(listener);
}

export type Query = Record<string, string | number | boolean | null | undefined>;

export function buildUrl(path: string, query?: Query): string {
  const url = path.startsWith("/") ? `${API_PREFIX}${path}` : `${API_PREFIX}/${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === "") continue;
    params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

interface RequestOptions<T> {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Query;
  body?: unknown;
  /** multipart upload; body is ignored when set */
  formData?: FormData;
  schema?: z.ZodType<T>;
  signal?: AbortSignal;
  /** suppress global error toast (caller handles) */
  silent?: boolean;
}

const stripPrefix = (msg: string): string => msg.replace(/^(?:Value error|Assertion failed|Type error),\s*/i, "").trim();

async function parseError(res: Response): Promise<HttpError> {
  let detail: unknown;
  let message = `${res.status} ${res.statusText}`;
  let errorId: string | undefined;
  let messageTr: string | null = null;
  try {
    const json: unknown = await res.json();
    messageTr = said(obj(json)?.message_tr);
    const parsed = asApiError(json);
    if (parsed) {
      // the raw detail is kept (zod would strip a validator's `ctx` with its Turkish text, lib/api/error-text.ts)
      detail = (json as { detail: unknown }).detail;
      errorId = parsed.error_id;
      // T-R1-31: pydantic's "Value error, " prefix is never part of what a person reads
      message = typeof parsed.detail === "string" ? stripPrefix(parsed.detail) : parsed.detail.map((d) => stripPrefix(d.msg)).join("; ");
    } else {
      detail = json;
    }
  } catch {
    /* non-JSON error body */
  }
  return new HttpError(res.status, message, detail, errorId, messageTr);
}

export async function request<T = unknown>(path: string, opts: RequestOptions<T> = {}): Promise<T> {
  const { method = "GET", query, body, formData, schema, signal, silent } = opts;
  const headers: Record<string, string> = { Accept: "application/json" };
  let payload: BodyInit | undefined;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await fetch(buildUrl(path, query), { method, headers, body: payload, signal, credentials: "same-origin" });
  } catch (e) {
    const err = new HttpError(0, e instanceof Error ? e.message : "Network error");
    if (!silent) errorListeners.forEach((l) => l(err));
    throw err;
  }
  if (!res.ok) {
    const err = await parseError(res);
    if (res.status === 401 && !signingOut && !/^\/?auth\/(login|change-password)\b/.test(path)) unauthorizedListeners.forEach((l) => l(path));
    // FIX-K (HX12B-F06): a background read the role may not make never toasts "izni gerekiyor"; the screen that
    // asked shows its own no-access state. A refused action (POST / PUT / PATCH / DELETE) still toasts.
    const backgroundRefusal = res.status === 403 && method === "GET";
    if (!silent && !backgroundRefusal) errorListeners.forEach((l) => l(err));
    throw err;
  }
  if (res.status === 204) return undefined as T;
  const json: unknown = await res.json();
  if (!schema) return json as T;
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const err = new HttpError(500, `Invalid response for ${method} ${path}: ${parsed.error.issues[0]?.message ?? "schema mismatch"}`, parsed.error.issues);
    if (!silent) errorListeners.forEach((l) => l(err));
    throw err;
  }
  return parsed.data;
}

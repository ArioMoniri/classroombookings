"use client";
/**
 * The run's file exports as a download with the session (FLT R4 #101). The toolbar used to `window.open` the
 * export URL: a refused week (422) gave the admin a tab of raw JSON and a success an `about:blank` tab with no
 * word on the page. Now: one loading toast, `fetch` with the cookie session, then a blob saved under the server's
 * `Content-Disposition` name (R1-M-38 "smartsched-run7-hafta4.xlsx"); a 4xx/5xx becomes one error toast with the
 * backend's own sentence in the reader's language (`message_tr` / `message`, lib/api/wave1 `errorText`).
 */
import { toast } from "sonner";
import { HttpError } from "@/lib/api/client";
import { errorText, wave1Error } from "@/lib/api/wave1";

/** `filename*=UTF-8''…` (RFC 5987) first, then `filename="…"`; `fallback` when the header names nothing. */
export function fileNameFrom(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const star = /filename\*=(?:UTF-8|utf-8)''([^;]+)/.exec(disposition);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* malformed percent-encoding: try the plain name */
    }
  }
  const plain = /filename="?([^";]+)"?/.exec(disposition);
  return plain?.[1]?.trim() || fallback;
}

export interface DownloadExportOptions {
  locale: string;
  /** the loading toast's text while the file is prepared */
  busyLabel: string;
  /** the file name when the response carries no Content-Disposition */
  fallbackName: string;
}

/** Saves the export behind `url`; resolves with the file name, or `null` after an error toast (never throws). */
export async function downloadExport(url: string, opts: DownloadExportOptions): Promise<string | null> {
  const id = toast.loading(opts.busyLabel);
  let res: Response;
  try {
    res = await fetch(url, { method: "GET", credentials: "same-origin", headers: { Accept: "application/octet-stream, application/json" } });
  } catch (e) {
    toast.error(errorText(wave1Error(new HttpError(0, e instanceof Error ? e.message : "Network error")), opts.locale), { id });
    return null;
  }
  if (!res.ok) {
    let detail: unknown;
    let message = `${res.status} ${res.statusText}`.trim();
    try {
      const json: unknown = await res.json();
      detail = json;
      const d = (json as { detail?: unknown } | null)?.detail;
      if (typeof d === "string") message = d;
      else if (d && typeof d === "object" && typeof (d as { message?: unknown }).message === "string") message = (d as { message: string }).message;
    } catch {
      /* no JSON body: the status line stays */
    }
    toast.error(errorText(wave1Error(new HttpError(res.status, message, detail)), opts.locale), { id });
    return null;
  }
  const name = fileNameFrom(res.headers.get("Content-Disposition"), opts.fallbackName);
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  toast.success(name, { id });
  return name;
}

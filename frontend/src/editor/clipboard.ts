/**
 * clipboard.ts: the copy/paste clipboard for map features.
 *
 * It lives in the browser's localStorage (not the system clipboard), so you
 * can copy in one tab and paste in another, or after a page reload.
 * Whatever is read back is UNTRUSTED (anyone can edit localStorage), so it
 * goes through the same validation as an opened file; invalid items are dropped.
 */
import type { Feature } from "./types";
import { parseFeatures } from "./validate";

const CLIPBOARD_KEY = "cartex:clipboard:v1";

/** Remember these features for a later paste. Silently ignored if storage is unavailable. */
export function writeClipboard(features: readonly Feature[]): void {
  try {
    localStorage.setItem(CLIPBOARD_KEY, JSON.stringify({ version: 1, features }));
  } catch {
    /* storage full or disabled: copy just won't work */
  }
}

/** The copied features (validated), or an empty list. */
export function readClipboard(): Feature[] {
  try {
    const s = localStorage.getItem(CLIPBOARD_KEY);
    if (!s) return [];
    const raw: unknown = JSON.parse(s);
    if (typeof raw !== "object" || raw === null) return [];
    const list = (raw as { features?: unknown }).features;
    return Array.isArray(list) ? parseFeatures(list) : [];
  } catch {
    return [];
  }
}

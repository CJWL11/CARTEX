/**
 * io.ts: getting maps in and out of the browser as files.
 *
 *   exportJson  → downloads "my-map.cartex.json" (re-openable, full detail)
 *   importJson  → reads such a file back (validated: see validate.ts)
 *   exportPng   → renders the whole sheet to a high-resolution image
 */
import { Camera } from "./camera";
import type { ViewOptions } from "./store";
import { drawNorthArrow, drawScaleBar, drawTitleBlock, renderMap } from "./render";
import { parseDoc } from "./validate";
import type { MapDoc } from "./types";

const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_PNG_SIDE = 8000; // pixels; larger canvases fail in some browsers

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "map";
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportJson(doc: MapDoc): void {
  download(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }), `${slug(doc.title)}.cartex.json`);
}

export async function importJson(file: File): Promise<MapDoc> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error("File is too large (max 5 MB)");
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error("That file isn't valid JSON");
  }
  return parseDoc(raw);
}

export async function exportPng(doc: MapDoc, view: ViewOptions): Promise<void> {
  // Up to 2 pixels per metre, capped so huge maps still export.
  const ppm = Math.min(2, MAX_PNG_SIDE / Math.max(doc.width, doc.height));
  const w = Math.round(doc.width * ppm);
  const h = Math.round(doc.height * ppm);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Canvas not supported");

  const cam = new Camera();
  cam.scale = ppm;
  cam.x = 0;
  cam.y = 0;

  renderMap(g, doc, cam, w, h, { view, forExport: true });
  drawTitleBlock(g, doc.title);
  drawScaleBar(g, cam, 24, h - 48);
  drawNorthArrow(g, w - 40, 40);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not create the image");
  download(blob, `${slug(doc.title)}.png`);
}

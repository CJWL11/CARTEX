/**
 * icons.ts: toolbar icons as inline SVG (no external icon font, so the
 * strict Content-Security-Policy stays intact). Constant strings only:
 * never put user data in here.
 */
import type { ToolId } from "../editor/tools";

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS: Record<ToolId, string> = {
  select: svg('<path d="M5 3l14 8-6 2-2 6z"/>'),
  road: svg('<path d="M4 21C4 14 12 12 12 3M12 21c0-7 8-9 8-18"/><path d="M8 21C8 14 16 12 16 3" stroke-dasharray="2 3"/>'),
  river: svg('<path d="M3 6c3 3 6-3 9 0s6 3 9 0M3 12c3 3 6-3 9 0s6 3 9 0M3 18c2 2 4-2 6 0"/>'),
  treeline: svg('<circle cx="5" cy="10" r="2.6"/><circle cx="12" cy="8" r="2.6"/><circle cx="19" cy="10" r="2.6"/><path d="M5 12.6V19M12 10.6V19M19 12.6V19M2 19h20"/>'),
  contour: svg('<path d="M4 13c-1-5 3-9 8-9s9 3 8 8-4 8-9 8-6-2-7-7z"/><path d="M8 13c0-3 2-5 4.5-5s4.5 2 3.5 5-3 4-5 4-3-2-3-4z"/><circle cx="12" cy="12.6" r="0.9"/>'),
  woodland: svg('<circle cx="7" cy="9" r="3.4"/><path d="M7 12.4V15M16 4l4.5 8h-9zM16 12v3"/><circle cx="11.5" cy="18" r="2.6"/>'),
  water: svg('<path d="M5 11c0-4 4-6 8-5s7 3 6 7-3 6-8 6-6-3-6-8z"/><path d="M9 11c1-1 2 1 3 0s2 1 3 0M9 15c1-1 2 1 3 0"/>'),
  building: svg('<path d="M4 11l8-6 8 6v9H4z"/><path d="M10 20v-5h4v5"/>'),
  label: svg('<path d="M5 5h14M12 5v14M9 19h6"/>'),
  measure: svg('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'),
};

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
  road: svg('<path d="M8 3L5 21M16 3l3 18M12 4v3M12 10.5v3M12 17v3"/>'),
  river: svg('<path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0"/>'),
  treeline: svg('<circle cx="5" cy="12" r="2.6"/><circle cx="12" cy="12" r="2.6"/><circle cx="19" cy="12" r="2.6"/><path d="M2 18h20"/>'),
  contour: svg('<ellipse cx="12" cy="12" rx="9.5" ry="7"/><ellipse cx="12" cy="12" rx="5.5" ry="3.8"/><circle cx="12" cy="12" r="1"/>'),
  woodland: svg('<path d="M12 3l6 8h-3.5l4 6H5.5l4-6H6z"/><path d="M12 17v4"/>'),
  water: svg('<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>'),
  building: svg('<rect x="4" y="7" width="16" height="13"/><path d="M8 11h2M14 11h2M8 15h2M14 15h2"/>'),
  label: svg('<path d="M5 5h14M12 5v14M9 19h6"/>'),
  measure: svg('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'),
};

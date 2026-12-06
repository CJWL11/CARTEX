/**
 * icons.ts: toolbar icons as inline SVG (no external icon font, so the
 * strict Content-Security-Policy stays intact). Constant strings only:
 * never put user data in here.
 */
import type { ToolId } from "../editor/tools";

const svg = (body: string, join: "round" | "miter" | "bevel" = "round") =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="${join}" stroke-miterlimit="4" aria-hidden="true">${body}</svg>`;

export const ICONS: Record<ToolId, string> = {
  select: svg('<path d="M5 3l14 8-6 2-2 6z"/>'),
  // Road: a winding road narrowing into the distance, with a dashed centre line.
  road: svg('<path d="M1.5 20.6C5.5 20 9 18.6 9.4 16.6c.4-2-2.4-3.4-1-5.6C9.8 8.6 14 6.2 19.5 4.4" stroke-width="1.6"/><path d="M16.2 21.2c1.6-2 2-4.2.4-5.8-1.6-1.6-4.6-2.4-4.4-4.8.2-2.4 3.4-4.4 7.3-6.2" stroke-width="1.6"/><path d="M12.6 21c1.5-1.6 1.5-3.5.1-4.7-1.4-1.3-3.4-2.4-2.9-4.6.4-2 3.3-4.2 7.4-6.2" stroke-width="1.3" stroke-dasharray="1.9 1.9" stroke-linecap="butt"/>', "bevel"),
  // River: a winding channel between two banks, with reeds (cattails) on the bank.
  river: svg('<path d="M2 14.6c2.6-.6 4.4.4 6.3-.9 1.6-1.1 2-2.9 4.3-3.1 1.8-.2 3 .7 4.6.4"/><path d="M2 19.2c3.4.2 5.6-.6 7.6-2.2 1.5-1.2 2.6-2.4 4.8-2.5 2.3-.1 3.8.8 7.6-.2"/><path d="M7.6 17.1h2.2M13.4 13.2l1.6-.3" stroke-width="1.3"/><path d="M19.4 12.6V3.6M5.6 12.2V6.8M19.4 10c-.6-1.4-1.8-2.4-3-2.8" stroke-width="1.4"/><rect x="18.3" y="4.6" width="2.2" height="4.4" rx="1.1" fill="currentColor" stroke="none"/><rect x="4.7" y="7.4" width="1.8" height="3.2" rx=".9" fill="currentColor" stroke="none"/>', "bevel"),
  // Tree line: a row of round-headed trees on trunks, on slightly uneven ground.
  treeline: svg('<path d="M2.4 8.6c.1-1.8 1.4-3 3-3 1.7 0 2.9 1.4 2.8 3-.1 1.7-1.4 2.8-3 2.8-1.6 0-2.9-1.2-2.8-2.8zM9.1 7.2c0-1.8 1.3-3.1 3-3.1s3 1.3 2.9 3.1c-.1 1.7-1.3 2.9-3 2.9s-2.9-1.2-2.9-2.9zM15.8 8.8c.1-1.7 1.4-2.9 3-2.9 1.7.1 2.9 1.4 2.8 3-.1 1.6-1.4 2.7-3 2.7s-2.9-1.2-2.8-2.8z"/><path d="M5.4 11.4v8M12.1 10.1v9.3M18.7 11.6v7.8M5.4 15l-1.5-1.4M12.1 13.6l1.6-1.5M18.7 15.2l1.4-1.3"/><path d="M2 19.6l4.6-.4 5 .3 4.8-.3 5.6.3"/>', "miter"),
  // Contour: nested, irregular rings round a summit, like a real hill.
  contour: svg('<path d="M5.2 4.4c3.4-2 7.8-.6 9.8 2.6 1.3 2 3.5 2.4 4.8 4.6 1.6 2.8.3 6.8-3.1 7.8-3.3 1-5.7-.7-7.5-2.7-1.7-1.9-5.3-3.6-5.8-7.1-.2-2.1.4-4.2 1.8-5.2z"/><path d="M7.7 7.4c2-1.2 4.7-.3 5.9 1.7.8 1.3 2.4 1.9 3 3.4.7 1.9-.4 4-2.6 4.2-2 .2-3.3-1.1-4.6-2.5-1.3-1.4-3.6-2.2-3.4-4.4.1-1.1.7-1.9 1.7-2.4z"/><path d="M9.3 9.3c.9-.8 2.4-.6 2.9.4.5.9-.2 1.9-1.4 2.1-1.1.1-2-.6-2-1.5 0-.4.2-.7.5-1z"/>', "bevel"),
  // Woodland: a broadleaf, a tall canopy behind, a pointed fir, and grass tufts.
  woodland: svg('<path d="M10.7 7c.6-2.6 3.3-4.1 5.6-3 1.1.5 1.9 1.5 2.1 2.6"/><path d="M3.5 11.6c-.9-2.7.9-5.6 3.7-5.8 2.6-.2 4.4 2.1 3.9 4.6-.4 1.9-2 3.1-3.9 3.1H5.4c-.9 0-1.6-.8-1.9-1.9z"/><path d="M7.3 13.5V20M7.3 16.4l-1.6-1.5M7.3 15.2l1.4-1.2"/><path d="M17.2 6.2l3.4 5.6h-1.9l3 4.6h-9l3-4.6h-1.9z"/><path d="M17.2 16.4V20"/><path d="M2 20.2h20M10.6 20l.6-1.9.7 1.9M13 20l.5-1.5.6 1.5"/>', "miter"),
  // Water: three rolling waves.
  water: svg('<path d="M3 7.6c1.5-1.7 3-1.7 4.5 0s3 1.6 4.5 0 3-1.6 4.5 0 3 1.5 4.5-.2M3 12.2c1.5-1.7 3-1.6 4.5 0s3 1.7 4.5 0 3-1.6 4.5.1 3 1.5 4.5-.1M3 16.8c1.5-1.6 3-1.7 4.5 0s3 1.6 4.5 0 3-1.7 4.5 0 3 1.5 4.5-.2" stroke-width="2.1"/>'),
  building: svg('<path d="M4 11l8-6 8 6v9H4z"/><path d="M10 20v-5h4v5"/>'),
  label: svg('<path d="M5 5h14M12 5v14M9 19h6"/>'),
  measure: svg('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'),
};

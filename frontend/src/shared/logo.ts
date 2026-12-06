/**
 * logo.ts: the CARTEX mark. Two contour lines (the "map") on a deep teal
 * tile lit softly from above, with a vermillion point marking a location:
 * the pop of colour. Same artwork as public/favicon.svg; it is injected into
 * every [data-logo] element on every page by shared/chrome.ts.
 */
export const LOGO_SVG = `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="cartex-logo-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1d4029"/>
      <stop offset="1" stop-color="#0a1811"/>
    </linearGradient>
  </defs>
  <rect width="32" height="32" rx="9" fill="url(#cartex-logo-bg)"/>
  <rect x=".75" y=".75" width="30.5" height="30.5" rx="8.25" fill="none" stroke="#f3ead6" stroke-opacity=".14" stroke-width="1.5"/>
  <path d="M4 24C10 14 14 20 18 12S26 8 28 10" fill="none" stroke="#f3ead6" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M4 28C10 20 15 25 19 18S26 14 28 16" fill="none" stroke="#f3ead6" stroke-opacity=".45" stroke-width="1.5" stroke-linecap="round"/>
  <circle cx="18" cy="12" r="3" fill="#e34f2c"/>
</svg>`;

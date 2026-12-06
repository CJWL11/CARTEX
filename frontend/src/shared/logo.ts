/**
 * logo.ts: the CARTEX mark. Nested contour rings forming a hill on a teal
 * tile lit from above, with a vermillion point at the summit. Same artwork
 * as public/favicon.svg.
 */
export const LOGO_SVG = `<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="cartex-logo-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1f4c48"/>
      <stop offset="1" stop-color="#0b2422"/>
    </linearGradient>
  </defs>
  <rect width="32" height="32" rx="9" fill="url(#cartex-logo-bg)"/>
  <rect x=".75" y=".75" width="30.5" height="30.5" rx="8.25" fill="none" stroke="#f3ead6" stroke-opacity=".14" stroke-width="1.5"/>
  <path d="M5.5 20.5c0-6.5 5-12 11-12s10.5 4.5 10.5 9.5c0 5-4.5 8.5-10.5 8.5S5.5 25 5.5 20.5z" fill="none" stroke="#f3ead6" stroke-opacity=".32" stroke-width="1.4"/>
  <path d="M10 19.5c0-4 3-7.5 7-7.5s6.5 3 6.5 6c0 3.2-2.8 5.5-6.5 5.5S10 22.5 10 19.5z" fill="none" stroke="#f3ead6" stroke-opacity=".65" stroke-width="1.6"/>
  <path d="M14.3 18.6c0-1.9 1.4-3.4 3.2-3.4s3 1.4 3 2.9c0 1.6-1.3 2.7-3 2.7s-3.2-.8-3.2-2.2z" fill="none" stroke="#f3ead6" stroke-width="1.8"/>
  <circle cx="17.4" cy="18.4" r="1.7" fill="#e34f2c"/>
</svg>`;

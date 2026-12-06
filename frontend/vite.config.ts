/**
 * Vite config: the dev server and production bundler for the website.
 *
 * In development, `npm run dev` serves the site on http://localhost:5173
 * and forwards any /api/... request to the backend on port 3000.
 * The browser only ever talks to ONE address, the same setup as
 * production, where nginx does the forwarding instead.
 *
 * VITE_BASE: the URL folder the site lives in.
 *   - Normal hosting / dev: "/"
 *   - GitHub Pages:         "/CARTEX/"  (set by .github/workflows/pages.yml)
 */
import { defineConfig } from "vite";

export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  server: {
    port: 5173,
    strictPort: true,
    // Allow GitHub Codespaces' forwarded URLs (*.app.github.dev) to reach the dev server.
    allowedHosts: [".app.github.dev"],
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: "dist",
    // No source maps in production: they would publish our original source.
    sourcemap: false,
  },
});

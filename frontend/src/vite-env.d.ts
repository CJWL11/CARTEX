/// <reference types="vite/client" />

// Build-time settings (see vite.config.ts and .github/workflows/pages.yml).
interface ImportMetaEnv {
  readonly VITE_API_ENABLED?: string;
}

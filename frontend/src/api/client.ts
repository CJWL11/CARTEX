/**
 * client.ts: the ONE place the website talks to the backend.
 *
 * IMPORTANT for IP masking: every request uses a RELATIVE path ("/api/...").
 * The browser sends it to whatever domain the site was loaded from
 * (e.g. cartex.example.com, which is Cloudflare). The dedicated server's
 * real IP address never appears in the website's code, so nobody can
 * find it by reading the page source. Never put an IP address here.
 */

const API_BASE = "/api";

/**
 * Static preview builds (GitHub Pages) have no backend. The Pages workflow
 * sets VITE_API_ENABLED=false so the UI shows "Preview mode" instead of errors.
 */
export const API_ENABLED = import.meta.env.VITE_API_ENABLED !== "false";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000); // never hang forever

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...init.headers },
    });

    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

export interface MapSummary {
  id: string;
  title: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export const api = {
  health: () => request<{ status: string }>("/health"),
  listMaps: () => request<MapSummary[]>("/v1/maps"),
  createMap: (body: {
    title: string;
    description?: string;
    view: { center: [number, number]; zoom: number };
  }) => request<MapSummary>("/v1/maps", { method: "POST", body: JSON.stringify(body) }),
};

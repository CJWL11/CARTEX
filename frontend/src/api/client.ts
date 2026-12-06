/**
 * client.ts: the ONE place the website talks to the backend.
 *
 * IMPORTANT for IP masking: every request uses a RELATIVE path ("/api/...").
 * The browser sends it to whatever domain the site was loaded from
 * (e.g. cartex.example.com, which is Cloudflare). The dedicated server's
 * real IP address never appears in the website's code, so nobody can
 * find it by reading the page source. Never put an IP address here.
 *
 * Logins use an HttpOnly cookie that the browser sends automatically;
 * page code never sees the token.
 */
import type { MapDoc } from "../editor/types";

const API_BASE = "/api";

/**
 * Static preview builds (GitHub Pages) have no backend. The Pages workflow
 * sets VITE_API_ENABLED=false so the UI explains that instead of erroring.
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

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000); // never hang forever

  try {
    let res: Response;
    try {
      res = await fetch(`${API_BASE}${path}`, {
        method,
        signal: controller.signal,
        credentials: "same-origin",
        headers: body === undefined ? {} : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, "Can't reach the CARTEX server. Check your connection and try again.");
    }

    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string; details?: { message: string }[] };
      // Validation errors: show the first specific problem ("Password must be...").
      throw new ApiError(res.status, data.details?.[0]?.message ?? data.error ?? `Request failed (${res.status})`);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface MapSummary {
  id: string;
  title: string;
  featureCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SavedMap extends MapSummary {
  /** Untrusted until passed through parseDoc(). */
  doc: unknown;
}

const id = (s: string) => encodeURIComponent(s);

export const api = {
  health: () => request<{ status: string }>("GET", "/health"),

  // ---- accounts ----
  me: () => request<{ user: User | null }>("GET", "/v1/auth/me"),
  register: (b: { email: string; password: string; displayName: string }) =>
    request<{ user: User }>("POST", "/v1/auth/register", b),
  login: (b: { email: string; password: string }) => request<{ user: User }>("POST", "/v1/auth/login", b),
  logout: () => request<{ ok: true }>("POST", "/v1/auth/logout", {}),
  deleteAccount: (password: string) => request<{ ok: true }>("POST", "/v1/auth/account/delete", { password }),

  // ---- maps ----
  listMaps: () => request<MapSummary[]>("GET", "/v1/maps"),
  getMap: (mapId: string) => request<SavedMap>("GET", `/v1/maps/${id(mapId)}`),
  createMap: (doc: MapDoc) => request<MapSummary>("POST", "/v1/maps", { doc }),
  updateMap: (mapId: string, doc: MapDoc) => request<MapSummary>("PUT", `/v1/maps/${id(mapId)}`, { doc }),
  deleteMap: (mapId: string) => request<void>("DELETE", `/v1/maps/${id(mapId)}`),

  // ---- forms ----
  sendFeedback: (b: { message: string; email?: string; contactOk: boolean }) =>
    request<{ ok: true }>("POST", "/v1/feedback", b),
  subscribe: (b: { email: string; consent: true; source?: "home" | "register" }) =>
    request<{ ok: true }>("POST", "/v1/subscribe", b),
};

/**
 * session.ts: "who is logged in?" for the whole page.
 * Components subscribe and re-render when someone logs in or out.
 */
import { api, API_ENABLED, type User } from "../api/client";

class Session {
  user: User | null = null;
  /** False until we've asked the server once. */
  loaded = false;
  readonly ready: Promise<void>;
  private resolveReady: () => void = () => {};
  private listeners = new Set<() => void>();

  constructor() {
    this.ready = new Promise((resolve) => (this.resolveReady = resolve));
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(user: User | null): void {
    this.user = user;
    this.loaded = true;
    this.resolveReady();
    for (const fn of this.listeners) fn();
  }

  async refresh(): Promise<void> {
    if (!API_ENABLED) return this.set(null);
    try {
      this.set((await api.me()).user);
    } catch {
      this.set(null);
    }
  }

  async login(email: string, password: string): Promise<void> {
    this.set((await api.login({ email, password })).user);
  }

  async register(input: { email: string; password: string; displayName: string }): Promise<void> {
    this.set((await api.register(input)).user);
  }

  async logout(): Promise<void> {
    try {
      await api.logout();
    } finally {
      this.set(null);
    }
  }

  async deleteAccount(password: string): Promise<void> {
    await api.deleteAccount(password);
    this.set(null);
  }
}

export const session = new Session();

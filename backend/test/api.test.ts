/**
 * api.test.ts: end-to-end tests of the API against a throwaway in-memory
 * database. Runs in CI on every push (`npm test`).
 *
 * Covers: accounts, sessions, saving maps, ownership isolation, CSRF
 * blocking, validation and the public forms.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

process.env.NODE_ENV = "test";
process.env.DATA_DIR = ":memory:";
process.env.PUBLIC_ORIGIN = "http://localhost:5173";
process.env.LOG_LEVEL = "fatal";

const { createApp } = await import("../src/app.js");

let server: Server;
let base = "";

before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

/** Tiny client that remembers its own login cookie, like a browser. */
function client() {
  let cookie = "";
  return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie().find((c) => c.startsWith("cartex_session="));
    if (set) cookie = set.split(";")[0]!.endsWith("=") ? "" : set.split(";")[0]!;
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
}

const sampleDoc = (title = "Test map") => ({
  version: 1,
  title,
  width: 2000,
  height: 2000,
  gridSpacing: 100,
  features: [
    { id: "a", kind: "road", roadClass: "minor", name: "", points: [{ x: 0, y: 0 }, { x: 100, y: 100 }] },
  ],
});

describe("CARTEX API", () => {
  const alice = client();
  const bob = client();
  let mapId = "";

  test("health check", async () => {
    assert.equal((await alice("GET", "/api/health")).status, 200);
  });

  test("logged out: /me is null and maps are locked", async () => {
    assert.deepEqual((await alice("GET", "/api/v1/auth/me")).body, { user: null });
    assert.equal((await alice("GET", "/api/v1/maps")).status, 401);
  });

  test("register validates input", async () => {
    const r = await alice("POST", "/api/v1/auth/register", { email: "nope", password: "short", displayName: "" });
    assert.equal(r.status, 400);
  });

  test("register creates an account and logs in", async () => {
    const r = await alice("POST", "/api/v1/auth/register", {
      email: "Alice@Example.com",
      password: "correct horse battery",
      displayName: "Alice",
    });
    assert.equal(r.status, 201);
    assert.equal(r.body.user.email, "alice@example.com");
    assert.equal(r.body.user.password_hash, undefined, "hash must never be sent");
    assert.equal((await alice("GET", "/api/v1/auth/me")).body.user.displayName, "Alice");
  });

  test("duplicate email is rejected", async () => {
    const r = await bob("POST", "/api/v1/auth/register", {
      email: "alice@example.com",
      password: "another password!",
      displayName: "Imposter",
    });
    assert.equal(r.status, 409);
  });

  test("save, list, load, update a map", async () => {
    const created = await alice("POST", "/api/v1/maps", { doc: sampleDoc() });
    assert.equal(created.status, 201);
    mapId = created.body.id;
    assert.equal(created.body.featureCount, 1);

    const list = await alice("GET", "/api/v1/maps");
    assert.equal(list.body.length, 1);

    const loaded = await alice("GET", `/api/v1/maps/${mapId}`);
    assert.equal(loaded.body.doc.features[0].roadClass, "minor");

    const updated = await alice("PUT", `/api/v1/maps/${mapId}`, { doc: sampleDoc("Renamed") });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.title, "Renamed");
  });

  test("invalid map documents are rejected", async () => {
    const bad = { ...sampleDoc(), features: [{ id: "x", kind: "dragon", name: "", points: [] }] };
    assert.equal((await alice("POST", "/api/v1/maps", { doc: bad })).status, 400);
  });

  test("cross-site requests are blocked (CSRF)", async () => {
    const r = await alice("POST", "/api/v1/maps", { doc: sampleDoc() }, { origin: "https://evil.example" });
    assert.equal(r.status, 403);
    const plain = await fetch(`${base}/api/v1/feedback`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "message=hi",
    });
    assert.equal(plain.status, 415);
  });

  test("users cannot see each other's maps", async () => {
    const r = await bob("POST", "/api/v1/auth/register", {
      email: "bob@example.com",
      password: "bobs secure password",
      displayName: "Bob",
    });
    assert.equal(r.status, 201);
    assert.equal((await bob("GET", `/api/v1/maps/${mapId}`)).status, 404);
    assert.equal((await bob("DELETE", `/api/v1/maps/${mapId}`)).status, 404);
    assert.equal((await bob("GET", "/api/v1/maps")).body.length, 0);
  });

  test("logout ends the session; login with wrong password fails", async () => {
    await alice("POST", "/api/v1/auth/logout", {});
    assert.equal((await alice("GET", "/api/v1/auth/me")).body.user, null);
    const wrong = await alice("POST", "/api/v1/auth/login", { email: "alice@example.com", password: "wrong password" });
    assert.equal(wrong.status, 401);
    const unknown = await alice("POST", "/api/v1/auth/login", { email: "nobody@example.com", password: "whatever123" });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.body.error, wrong.body.error, "same message: don't reveal which emails exist");
  });

  test("login works and maps are still there; delete map", async () => {
    const r = await alice("POST", "/api/v1/auth/login", { email: "ALICE@example.com", password: "correct horse battery" });
    assert.equal(r.status, 200);
    assert.equal((await alice("DELETE", `/api/v1/maps/${mapId}`)).status, 204);
    assert.equal((await alice("GET", "/api/v1/maps")).body.length, 0);
  });

  test("feedback and subscribe forms", async () => {
    assert.equal((await bob("POST", "/api/v1/feedback", { message: "Love it", email: "", contactOk: false })).status, 201);
    assert.equal((await bob("POST", "/api/v1/subscribe", { email: "fan@example.com", consent: false })).status, 400);
    assert.equal((await bob("POST", "/api/v1/subscribe", { email: "fan@example.com", consent: true })).status, 201);
    assert.equal((await bob("POST", "/api/v1/subscribe", { email: "FAN@example.com", consent: true })).status, 201);
  });

  test("account deletion needs the password and removes the account", async () => {
    assert.equal((await bob("POST", "/api/v1/auth/account/delete", { password: "nope" })).status, 401);
    assert.equal((await bob("POST", "/api/v1/auth/account/delete", { password: "bobs secure password" })).status, 200);
    const again = await bob("POST", "/api/v1/auth/login", { email: "bob@example.com", password: "bobs secure password" });
    assert.equal(again.status, 401);
  });
});

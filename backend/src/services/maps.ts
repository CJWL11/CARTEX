/**
 * maps.ts: saved maps. Every query is scoped to the owner's user id, so
 * one user can never read, change or delete another user's map.
 */
import { randomUUID } from "node:crypto";
import { db, now } from "../lib/db.js";
import { HttpError } from "../middleware/errors.js";
import type { MapDoc } from "../schemas/mapDoc.js";

/** Stops one account from filling the server's disk. */
const MAX_MAPS_PER_USER = 200;

export interface MapSummary {
  id: string;
  title: string;
  featureCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SavedMap extends MapSummary {
  doc: MapDoc;
}

interface MapRow {
  id: string;
  title: string;
  doc: string;
  feature_count: number;
  created_at: string;
  updated_at: string;
}

const toSummary = (r: MapRow): MapSummary => ({
  id: r.id,
  title: r.title,
  featureCount: r.feature_count,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function listMaps(userId: string): MapSummary[] {
  const rows = db
    .prepare("SELECT * FROM maps WHERE user_id = ? ORDER BY updated_at DESC")
    .all(userId) as unknown as MapRow[];
  return rows.map(toSummary);
}

export function getMap(userId: string, id: string): SavedMap | undefined {
  const row = db.prepare("SELECT * FROM maps WHERE id = ? AND user_id = ?").get(id, userId) as unknown as MapRow | undefined;
  return row ? { ...toSummary(row), doc: JSON.parse(row.doc) as MapDoc } : undefined;
}

export function createMap(userId: string, doc: MapDoc): MapSummary {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM maps WHERE user_id = ?").get(userId) as unknown as { n: number };
  if (n >= MAX_MAPS_PER_USER) {
    throw new HttpError(409, `You've reached the limit of ${MAX_MAPS_PER_USER} saved maps. Delete some to save more.`);
  }
  const t = now();
  const row: MapRow = {
    id: randomUUID(),
    title: doc.title,
    doc: JSON.stringify(doc),
    feature_count: doc.features.length,
    created_at: t,
    updated_at: t,
  };
  db.prepare(
    "INSERT INTO maps (id, user_id, title, doc, feature_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(row.id, userId, row.title, row.doc, row.feature_count, row.created_at, row.updated_at);
  return toSummary(row);
}

export function updateMap(userId: string, id: string, doc: MapDoc): MapSummary | undefined {
  const result = db
    .prepare("UPDATE maps SET title = ?, doc = ?, feature_count = ?, updated_at = ? WHERE id = ? AND user_id = ?")
    .run(doc.title, JSON.stringify(doc), doc.features.length, now(), id, userId);
  if (Number(result.changes) === 0) return undefined;
  const row = db.prepare("SELECT * FROM maps WHERE id = ?").get(id) as unknown as MapRow;
  return toSummary(row);
}

export function deleteMap(userId: string, id: string): boolean {
  const result = db.prepare("DELETE FROM maps WHERE id = ? AND user_id = ?").run(id, userId);
  return Number(result.changes) > 0;
}

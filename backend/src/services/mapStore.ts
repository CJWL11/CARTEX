/**
 * mapStore.ts: where custom maps are saved.
 *
 * RIGHT NOW: an in-memory store (data disappears on restart). It is
 * enough to build and test the website.
 *
 * NEXT STEP: swap this for a real database (PostgreSQL + PostGIS is the
 * standard choice for map data). Because routes only talk to the
 * `MapStore` interface, the swap won't touch any route code.
 */
import { randomUUID } from "node:crypto";

/** A user-made map. `features` holds GeoJSON (points, lines, areas). */
export interface CustomMap {
  id: string;
  title: string;
  description: string;
  /** Map centre [longitude, latitude] and zoom when the map is opened. */
  view: { center: [number, number]; zoom: number };
  /** GeoJSON FeatureCollection of the user's markers, routes, zones... */
  features: { type: "FeatureCollection"; features: unknown[] };
  createdAt: string;
  updatedAt: string;
}

export type NewMap = Pick<CustomMap, "title" | "description" | "view" | "features">;

export interface MapStore {
  list(): Promise<CustomMap[]>;
  get(id: string): Promise<CustomMap | undefined>;
  create(input: NewMap): Promise<CustomMap>;
}

/** Hard cap so the in-memory store can't be used to exhaust server RAM. */
const MAX_MAPS_IN_MEMORY = 1000;

class InMemoryMapStore implements MapStore {
  private maps = new Map<string, CustomMap>();

  async list(): Promise<CustomMap[]> {
    return [...this.maps.values()];
  }

  async get(id: string): Promise<CustomMap | undefined> {
    return this.maps.get(id);
  }

  async create(input: NewMap): Promise<CustomMap> {
    if (this.maps.size >= MAX_MAPS_IN_MEMORY) {
      throw new Error("In-memory map store is full; time to add a database.");
    }
    const now = new Date().toISOString();
    const map: CustomMap = { ...input, id: randomUUID(), createdAt: now, updatedAt: now };
    this.maps.set(map.id, map);
    return map;
  }
}

export const mapStore: MapStore = new InMemoryMapStore();

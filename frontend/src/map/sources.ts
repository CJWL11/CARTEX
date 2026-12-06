/**
 * sources.ts: WHERE map data comes from.
 *
 * Everything is in one file so it's easy to swap providers later.
 *
 * CURRENT (development / prototype):
 *   - Streets, water, woods, buildings, names: OpenFreeMap (free, no API
 *     key, OpenStreetMap data in the "OpenMapTiles" format).
 *   - Elevation (for contours + hillshade): the free public "Terrarium"
 *     terrain tiles hosted on AWS.
 *
 * LATER (production): host these tiles yourself on the dedicated server
 * as .pmtiles files and serve them through nginx, so the site doesn't
 * depend on anyone else's servers. See README "Roadmap".
 *
 * NOTE: if you add a new tile host here, also add it to the
 * Content-Security-Policy `connect-src` in frontend/nginx.conf or the
 * browser will (correctly) block it.
 */
export const VECTOR_TILES_URL = "https://tiles.openfreemap.org/planet";
export const GLYPHS_URL = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
export const DEM_TILES_URL = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png";

/** Required credit line. OSM data licence (ODbL) requires attribution. */
export const ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ' +
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · ' +
  "Elevation: Mapzen Terrain Tiles";

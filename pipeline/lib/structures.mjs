// Building outlines from USA Structures, for lodges that OpenStreetMap lacks.
import { json } from "./http.mjs";

const service =
  "https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0/query?";
const PREFIX = "lodge-ornl-";

/** The BUILD_IDs in the config's lodges, which look like lodge-ornl-123. */
export const structureIds = (config) =>
  Object.entries(config.lodges ?? {})
    .filter(([key, value]) => value && key.startsWith(PREFIX))
    .map(([key]) => +key.slice(PREFIX.length));

/**
 * The outline of each building, as [longitude, latitude] pairs. States reuse
 * each other's BUILD_IDs, so the search stays inside the bounds of the map.
 */
export async function structures(ids, bounds, ask = json) {
  if (!ids.length) return [];
  const { features } = await ask(
    service +
      new URLSearchParams({
        f: "geojson",
        where: `BUILD_ID IN (${ids.join()})`,
        geometry: bounds.join(),
        geometryType: "esriGeometryEnvelope",
        inSR: "4326",
        spatialRel: "esriSpatialRelIntersects",
        outFields: "BUILD_ID",
        outSR: "4326",
      }),
  );
  if (!Array.isArray(features))
    throw new Error("USA Structures: incomplete answer");
  return ids.map((id) => {
    const matches = features.filter((f) => f.properties.BUILD_ID === id);
    if (matches.length !== 1)
      throw new Error(
        `USA Structures has ${matches.length ? "more than one" : "no"} building ${id} here`,
      );
    const { type, coordinates } = matches[0].geometry;
    return {
      id: PREFIX + id,
      outline: type === "MultiPolygon" ? coordinates[0][0] : coordinates[0],
    };
  });
}

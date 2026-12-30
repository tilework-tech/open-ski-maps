import { exists, json } from "./http.mjs";
import { terrariumTiles } from "./frame.mjs";

const service =
  "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/query?";

/** Order the catalog rows by resolution and quality, and drop dead links. */
export async function pickRasters(rows, alive = exists) {
  const fine = rows
    .map(({ attributes: a }) => ({
      project: a.Name,
      url: a.URL,
      spacing: a.LowPS,
      best: a.Best ?? Infinity,
      published: a.pubdate ?? 0,
    }))
    .filter((r) => r.spacing <= 1.5 && /\.tif$/i.test(r.url ?? ""))
    .sort((a, b) => a.best - b.best || b.published - a.published);
  const live = await Promise.all(fine.map((r) => alive(r.url)));
  return {
    lidar: fine.filter((_, i) => live[i]),
    dead: fine.filter((_, i) => !live[i]).map((r) => r.url),
  };
}
/** Leave out surveys that a person found to hold false ground. */
export function skipSurveys(lidar, skip = []) {
  const known = new Set(lidar.map((r) => r.project));
  return {
    lidar: lidar.filter((r) => !skip.includes(r.project)),
    unknown: skip.filter((name) => !known.has(name)),
  };
}
/**
 * The tiles of 1 m USGS surveys that the national catalog lacks, by their folder
 * names, in that order. The National Map lists them as original product resolution.
 * Files do not say when their heights are in feet, so the config does.
 */
export async function namedSurveys(frame, names = [], ask = json) {
  if (!names.length) return [];
  const query = new URLSearchParams({
    datasets: "Original Product Resolution (OPR) Digital Elevation Model (DEM)",
    bbox: frame.bounds.join(),
    max: 1000,
  });
  const { total, items } = await ask(
    "https://tnmaccess.nationalmap.gov/api/v1/products?" + query,
    { timeout: 90000 },
  );
  if (!Array.isArray(items) || items.length < total)
    throw new Error("Incomplete National Map answer");
  return names.flatMap((entry) => {
    const { survey: name, heights } =
      typeof entry === "string" ? { survey: entry } : entry;
    const tiles = items.filter((item) =>
      item.downloadURL?.includes(`/OPR/Projects/${name}/`),
    );
    if (!tiles.length) throw new Error("No tiles here from survey " + name);
    return tiles.map((item) => ({
      project: name.split("/").pop(),
      url: item.downloadURL,
      ...(heights && { heights }),
    }));
  });
}
/** 1 m rasters from the US national catalog. */
async function american(frame, ask) {
  // Without spatialRel the service ignores the envelope and returns everything.
  const query = new URLSearchParams({
    f: "json",
    where: "Category=1 AND LowPS<=1.5",
    geometry: frame.bounds.join(),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "Name,Best,LowPS,pubdate,URL",
    returnGeometry: "false",
  });
  const answer = await ask(service + query, { timeout: 90000 });
  if (!Array.isArray(answer.features) || answer.exceededTransferLimit)
    throw new Error("Incomplete 3DEP catalog answer");
  return answer.features;
}

const federal =
    "https://datacube.services.geo.ca/stac/api/collections/hrdem-lidar/items?",
  provincial =
    "https://diffusion.mffp.gouv.qc.ca/Diffusion/DonneeGratuite/Foret/IMAGERIE/Produits_derives_LiDAR/Produit_derive_lidar/03-Telechargement/URL_Lidar.geojson",
  // LidarBC keeps its sheets in one layer for each scale.
  columbian = [5, 6].map(
    (layer) =>
      `https://services6.arcgis.com/ubm4tcTYICKBpist/arcgis/rest/services/LiDAR_BC_S3_Public/FeatureServer/${layer}/query?`,
  );
/** NRCan's 30 m ground model of all of Canada. */
export const MRDEM = {
  name: "NRCan MRDEM 30 m",
  url: "https://canelevation-dem.s3.ca-central-1.amazonaws.com/mrdem-30/mrdem-30-dtm.tif",
};

/** The 1 m sheets of LidarBC, newest first. */
async function britishColumbia(frame, ask) {
  const query = new URLSearchParams({
    f: "json",
    where: "1=1",
    geometry: frame.bounds.join(),
    geometryType: "esriGeometryEnvelope",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "filename,year,spacing,s3Url",
    returnGeometry: "false",
  });
  const answers = await Promise.all(
    columbian.map((layer) => ask(layer + query, { timeout: 90000 })),
  );
  if (
    answers.some((a) => !Array.isArray(a.features) || a.exceededTransferLimit)
  )
    throw new Error("Incomplete LidarBC catalog answer");
  return answers
    .flatMap((a) => a.features)
    .map(({ attributes }) => attributes)
    .filter((sheet) => parseFloat(sheet.spacing) <= 1.5)
    .sort((a, b) => b.year - a.year)
    .map((sheet) => ({
      provider: "lidarbc",
      project: sheet.filename.replace(/\.tif$/i, ""),
      url: sheet.s3Url,
    }));
}

/**
 * 1 m rasters for a Canadian mountain, best first: the federal mosaic, then
 * those of the province. Québec's sheets hold false zeros past their edge, so
 * each keeps its outline.
 */
export async function lidarSources(frame, { state }, ask = json) {
  const query = new URLSearchParams({ bbox: frame.bounds.join(), limit: 100 });
  const { features: items, links = [] } = await ask(federal + query, {
    timeout: 90000,
  });
  if (!Array.isArray(items) || links.some((l) => l.rel === "next"))
    throw new Error("Incomplete HRDEM catalog answer");
  const found = items
    .filter(
      ({ properties: p, assets }) =>
        assets.dtm && Math.abs(p["proj:transform"][0]) <= 1.5,
    )
    .sort((a, b) => b.properties.datetime.localeCompare(a.properties.datetime))
    .map(({ id, assets }) => ({
      provider: "nrcan",
      project: id,
      url: assets.dtm.href,
    }));
  if (state === "British Columbia")
    return [...found, ...(await britishColumbia(frame, ask))];
  if (state !== "Québec") return found;
  const [west, south, east, north] = frame.bounds;
  const { features: sheets } = await ask(provincial, { timeout: 180000 });
  for (const { properties: p, geometry } of sheets) {
    const points = geometry.coordinates.flat(
        geometry.type === "MultiPolygon" ? 2 : 1,
      ),
      lon = points.map((q) => q[0]),
      lat = points.map((q) => q[1]);
    if (
      p.MNT &&
      Math.max(...lon) > west &&
      Math.min(...lon) < east &&
      Math.max(...lat) > south &&
      Math.min(...lat) < north
    )
      found.push({
        provider: "quebec",
        project: p.Feuillet20K,
        url: p.MNT,
        outline: geometry,
      });
  }
  return found;
}

/** Every elevation source for the frame, best first. */
export async function elevationSources(frame, config, ask = json) {
  const [west, south, east, north] = frame.bounds;
  // The analysis grid reaches a little past the frame.
  const [dx, dy] = [0.005, 0.004];
  const terrarium = terrariumTiles(
    [west - dx, south - dy, east + dx, north + dy],
    14,
  );
  if (config.country === "CA") {
    const found = await lidarSources(frame, config, ask),
      live = await Promise.all(found.map((s) => exists(s.url)));
    return {
      lidar: found.filter((_, i) => live[i]),
      dead: found.filter((_, i) => !live[i]).map((s) => s.url),
      seamless: [MRDEM],
      terrarium,
    };
  }
  if (config.country !== "US")
    return { lidar: [], dead: [], seamless: [], terrarium };
  const rows = await american(frame, ask);
  const seamless = [];
  for (let lat = Math.ceil(south); lat <= Math.ceil(north); lat++)
    for (let lon = Math.ceil(-east); lon <= Math.ceil(-west); lon++) {
      const cell = "n" + lat + "w" + String(lon).padStart(3, "0");
      seamless.push({
        name: "USGS 1/3 arc-second",
        url: `https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/${cell}/USGS_13_${cell}.tif`,
      });
    }
  const { lidar, dead } = await pickRasters(rows);
  lidar.push(...(await namedSurveys(frame, config.usgsSurveys, ask)));
  return { lidar, dead, seamless, terrarium };
}

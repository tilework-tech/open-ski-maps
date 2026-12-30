// Credits for the sources a build used. Each license asks for its own wording.
import { structureIds } from "./structures.mjs";

const surveys = {
  usgs: {
    text: "USGS 3DEP lidar and 3DHP streams",
    url: "https://www.usgs.gov/3d-elevation-program",
    license: "Public domain",
  },
  nrcan: {
    text: "Lidar from NRCan HRDEM. Contains information licensed under the Open Government Licence – Canada",
    url: "https://open.canada.ca/data/dataset/957782bf-847c-4644-a757-e383c0057995",
    license: "OGL-Canada-2.0",
  },
  quebec: {
    text: "Lidar © Gouvernement du Québec, Ministère des Ressources naturelles et des Forêts",
    url: "https://www.donneesquebec.ca/recherche/dataset/produits-derives-de-base-du-lidar",
    license: "CC-BY-4.0",
  },
  lidarbc: {
    text: "Lidar from LidarBC. Contains information licensed under the Open Government Licence – British Columbia",
    url: "https://lidar.gov.bc.ca/",
    license: "OGL-BC-2.0",
  },
};
export const groundModel = {
  text: "Ground from NRCan MRDEM-30. Contains information licensed under the Open Government Licence – Canada",
  url: "https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da",
  license: "OGL-Canada-2.0",
};
export const openStreetMap = {
  text: "© OpenStreetMap contributors",
  url: "https://www.openstreetmap.org/copyright",
  license: "ODbL-1.0",
};
export const terrainTiles = {
  text: "Terrain Tiles by Mapzen, distributed by AWS",
  url: "https://registry.opendata.aws/terrain-tiles/",
};
export const canopyHeight = {
  text: "Canopy height adapted from Meta and WRI (2026). Imagery © 2016 Vantor",
  url: "https://registry.opendata.aws/dataforgood-fb-forestsv2/",
  license: "CC-BY-4.0",
};
export const landCover = {
  text: "Forest gaps filled from ESA WorldCover 2021 v200",
  url: "https://esa-worldcover.org/",
  license: "CC-BY-4.0",
};
export const usaStructures = {
  text: "Lodge outline from USA Structures, Oak Ridge National Laboratory and FEMA",
  url: "https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24",
  license: "CC-BY-4.0",
};
export const survey = (provider) => surveys[provider];
/** The weather service of the country, if we read one. The numbers are estimates from its data. */
export const weather = (country, station) =>
  ({
    US: {
      text:
        "Weather estimated from National Weather Service data" +
        (station ? " · " + station : ""),
      url: "https://www.weather.gov/disclaimer",
      license: "Public domain",
    },
    CA: {
      text: "Weather estimates. Data Source: Environment and Climate Change Canada and NAV CANADA",
      url: "https://eccc-msc.github.io/open-data/en/licence/",
      license: "ECCC Data Services End-use Licence",
    },
  })[country];

/** `lidar` lists the 1 m sources that measured part of the map. */
export function credits(config, stations, report, lidar) {
  const list = [openStreetMap];
  if (report.canopyGap > 0.0005) list.push(landCover);
  if (structureIds(config).length) list.push(usaStructures);
  if (config.country === "US")
    list.push(
      lidar.length
        ? surveys.usgs
        : { ...surveys.usgs, text: "USGS 3DEP and 3DHP" },
    );
  else
    for (const provider of new Set(lidar.map((s) => s.provider)))
      list.push(surveys[provider]);
  // It fills gaps in the lidar, and draws the horizon of every Canadian map.
  if (config.country === "CA") list.push(groundModel);
  return [
    ...list,
    config.country === "US"
      ? {
          ...terrainTiles,
          text: terrainTiles.text + " · USGS 3DEP, GMTED2010 and SRTM",
          license: "Public domain (USGS)",
        }
      : config.country === "CA"
        ? {
            ...terrainTiles,
            text:
              terrainTiles.text +
              " · Canadian terrain contains information licensed under the Open Government Licence – Canada",
            license: "OGL-Canada-2.0",
          }
        : terrainTiles,
    canopyHeight,
    weather(config.country, stations.nws?.label),
    ...(config.attribution ?? []),
  ].filter(Boolean);
}

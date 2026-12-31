import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { credits } from "../pipeline/lib/credits.mjs";
import { elevationSources, lidarSources } from "../pipeline/lib/elevation.mjs";
import { frameFor } from "../pipeline/lib/frame.mjs";
import { folder, slugs } from "./packs.mjs";

const mountains = slugs.map((s) =>
  JSON.parse(readFileSync(folder(s) + "/mountain.json", "utf8")),
);
const canadian = mountains.filter((m) => m.country === "CA");
const text = (m) =>
  m.attribution.map((a) => [a.text, a.license, a.url].join(" ")).join("\n");

test("every map credits its street map, forest and weather sources with a link", () => {
  for (const m of mountains) {
    const linked = (pattern, license) =>
      m.attribution.some(
        (a) => pattern.test(a.text) && a.license === license && a.url,
      );
    assert.ok(linked(/OpenStreetMap/, "ODbL-1.0"), m.slug);
    assert.ok(linked(/Meta.*WRI.*Vantor/s, "CC-BY-4.0"), m.slug);
    // ECCC asks for these words, and its licence is not the Open Government one.
    if (m.country === "CA")
      assert.ok(
        linked(
          /Data Source: Environment and Climate Change Canada/,
          "ECCC Data Services End-use Licence",
        ),
        m.slug,
      );
    else assert.ok(linked(/National Weather Service/, "Public domain"), m.slug);
    assert.doesNotMatch(text(m), /open-meteo/i, m.slug);
  }
});
test("the Interior maps credit the provincial lidar they use", () => {
  for (const slug of [
    "panorama",
    "fairmont-hot-springs",
    "fernie",
    "silver-star",
    "big-white",
    "revelstoke",
    "kicking-horse",
  ]) {
    const m = canadian.find((m) => m.slug === slug);
    assert.ok(m, slug);
    if (slug !== "kicking-horse")
      assert.match(text(m), /LidarBC.*OGL-BC-2.0/, slug);
  }
});
test("US maps credit USGS, and Canadian maps credit Canada or Québec instead", () => {
  assert.equal(canadian.length, 174);
  for (const m of mountains)
    if (m.country === "US") assert.match(text(m), /USGS/, m.slug);
    else {
      assert.doesNotMatch(text(m), /USGS|NWS|National Weather/, m.slug);
      assert.match(
        text(m),
        /Open Government Licence – Canada|Gouvernement du Québec.*CC-BY-4\.0/,
        m.slug,
      );
    }
});
test("maps with gap fill or footprints credit those sources too", () => {
  const credit = (slug) => text(mountains.find((m) => m.slug === slug));
  for (const slug of [
    "ski-garceau",
    "station-touristique-val-saint-come",
    "mont-grand-fonds",
  ]) {
    assert.match(credit(slug), /Open Government Licence – Canada/, slug);
    assert.match(credit(slug), /Gouvernement du Québec.*CC-BY-4\.0/, slug);
  }
  assert.match(credit("tenney"), /FEMA USA Structures/);
  assert.match(credit("elk-mountain"), /Microsoft.*Footprints.*ODbL-1\.0/);
  assert.match(credit("camden-snow-bowl"), /Microsoft.*Footprints.*ODbL-1\.0/);
  assert.match(credit("blue-mountain"), /Ontario DTM.*Licence – Ontario/);
  assert.match(credit("cape-smokey"), /GeoNOVA.*Licence – Nova Scotia/);
  assert.match(credit("marble-mountain"), /NRCan MRDEM, 30 m.*OGL-Canada/);
  assert.match(credit("snow-valley"), /Ontario DTM.*Licence – Ontario/);
  assert.match(credit("lonesome-pine-trails"), /NRCan HRDEM.*OGL-Canada/);
  assert.match(credit("thunder-ridge"), /Microsoft.*Footprints.*CDLA/);
  assert.match(credit("white-hills"), /microsoft\/CanadianBuildingFootprints/);
  assert.match(credit("cazenovia-ski-club"), /New York State Building/);
  assert.match(credit("smokey-mountain-ski-club"), /NRCan MRDEM, 30 m/);
  assert.doesNotMatch(credit("smokey-mountain-ski-club"), /lidar from/i);
  assert.match(credit("northern-lights-ski-club"), /NRCan MRDEM, 30 m/);
  assert.doesNotMatch(credit("northern-lights-ski-club"), /lidar from/i);
  assert.match(credit("glen-eden"), /Ontario DTM.*Licence – Ontario/);
  assert.match(credit("chicopee"), /Ontario DTM.*Licence – Ontario/);
  assert.match(
    credit("lively-ski-hill"),
    /Contains information licensed under the Open Data Licence – City of Greater Sudbury.*greatersudbury\.ca/,
  );
  assert.match(
    credit("station-de-ski-du-mont-bellevue"),
    /GéoMont.*CC-BY-4\.0.*donneesquebec/,
  );
  assert.match(credit("mont-apic"), /Microsoft.*Footprints.*CDLA/);
  assert.match(credit("proctor"), /Microsoft.*Footprints.*ODbL-1\.0/);
  assert.match(credit("baker-mountain"), /Maine E911/);
  for (const slug of [
    "abenaki",
    "baker-mountain",
    "maple-ski-ridge",
    "veterans-memorial",
  ])
    assert.match(
      credit(slug),
      /USGS National Map imagery.*Public domain/,
      slug,
    );
  for (const slug of [
    "arrowhead-recreation-area",
    "brandywine",
    "quarry-road-trails",
    "red-hill-outing-club",
    "spruce-mountain-ski-slope",
    "val-bialas",
  ])
    assert.match(
      credit(slug),
      /USA Structures.*Oak Ridge National Laboratory.*CC-BY-4\.0/,
      slug,
    );
  assert.doesNotMatch(credit("mont-ste-marie"), /Open Government Licence/);
});
test("maps add no source without an open license beyond the known ones", () => {
  // Public agencies, and one dining guide that is cited for facts.
  const known = [
    "https://registry.opendata.aws/terrain-tiles/",
    "https://gis-fema.hub.arcgis.com/pages/usa-structures",
    "https://services6.arcgis.com/EbVsqZ18sv1kVJ3k/arcgis/rest/services/NYS_Building_Footprints/",
    "https://maps.vcgi.vermont.gov/",
    "https://services1.arcgis.com/BkFxaEFNwHqX3tAw/",
    "https://killingtonpico.org/dining-menus/",
  ];
  const unlicensed = mountains.flatMap((m) =>
    m.attribution
      .filter((a) => !a.license && !known.some((k) => a.url.startsWith(k)))
      .map((a) => `${m.slug}: ${a.text} (${a.url})`),
  );
  assert.deepEqual(unlicensed, []);
});
const report = { canopyGap: 0 };
const stations = {};
test("the builder credits the survey that measured the ground", () => {
  const list = (country, lidar) =>
    credits({ country }, stations, report, lidar)
      .map((c) => c.text + " " + c.license)
      .join("\n");
  const nrcan = [{ project: "QC-1m", provider: "nrcan" }],
    quebec = [{ project: "21M07SE", provider: "quebec" }];
  assert.match(list("US", [{ project: "VT_A23" }]), /USGS 3DEP lidar/);
  assert.match(list("CA", nrcan), /Open Government Licence – Canada/);
  assert.doesNotMatch(list("CA", nrcan), /USGS|Gouvernement du Québec/);
  assert.match(list("CA", quebec), /Gouvernement du Québec.*CC-BY-4\.0/);
  assert.doesNotMatch(list("CA", []), /lidar/i);
  assert.match(list("US", []), /National Weather Service/);
  assert.match(list("US", []), /Terrain Tiles.*Public domain/);
  assert.match(list("CA", []), /Terrain Tiles.*OGL-Canada-2\.0/);
  assert.match(list("CA", []), /Environment and Climate Change Canada/);
  assert.doesNotMatch(list("NZ", []), /Weather/);
});

test("the builder credits USA Structures only for a lodge that uses it", () => {
  const list = (lodges) =>
    credits({ country: "US", lodges }, stations, report, []).map(
      (c) => c.text + " " + c.license,
    );
  const used = /USA Structures.*Oak Ridge National Laboratory.*CC-BY-4\.0/;
  assert.match(list({ "lodge-ornl-42": { name: "Top" } }).join(), used);
  assert.doesNotMatch(list({ 1234: { name: "Base" } }).join(), used);
});

const frame = frameFor({ center: [47.2829, -70.6] }, 3000);
const item = (id, spacing) => ({
  id,
  properties: {
    datetime: "2020-01-01T00:00:00Z",
    "proj:transform": [spacing, 0, 1557882, 0, -spacing, 39034],
  },
  assets: { dtm: { href: `https://example.org/${id}-dtm.tif` } },
});
const sheet = (name, west, south) => ({
  properties: {
    Feuillet20K: name,
    MNT: `https://example.org/MNT_${name}.tif`,
  },
  geometry: {
    type: "MultiPolygon",
    coordinates: [
      [
        [
          [west, south],
          [west + 0.25, south],
          [west + 0.25, south + 0.125],
          [west, south + 0.125],
          [west, south],
        ],
      ],
    ],
  },
});
// Both services answer for the area in the address, or for all of Canada.
const ask = async (url) => {
  if (/stac/.test(url))
    assert.equal(
      new URL(url).searchParams.get("bbox"),
      frame.bounds.join(),
      "asks for this mountain only",
    );
  return /stac/.test(url)
    ? { features: [item("coarse", 2), item("fine", 1)] }
    : {
        features: [sheet("21M07SE", -70.75, 47.25), sheet("31H01NE", -72, 45)],
      };
};

test("Canadian ground comes from 1 m federal lidar", async () => {
  const found = await lidarSources(
    frame,
    { country: "CA", state: "Ontario" },
    ask,
  );
  assert.deepEqual(
    found.map((s) => [s.provider, s.url]),
    [["nrcan", "https://example.org/fine-dtm.tif"]],
  );
});
test("a catalog answer that goes on is refused instead of used in part", async () => {
  const partial = async () => ({
    features: [item("fine", 1)],
    links: [{ rel: "next", href: "https://example.org/2" }],
  });
  await assert.rejects(
    lidarSources(frame, { country: "CA", state: "Ontario" }, partial),
    /incomplete/i,
  );
});
test("Québec's own survey fills the gaps, limited to each sheet's outline", async () => {
  const found = await lidarSources(
    frame,
    { country: "CA", state: "Québec" },
    ask,
  );
  assert.deepEqual(
    found.map((s) => [s.provider, s.project]),
    [
      ["nrcan", "fine"],
      ["quebec", "21M07SE"],
    ],
  );
  // The rasters hold false zeros outside the sheet.
  assert.equal(found[0].outline, undefined);
  assert.equal(found[1].outline.type, "MultiPolygon");
});

/** A catalog answer of LidarBC, and an empty federal one. */
const columbia = async (url) => {
  if (/stac/.test(url)) return { features: [] };
  const { searchParams } = new URL(url);
  assert.equal(searchParams.get("geometry"), frame.bounds.join());
  const tile = (name, year, spacing = "1 metre") => ({
    attributes: {
      filename: name + ".tif",
      year,
      spacing,
      s3Url: `https://example.org/${name}.tif`,
    },
  });
  // Two scales of sheets, each in a layer of its own.
  return /\/6\/query/.test(url)
    ? { features: [tile("wide-2016", 2016), tile("coarse", 2022, "2 metre")] }
    : { features: [tile("small-2021", 2021)] };
};
test("British Columbia's own survey fills the gaps, newest first", async () => {
  const found = await lidarSources(
    frame,
    { country: "CA", state: "British Columbia" },
    columbia,
  );
  assert.deepEqual(
    found.map((s) => [s.provider, s.project]),
    [
      ["lidarbc", "small-2021"],
      ["lidarbc", "wide-2016"],
    ],
  );
  const elsewhere = await lidarSources(
    frame,
    { country: "CA", state: "Alberta" },
    async (url) => {
      assert.match(url, /stac/, "asks only the federal catalog");
      return { features: [] };
    },
  );
  assert.deepEqual(elsewhere, []);
});
test("a cut-off LidarBC answer is refused instead of used in part", async () => {
  await assert.rejects(
    lidarSources(
      frame,
      { country: "CA", state: "British Columbia" },
      async (url) =>
        /stac/.test(url)
          ? { features: [] }
          : { features: [], exceededTransferLimit: true },
    ),
    /incomplete/i,
  );
});
test("Canada's national model fills what lidar leaves, and every Canadian map credits it", async () => {
  const { seamless } = await elevationSources(
    frame,
    { country: "CA", state: "Alberta" },
    async () => ({ features: [] }),
  );
  assert.match(seamless.map((s) => s.name).join(), /MRDEM/);
  const credited = (country, sources) =>
    credits({ country }, {}, { sources }, []).some((c) => /MRDEM/.test(c.text));
  // The horizon comes from it even where lidar covers the whole map.
  assert.ok(credited("CA", [{ name: "QC-1m", share: 1 }]));
  assert.ok(!credited("US", [{ name: "VT_A23", share: 1 }]));
});

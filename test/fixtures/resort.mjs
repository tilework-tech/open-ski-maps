// An invented resort. It exercises every archetype and optional field without
// real data, so tests that use it cannot pass because of one mountain's shape.
import { DETAIL, encodeGrid } from "../../engine/pack.js";

const RADIUS = 2000,
  SPACING = 10,
  SIZE = (2 * RADIUS) / SPACING + 1,
  FAR = 81,
  FAR_SPACING = 125,
  CANOPY = 1024;
const hill = (x, z) =>
  420 + 430 * Math.exp(-(x * x + z * z) / 1.6e6) + 6 * Math.sin(x / 90);

/**
 * `ground` gives the height of a place in meters, and `trees` its canopy class:
 * 0 open, 1 patchy or 2 dense.
 */
export function resort(
  change = {},
  { ground = hill, trees = () => 2, modeled = false } = {},
) {
  const dem = new Uint16Array(SIZE * SIZE),
    hazards = new Uint8Array(2 * SIZE * SIZE);
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      const x = i * SPACING - RADIUS,
        z = j * SPACING - RADIUS,
        k = j * SIZE + i;
      dem[k] = Math.round(ground(x, z) * 4);
      hazards[SIZE * SIZE + k] = 14;
    }
  for (let j = 210; j < 230; j++)
    for (let i = 210; i < 230; i++) hazards[j * SIZE + i] = 2;
  const far = new Uint16Array(FAR * FAR).map((_, k) =>
    Math.round(
      4 *
        ground(
          ((k % FAR) - 40) * FAR_SPACING,
          (Math.floor(k / FAR) - 40) * FAR_SPACING,
        ),
    ),
  );
  const meters = (k) => ((k + 0.5) * 2 * RADIUS) / CANOPY - RADIUS;
  const canopy = new Uint8Array(CANOPY * CANOPY).map((_, k) => {
    const x = meters(k % CANOPY),
      z = meters(Math.floor(k / CANOPY));
    return trees(x, z, ground(x, z));
  });
  const day = (closedLift, closedTrail) => ({
    lifts: {
      tram: { open: true, wait_min: 12 },
      cabin: { open: true, wait_min: 3 },
      bubble: { open: true, wait_min: 9 },
      [closedLift]: { open: false },
    },
    closedTrails: [closedTrail],
  });
  const reading = { temp: 20, wind: 12, snow: 1.5, low: 11, high: 24 };
  const report = (time) => ({
    time,
    summit: reading,
    base: { ...reading, temp: 28 },
    cloud: 40,
    snowing: false,
    wet: false,
    fog: false,
  });
  const line = (...points) => points;
  const lift = (id, name, archetype, seats, path, extra = {}) => ({
    id,
    name,
    archetype,
    seats,
    path,
    rise_m: 200,
    minutes: 6,
    estimated: true,
    ...extra,
  });
  return {
    mountain: {
      format: "OpenSkiMountainPack",
      version: 1,
      id: "testberg-xx",
      slug: "testberg",
      name: "Testberg",
      region: "Nowhere",
      state: "Imaginary",
      country: "CA",
      center: [46, -73],
      bounds: [-73.026, 45.982, -72.974, 46.018],
      timezone: "America/Toronto",
      projection: { origin: [46, -73], metersPerDegree: [111100, 77300] },
      radius_m: RADIUS,
      elevation: { summit_m: 850, base_m: 480 },
      nightSkiing: { available: true, source: "fixture" },
      terrain: {
        dem: {
          file: "dem.bin",
          size: SIZE,
          type: "uint16",
          spacing_m: SPACING,
          scale: 0.25,
        },
        far: {
          file: "far.bin",
          size: FAR,
          type: "uint16",
          spacing_m: FAR_SPACING,
          scale: 0.25,
        },
        canopy: { file: "canopy.bin", size: CANOPY, type: "uint8" },
        hazards: {
          file: "hazards.bin",
          size: SIZE,
          type: "uint8",
          planes: 2,
          resolution_m: 10,
          cliffs: false,
        },
      },
      areas: [
        { name: "Summit", point: [0, 0] },
        { name: "Village", point: [900, 900] },
      ],
      cameras: [
        {
          name: "Overview",
          icon: "peak",
          target: [0, 0],
          eye: [1500, 900, 1900],
        },
        {
          name: "Steep",
          icon: "angle",
          target: [100, 100],
          eye: [500, 700, 900],
          layers: ["steepness"],
        },
        {
          name: "Cabins",
          target: [500, 500],
          eye: [900, 900, 900],
          labels: ["cabin"],
        },
      ],
      attribution: [{ text: "Invented for tests" }],
      license: { data: "CC0-1.0" },
      generated: { at: "2026-12-27T00:00:00Z", by: "fixture" },
    },
    trails: {
      license: "CC0-1.0",
      features: [
        [
          "t1",
          "First Steps",
          "novice",
          {},
          line([300, 300], [600, 700], [900, 880]),
        ],
        [
          "t2",
          "Long Way",
          "easy",
          { lit: true, grooming: "classic" },
          line([0, 20], [-300, 500], [-200, 1200]),
        ],
        [
          "t3",
          "Middle",
          "intermediate",
          {},
          line([20, 0], [600, -100], [1200, 200]),
        ],
        [
          "t4",
          "Drop",
          "advanced",
          { grooming: "mogul" },
          line([0, -20], [100, -600], [0, -1200]),
        ],
        [
          "t5",
          "Woods",
          "expert",
          { glade: true, width_m: 40 },
          line([-20, 0], [-700, 0], [-1400, 100]),
        ],
        ["t6", "", null, {}, line([-500, -500], [-900, -900])],
      ].map(([id, name, difficulty, extra, path]) => ({
        id,
        name,
        difficulty,
        path,
        length_m: 900,
        drop_m: 210,
        maxSlope_deg: 24,
        ...extra,
      })),
    },
    lifts: {
      license: "CC0-1.0",
      features: [
        lift(
          "tram",
          "Sky Tram",
          "tram",
          60,
          line([900, 900], [450, 450], [10, 10]),
        ),
        lift(
          "cabin",
          "Valley Cabin",
          "gondola",
          8,
          line([1300, 0], [700, 0], [30, 0]),
          {
            label: "Valley",
            openAir: true,
            color: "#d9480f",
          },
        ),
        lift(
          "cabin2",
          "Ridge Cabin",
          "gondola",
          8,
          line([30, 0], [-300, -200], [-700, -300]),
          { seatsEstimated: true },
        ),
        lift(
          "bubble",
          "Orange Six",
          "bubble-6",
          6,
          line([0, 1200], [0, 600], [0, 30]),
          {
            detachable: true,
            color: "#ff7a00",
          },
        ),
        lift(
          "old",
          "Old Double",
          "double",
          2,
          line([-1200, 0], [-600, 0], [-40, 0]),
          { aliases: ["Grandpa's Hook"] },
        ),
        lift(
          "bar",
          "Learner T-Bar",
          "surface",
          2,
          line([500, 900], [420, 760]),
        ),
        lift("rug", "Magic Rug", "carpet", 1, line([800, 950], [780, 900])),
      ],
    },
    backcountry: {
      license: "CC0-1.0",
      features: [
        {
          id: "b1",
          name: "Far Traverse",
          kind: "tour",
          path: line([-1500, -1500], [-300, -700]),
        },
        {
          id: "b2",
          name: "Forgotten Cut",
          kind: "cut",
          path: line([-900, 900], [-1300, 1500]),
          accessLabel: "Private land",
          featured: true,
        },
        {
          id: "b3",
          name: "Forest track",
          kind: "track",
          path: line([1500, 1500], [1100, 1300]),
        },
        {
          id: "edge-exit",
          name: "Ridge exit",
          kind: "exit",
          point: [-1500, 1300],
          featured: true,
        },
        {
          id: "edge-hazard",
          name: "Cliff",
          kind: "hazard",
          point: [-1650, 1400],
          featured: true,
        },
        {
          id: "b4",
          name: "Old Shelter",
          kind: "hike",
          point: [-1100, -400],
          approximate: true,
        },
      ],
    },
    lodges: {
      license: "CC0-1.0",
      lodges: [
        {
          id: "base",
          name: "Base Lodge",
          point: [900, 940],
          dining: "Soup and bread.",
          busyness: {
            from: 8,
            typical: [0.2, 0.3, 0.3, 0.5, 0.8, 0.7, 0.4, 0.3, 0.2],
          },
        },
        { id: "hut", name: "Top Hut", point: [40, -40] },
      ],
      places: [
        {
          id: "p1",
          name: "Testberg Peak",
          kind: "peak",
          point: [0, 0],
          description: "The top.",
        },
        {
          id: "aid",
          name: "First aid · Ski patrol",
          kind: "patrol",
          point: [900, 940],
          lodge: "base",
          description: "Ask at the desk.",
        },
      ],
      buildings: [
        {
          name: "Base Lodge",
          ...(modeled ? { model: "base" } : {}),
          height_m: 22,
          path: line(
            [880, 920],
            [920, 920],
            [920, 960],
            [880, 960],
            [880, 920],
          ),
        },
        { path: line([20, -50], [50, -50], [50, -30], [20, -30], [20, -50]) },
      ],
    },
    streams: {
      license: "CC0-1.0",
      features: [
        { name: "Brook", path: line([-200, 200], [-900, 1800]) },
        {
          lake: true,
          path: line([1400, 1000], [1600, 1000], [1600, 1200], [1400, 1000]),
        },
      ],
    },
    roads: {
      license: "CC0-1.0",
      features: [{ name: "Hill Road", path: line([900, 1000], [1000, 1900]) }],
    },
    notes: [
      {
        id: "n1",
        targetType: "offmap",
        targetId: "b2",
        category: "access",
        title: "Crosses private land",
        body: "Ask the owner before you go.",
        author: "Tester",
        createdAt: "2026-12-01T00:00:00Z",
      },
    ],
    operations: {
      illustrative: false,
      source: "fixture",
      today: day("old", "t4"),
      previous: day("cabin2", "t3"),
    },
    weather: {
      today: report("2026-12-27T15:00:00Z"),
      previous: report("2026-12-26T17:00:00Z"),
    },
    grids: {
      dem: encodeGrid(dem, SIZE),
      far: encodeGrid(far, FAR),
      canopy: encodeGrid(canopy, CANOPY),
      hazards: encodeGrid(hazards, SIZE),
    },
    ...change,
  };
}

/**
 * The invented resort with open slopes above the forest, which ends at `limit`
 * meters. OpenStreetMap has only a knob on its flank, and not the summit.
 */
export function alpine(limit = 700) {
  const raw = resort({}, { trees: (x, z, height) => (height < limit ? 2 : 0) });
  raw.lodges.places[0] = {
    id: "knob",
    name: "Little Knob",
    kind: "peak",
    point: [-1100, 700],
  };
  raw.mountain.cameras.push({
    name: "Top-Down",
    target: [0, 0],
    eye: [0, 5200, 1],
    width_m: 3400,
  });
  return raw;
}

/** The invented resort with computed navigation. The zones run from west to east. */
export function computed() {
  const raw = resort(),
    area = SIZE * SIZE,
    grid = new Uint8Array(2 * area);
  for (let k = 0; k < area; k++) {
    const x = (k % SIZE) * SPACING - RADIUS,
      z = Math.floor(k / SIZE) * SPACING - RADIUS;
    grid[k] = x < -1000 ? 1 : x > 1700 ? 3 : x > 1000 ? 2 : 0;
    grid[area + k] = z < -500 ? 2 : z < 0 ? 1 : 0;
  }
  raw.mountain.backcountry = { available: true, because: ["fixture"] };
  raw.mountain.terrain.navigation = {
    file: "navigation.bin",
    size: SIZE,
    type: "uint8",
    planes: 2,
  };
  raw.grids.navigation = encodeGrid(grid, SIZE);
  raw.navigation = {
    license: "CC0-1.0",
    source: "fixture",
    cutback: [
      {
        id: "cutback-1",
        path: [
          [1000, 1200],
          [1000, -1200],
        ],
      },
    ],
    corridors: [
      {
        id: "corridor-1",
        path: [
          [-1100, -700],
          [-900, 300],
          [-600, 1100],
        ],
        drop_m: 120,
        length_m: 1900,
        slope_deg: 24,
        maxSlope_deg: 33,
        cover: 0.4,
        hike: true,
        approach: [
          [-500, -900],
          [-900, -900],
          [-1100, -700],
        ],
        approachMaxSlope_deg: 27,
      },
    ],
  };
  return raw;
}

/** Bumps too small for the elevation grid, in meters above the hill. */
export const bumps = (x, z) =>
  1.5 * Math.sin(x / 2.5) * Math.sin(z / 2.5) + 3 * Math.sin((x + z) / 15);
/**
 * The invented resort with streamed 1 m tiles around its summit. The ground
 * there is the same hill with `bumps` on it.
 */
export function detailed(
  keys = ["2-2", "3-2", "4-2", "2-3", "3-3", "4-3"],
  raw = resort(),
) {
  const { tile, side } = DETAIL,
    scale = 0.1,
    offset_m = 400;
  raw.mountain.detail = { folder: "detail", scale, offset_m, tiles: keys };
  raw.tiles = Object.fromEntries(
    keys.map((key) => {
      const [i, j] = key.split("-").map(Number),
        cells = new Uint16Array(side * side);
      for (let b = 0; b < side; b++)
        for (let a = 0; a < side; a++) {
          const x = i * tile + a - 1 - RADIUS,
            z = j * tile + b - 1 - RADIUS;
          cells[b * side + a] = Math.round(
            (hill(x, z) + bumps(x, z) - offset_m) / scale,
          );
        }
      return [key, encodeGrid(cells, side)];
    }),
  );
  return raw;
}

/** A park and dedicated pipe on separate measured lines. */
/** Water of every kind, with all that a pack can tell about it. */
export function wetland(raw = resort()) {
  const ring = (x, z, size) => [
    [x, z],
    [x + size, z],
    [x + size, z + size],
    [x, z + size],
    [x, z],
  ];
  raw.streams.features = [
    {
      name: "Big River",
      kind: "river",
      width_m: 12.5,
      path: [
        [-1900, 1500],
        [1900, 1500],
      ],
    },
    { kind: "river", lake: true, path: ring(200, 1400, 200) },
    {
      kind: "stream",
      intermittent: true,
      path: [
        [300, 300],
        [300, 900],
      ],
    },
    {
      kind: "stream",
      underground: true,
      path: [
        [300, 900],
        [300, 1000],
      ],
    },
    {
      kind: "ditch",
      path: [
        [300, 1000],
        [300, 1490],
      ],
    },
    {
      kind: "canal",
      path: [
        [-900, 700],
        [-900, 1490],
      ],
    },
    { kind: "lake", lake: true, path: ring(-600, 600, 180) },
    { kind: "pond", lake: true, path: ring(700, 700, 60) },
    { kind: "reservoir", lake: true, path: ring(-1500, -1500, 120) },
  ];
  return raw;
}
/** As many buildings, and lines of water, as the largest resorts have. */
export function village() {
  const raw = resort();
  raw.streams.features = Array.from({ length: 700 }, (_, k) => ({
    path: Array.from({ length: 12 }, (_, i) => [
      ((k * 389) % 3400) - 1700 + 9 * i,
      ((k * 1553) % 3400) - 1700 + 13 * i + 6 * (i % 2),
    ]),
  }));
  raw.lodges.buildings = Array.from({ length: 3000 }, (_, k) => {
    const [x, z] = [((k * 617) % 3600) - 1800, ((k * 1361) % 3600) - 1800],
      [u, v] = [Math.cos(k), Math.sin(k)],
      corner = (a, b) => [x + a * u - b * v, z + a * v + b * u];
    const corners = [
      corner(0, 0),
      corner(22, 0),
      corner(22, 11),
      corner(13, 11),
      corner(13, 19),
      corner(0, 19),
    ].map((p) => p.map(Math.round));
    return { path: [...corners, corners[0]] };
  });
  return raw;
}
export function parkResort() {
  const raw = resort();
  raw.trails.features[0].park = true;
  Object.assign(raw.trails.features[2], { park: true, halfpipe: true });
  return raw;
}

import { readFileSync } from "node:fs";
import Ajv from "ajv/dist/2020.js";
import formats from "ajv-formats";
import { DETAIL, decodeGrid, tileAt, TREES, ZONES } from "../../engine/pack.js";
import { ring } from "./geometry.mjs";

const STILL = ["lake", "pond", "reservoir"];
const METRICS = ["length_m", "drop_m", "maxSlope_deg"];

export function compile(file) {
  const ajv = new Ajv({
    strict: true,
    strictRequired: false,
    allowUnionTypes: true,
    allErrors: true,
  });
  formats(ajv);
  const check = ajv.compile(JSON.parse(readFileSync(file, "utf8")));
  return (data) =>
    check(data)
      ? []
      : check.errors.map(({ instancePath, message, params }) =>
          [
            instancePath.slice(1) || "top level",
            message,
            params.additionalProperty,
            params.allowedValues?.join(", "),
          ]
            .filter(Boolean)
            .join(" "),
        );
}
const schema = compile(new URL("../../pack.schema.json", import.meta.url));

/** Returns a list of problems. An empty list means the pack is valid. */
export function validatePack({ grids, tiles, lodgeModels, ...raw }) {
  const problems = schema(raw);
  // Cross-references are only meaningful once the shapes are right.
  if (problems.length) return problems;
  const {
    mountain,
    trails,
    lifts,
    backcountry,
    lodges,
    notes,
    operations,
    navigation,
    streams,
  } = raw;
  const groups = {
    trail: trails.features,
    lift: lifts.features,
    offmap: backcountry.features,
    lodge: lodges.lodges,
    place: lodges.places,
    corridor: navigation?.corridors ?? [],
    cutback: navigation?.cutback ?? [],
  };
  const ids = new Map();
  for (const [type, features] of Object.entries(groups))
    for (const f of features) {
      if (ids.has(f.id))
        problems.push(
          f.id + " is used twice (" + ids.get(f.id) + ", " + type + ")",
        );
      ids.set(f.id, type);
      for (const [x, z] of [...(f.path ?? [f.point]), ...(f.approach ?? [])])
        if (Math.max(Math.abs(x), Math.abs(z)) > mountain.radius_m) {
          problems.push(f.id + " leaves the terrain at " + [x, z]);
          break;
        }
      if (!f.area) continue;
      if (!ring(f.path ?? []))
        problems.push(f.id + " is an area, but its outline is not closed");
      if (type === "trail" && METRICS.some((key) => key in f))
        problems.push(
          f.id + " is an area, which has no length, drop or pitch along a line",
        );
    }
  for (const f of navigation?.corridors ?? []) {
    if (!f.approach) continue;
    if (!f.hike)
      problems.push(f.id + " has a way up, but its top needs no climb");
    if (String(f.approach.at(-1)) !== String(f.path[0]))
      problems.push(f.id + " has a way up that does not lead to its top");
  }
  for (const f of backcountry.features)
    if (["hazard", "exit"].includes(f.kind) && !f.point)
      problems.push(f.id + " needs a single point for a " + f.kind);
  for (const l of lifts.features)
    if (l.openAir && l.archetype !== "gondola")
      problems.push(l.id + " has open cabins, but it is not a gondola");
  for (const t of trails.features)
    if (t.width_m && (!t.glade || t.area))
      problems.push(t.id + " has a glade width, but it is not a glade line");
  for (const t of trails.features)
    if (t.grooming === "classic" && (t.glade || t.area))
      problems.push(t.id + " cannot be groomed on a glade or area");
  for (const t of trails.features)
    if (t.halfpipe && !t.park)
      problems.push(t.id + " has a halfpipe but is not a terrain park");
  for (const { name, kind, lake, width_m, underground } of streams.features) {
    const water = "water " + (name ?? kind);
    if (!lake && STILL.includes(kind)) problems.push(water + " is not an area");
    if (lake && (width_m || underground))
      problems.push(
        water + " is an area, so only its outline says how wide it is",
      );
  }
  const noted = new Set();
  for (const n of notes) {
    if (noted.has(n.id)) problems.push("note " + n.id + " is used twice");
    noted.add(n.id);
    if (n.targetType !== "pin" && ids.get(n.targetId) !== n.targetType)
      problems.push(
        "note " +
          n.id +
          " targets " +
          n.targetType +
          " " +
          n.targetId +
          ", which is not in the pack",
      );
  }
  for (const day of ["today", "previous"])
    for (const [type, list] of [
      ["lift", Object.keys(operations?.[day]?.lifts ?? {})],
      ["trail", operations?.[day]?.closedTrails ?? []],
    ])
      for (const id of list)
        if (ids.get(id) !== type)
          problems.push(
            "operations " + day + " names unknown " + type + " " + id,
          );
  for (const camera of mountain.cameras)
    for (const id of camera.labels ?? [])
      if (!ids.has(id))
        problems.push(
          "camera " + camera.name + " labels unknown feature " + id,
        );
  const models = new Set();
  for (const { model } of lodges.buildings) {
    if (!model) continue;
    if (ids.get(model) !== "lodge")
      problems.push("Unknown lodge model " + model);
    if (models.has(model)) problems.push("Duplicate lodge model " + model);
    models.add(model);
  }
  for (const p of lodges.places)
    if (p.lodge && ids.get(p.lodge) !== "lodge")
      problems.push("place " + p.id + " belongs to unknown lodge " + p.lodge);

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: mountain.timezone });
  } catch {
    problems.push("timezone " + mountain.timezone + " does not exist");
  }

  const { terrain, radius_m } = mountain;
  if (terrain.dem.size % 2 === 0) problems.push("terrain dem size must be odd");
  for (const [name, spec] of Object.entries(terrain)) {
    try {
      decodeGrid(grids[name], spec);
    } catch (error) {
      problems.push("terrain " + name + ": " + error.message);
    }
  }
  if (!navigation !== !terrain.navigation)
    problems.push("navigation needs both its grid and its lines");
  else if (navigation) {
    const { size, planes } = terrain.navigation,
      area = size * size;
    if (size !== terrain.dem.size || planes !== 2)
      problems.push("terrain navigation must have two planes on the dem grid");
    else if (
      decodeGrid(grids.navigation, terrain.navigation).some(
        (v, i) => v >= (i < area ? ZONES : TREES).length,
      )
    )
      problems.push("terrain navigation holds an unknown zone or tree class");
  }
  if ((terrain.dem.size - 1) * terrain.dem.spacing_m !== 2 * radius_m)
    problems.push("terrain dem does not span the radius");
  if (terrain.hazards.size !== terrain.dem.size || terrain.hazards.planes !== 2)
    problems.push("terrain hazards must have two planes on the dem grid");
  const { detail } = mountain;
  if (detail && terrain.dem.spacing_m !== 10)
    problems.push("streamed ground needs a dem with a node every 10 m");
  for (const key of detail?.tiles ?? []) {
    if (tileAt(key).some((at) => (at + 1) * DETAIL.tile > 2 * radius_m))
      problems.push("detail tile " + key + " leaves the terrain");
    if (!tiles?.[key]) {
      problems.push("detail tile " + key + " is missing");
      continue;
    }
    try {
      decodeGrid(tiles[key], { size: DETAIL.side, type: "uint16" });
    } catch (error) {
      problems.push("detail tile " + key + ": " + error.message);
    }
  }
  return problems;
}

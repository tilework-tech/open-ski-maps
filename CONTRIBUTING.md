# Contributing

Local knowledge is what this project needs most. Small pull requests are welcome, including a single glade.

## Add a trail, glade, place or backcountry line

1. Open the layer in `mountains/<mountain>/`:

   | File | Contents | Shape | Required properties |
   | --- | --- | --- | --- |
   | `trails.geojson` | Named trails | LineString or Polygon | `name`, `difficulty`, `source` |
   | `glades.geojson` | Tree skiing inside the boundary | LineString or Polygon | `name`, `difficulty`, `source` |
   | `backcountry.geojson` | Lines and zones outside the boundary | LineString or Polygon | `name`, `difficulty`, `egress`, `source` |
   | `pois.geojson` | Lodges, food, patrol, parking, viewpoints | Point | `name`, `kind`, `source` |

2. Add a feature to `features`. [geojson.io](https://geojson.io) can draw the shape for you.

   ```json
   {
     "type": "Feature",
     "properties": {
       "name": "Your glade",
       "difficulty": "black",
       "source": "My GPS track, February 2026"
     },
     "geometry": { "type": "LineString", "coordinates": [[-72.81, 43.61], [-72.811, 43.612]] }
   }
   ```

3. Run `npm run check:mountains`, or open the pull request and let the checks run.

Details:

- Coordinates are longitude first, then latitude.
- `difficulty` is `green`, `blue`, `black` or `double-black`.
- `kind` is `summit`, `lodge`, `restaurant`, `patrol`, `parking`, `viewpoint` or `other`.
- `egress` says how skiers get back to a lift or road. Backcountry entries can also list `hazards`, such as `["cliff band at 900 m"]`.
- `notes` is optional on every feature. Other properties are rejected, so typing mistakes do not lose data.

## Where data may come from

Use your own GPS tracks, your own visits, or public-domain data such as USGS. Say which in `source`.

Do not copy from resort trail maps, guidebooks or commercial apps.

Do not add OpenStreetMap data to these files either. They are MIT licensed, and OpenStreetMap data must stay under the Open Database License (ODbL). Anything the project derives from OpenStreetMap goes in separate files marked ODbL, with credit to OpenStreetMap contributors.

## Before you share a backcountry line

- Leave out lines that cross closed terrain or private land without permission.
- Describe hazards plainly. Someone may read your entry before skiing it.
- Leave out unofficial glades if the people who maintain them want them kept quiet.

## Add a mountain

Copy `mountains/killington`, rename the folder, and edit `mountain.json`. Its `id` must match the folder name, and every feature must fall inside `bounds`. Empty the four layers, then run `npm run check:mountains`.

## Change code

Run `npm test` and `npm run build` before you open a pull request. Add a test when you change behavior. [AGENTS.md](AGENTS.md) lists the rules that are easy to miss.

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

## Correct a map

Never edit files in `mountains/<slug>/pack/`. The next build replaces them. Put corrections in `mountains/<slug>/config.json`, keyed by OpenStreetMap ID, and run `npm run mountain -- <slug>`. A `null` removes the feature. [pipeline/config.schema.json](pipeline/config.schema.json) describes every field.

```json
{
  "lifts": { "123": { "name": "Sunburst Six", "archetype": "bubble-6", "color": "#ff8118" }, "124": null },
  "trails": { "456": { "difficulty": "expert", "glade": true } },
  "backcountry": { "789": { "accessLabel": "Private land · No access assumed" } }
}
```

- By default, lines tagged `freeride` go to Backcountry. Set `trails.<id>.difficulty` only for a verified resort run. Keep touring and off-map terrain out of the resort trail layer. For a mapped line beyond the ski area boundary, list it in `routes` with the kind `tour`. If OpenStreetMap tags a run as downhill but skiers can only reach it on foot or skins, also set `trails.<id>` to `null`, as at Cuchara Mountain Park.
- Look for false steps in lidar before you trust pitch or cliffs. To leave out a faulty survey, name it in `skipLidar` and explain why in `sources.md`.
- For a United States lodge that OpenStreetMap lacks, add `lodge-ornl-<BUILD_ID>` to `lodges`. The ID comes from [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24).
- The builder picks the restaurants and huts near runs and lifts. `null` removes one and `{}` keeps one that the rules leave out, under `places` for a restaurant and under `lodges` for a hut. To add one that OpenStreetMap lacks, give its name a `kind` of `food` and either `coordinates` in **latitude, longitude** order or the `lodge` that it is in. Name your source in `sources.md`. The [pipeline notes](pipeline/docs.md#core-implementation) list the distances.
- To refresh only the lodges, places and buildings of a built map, run `npm run mountain -- <slug> --lodges` and check the list of what it added and removed. Some older maps have lodge IDs such as `lodge-way-123`, which become plain OpenStreetMap IDs. The refresh stops if the notes or cameras in the built pack still name an old one.
- The builder fills in the mapped services of a lodge and the restaurants inside it. Other details stay empty until someone supplies them. Do not guess hours, menus, services or crowds.
- To keep a run or lift closed until further notice, set `outOfService` to the reason, in `trails.<id>` or `lifts.<id>`. Use it only for a closure that you can source, not for daily status. A live report overrides it. A lift that is gone for good is `retired` instead.
- When a lift was rebuilt on another line and OpenStreetMap still has the old one, set `lifts.<id>.coordinates` to the points of its line, in **latitude, longitude** order. Take them from an open source such as USDA aerial imagery, credit it in `attribution` and explain it in `sources.md`, as at [Wild Mountain](mountains/wild-mountain/sources.md). The same setting joins a lift that OpenStreetMap splits into pieces, as at [Buck Hill](mountains/buck-hill/sources.md). Remove it once OpenStreetMap is right.
- If OpenStreetMap still tags a lift as `abandoned`, set `lifts.<id>.retired` to `false` only after confirming that the current lift uses that way’s alignment. This overrides only the `abandoned` tag.
- `notes.json` holds community notes. Copy the shape of an entry in [Killington's notes](mountains/killington/notes.json). `notes` in [pack.schema.json](pack.schema.json) lists every field, also those of a terrain park feature.
- To limit Backcountry to reviewed features, set `reviewedRoutesOnly` to `true`. List any approved in-bounds paths by OpenStreetMap way ID in `routes`. Check the trail layer separately for runs that cross the boundary.
- At the boundary, mark verified exits. Outside it, mark hazards only. Add each point to `markers` with its `id`, `name`, `kind` (`exit` or `hazard`) and `coordinates` in **latitude, longitude** order. Set `featured` to `true` to show the marker with Backcountry on. Leave out paths beyond the boundary.
- The builder decides whether a map offers Backcountry. It needs a verified exit or hazard, a mapped ski route with a real descent, or a long skiable slope beside the lifts. Forest tracks and hiking paths near a hill do not count. The [pipeline notes](pipeline/docs.md#core-implementation) list the limits.
- Maps that offer Backcountry get hike zones, cut-back lines, tree density and ski lines automatically. To keep the mapped features alone, set `"navigation": false` in `config.json` and run `npm run backcountry -- <slug>`. Remove the setting and rerun the command to restore computed navigation.
- If a result looks wrong, correct the lifts or runs in `config.json`, or the roads in OpenStreetMap, and rebuild. Never edit the computed files.
- A rebuild reads today's OpenStreetMap, which may differ from the published pack. Read the review list, compare the maps, and update the row in [test/reviewed.test.mjs](test/reviewed.test.mjs) if the change is intended.
- The first 289 maps after Killington came from earlier exporters. Their configs rebuild, but some lodges that OpenStreetMap lacks or maps as points, a few runs and Cannon's retired tramway can differ. The builder also lacks the Ontario and Nova Scotia surveys that fill lidar gaps on the maps that credit them. In Canada it now fills gaps from the 30 m national model before Terrain Tiles, so heights there can change too. Until someone reviews the rebuilt map, keep the pack and use `--weather`.

## Add a mountain

Follow [Add a mountain](README.md#add-a-mountain). The builder adds the mountain to [mountains/index.json](mountains/index.json) and marks it live. Then:

1. Check the entry. `slug` is the web address, and `aliases` keeps older addresses working. `region` is the code of the state or province in [mountains/regions.json](mountains/regions.json). A resort on a state line belongs to the first state that its pack names. The builder sets `liveOps`, so do not edit it. To give a mountain live status, [add a source](docs/live-feeds.md#add-a-source). For the first mountain in a state or province, or a mountain in another country, read [Add a region](web/docs.md#add-a-region).
2. Add the slug to the region list in [web/test/explorer.test.ts](web/test/explorer.test.ts) and a row to [test/reviewed.test.mjs](test/reviewed.test.mjs). In the same file, add rows to `outlines` and `steep` when their counts are not zero. Raise the totals in both files, and for a Canadian mountain also in [test/credits.test.mjs](test/credits.test.mjs). If the resort is in [pipeline/top-250-na.json](pipeline/top-250-na.json), set its `status` to `live` and add its `slug`.
3. If the scan in [test/decoupled.test.mjs](test/decoupled.test.mjs) reports a run whose name is ordinary words, such as "Time Zone", add the words to [test/common-words.txt](test/common-words.txt). Never add a word that identifies a place.
4. Where USGS 1 m lidar has gaps, look for newer surveys in [The National Map](https://apps.nationalmap.gov/downloader/) as original product resolution (OPR) and name them in `usgsSurveys`. Otherwise list available 1/9 arc-second NED archive names in `usgsNed`, best first. Use the `ned19_` names without `.zip` and credit the survey in `attribution`. Check for false elevation steps at survey edges before relying on the reported pitch.
5. In Canada, check `timezone` in `pack/mountain.json`. The nearest climate station can carry the wrong zone. If it does, set `timezone` in `config.json` and rebuild. In Saskatchewan, always set it to `America/Regina`. For British Columbia and Alberta, build with a Node whose `node -p process.versions.tz` prints 2026c or newer, and for Manitoba 2026e or newer.
6. Run `npm run check:mountains`, `npm run lint`, `npm test` and `npm run build`.

## Change code

Run `npm test` and `npm run build` before you open a pull request. If you change accounts, shared notes or `firestore.rules`, also run [`npm run test:accounts`](docs/accounts.md#test). Add a test when you change behavior. [AGENTS.md](AGENTS.md) lists the rules that are easy to miss.

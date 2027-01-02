# Lodge models for Killington and Snowbird

From the repository root, with Node.js and Blender 4.3.2 on the path, run

```sh
node tools/lodges/build.mjs
node --test test/lodge-models.test.mjs
node --test --test-name-pattern='lodge models' test/browser/performance.test.mjs
```

Set `BLENDER` to the executable path if needed. The [builder](build.mjs) reads the two existing packs and rewrites only their `pack/lodges.json` and `pack/lodges.glb`. The website uses the checked-in files and needs no Blender installation.

## Geometry and placement

- `lodgeModels` in each mountain’s `config.json` lists lodge IDs. Older packs lack building IDs, so the builder matches a building by name first, then by the polygon containing the lodge point. Snowshed’s point falls outside its concave outline. Ambiguous matches stop the build.
- [build.py](build.py) constructs each lodge in meters around its map point. The base follows the pack polygon. Roofs, wings, heights, terraces and window spacing are estimates from exterior views. The 22 m height in these packs is a procedural default. The Nest uses the old Mid Gad Restaurant outline with the replacement building’s exterior.
- Each GLB has one named mesh per lodge ID. `KHR_mesh_quantization` stores local positions in steps of 1/128 m alongside linear RGB colors. The opaque material uses the fourth color byte to select stone, timber, concrete or plain paint. The final quads mark window openings. Mesh extras record their count and the source outline. The [loader](../../engine/lodge-models.js) replaces vertices at `BOTTOM` with the foundation depth on the drawn terrain. Keep that marker on all ground supports.
- A full mountain build stops if a configured footprint changes. To refresh it, temporarily omit `lodgeModels` from that config, rebuild the mountain, then restore the reviewed IDs. Check the wall indices in the design functions and the angles in `DESIGNS` against the new outline, regenerate and inspect the result before committing.

## Sources

The scripts use the repository’s [MIT license](../../LICENSE). The GLBs include the [pack outlines](../../mountains/LICENSE.md) from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The Summit adapts [USA Structures](https://www.arcgis.com/home/item.html?id=0ec8512ad21e4bb987d7e848d14e7e24) BUILD_ID 50871162 from Oak Ridge National Laboratory and FEMA, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The references below informed the original geometry. No photographs or textures from them are included.

| Lodge                 | Exterior reference                                                                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K-1                   | [Mountain Times](https://mountaintimes.info/2022/11/23/new-k-1-base-lodge-to-debut-at-world-cup/) · tall glazing and upper deck                                                                       |
| Peak                  | [Killington](https://killington.com/peak-lodge) · panoramic dining room                                                                                                                               |
| Bear Mountain         | [Killington](https://killington.com/bear-mountain-lodge-dining) · lodge and sun deck                                                                                                                  |
| Snowshed and Ramshead | [Town of Killington, architectural survey](https://www.killingtontown.com/vertical/sites/%7BE4345A2E-9636-47A3-9B74-2E6220745729%7D/uploads/App_H._Section_106_DOE.pdf#page=95) · rooflines and wings |
| Skyeship              | [Lift Blog](https://liftblog.com/skyeship-stage-i-killington-vt/) · gondola concourse and canopy                                                                                                      |
| Snowbird Center       | [Lift Blog](https://liftblog.com/aerial-tram-snowbird-ut/) · concrete terraces facing the separate tram station                                                                                       |
| The Summit            | [Reaveley Engineers](https://www.reaveley.com/projects/the-summit-at-snowbird) · faceted glass end and concrete stair portal                                                                          |
| The Cliff Lodge       | [Reaveley Engineers](https://www.reaveley.com/projects/cliff-lodge-expansion-and-remodel) · horizontal floor bands, atrium and rooftop pool                                                           |
| Creekside             | [Lift Blog, view down Mid-Gad](https://liftblog.com/wp-content/uploads/2022/07/img_9724.jpg?w=950) · low roof and timber-framed upper windows                                                         |
| The Nest              | [Reaveley Engineers](https://www.reaveley.com/projects/snowbird-ski-resort-the-nest-restaurant-replacement) · cantilevered dining hall and diagonal glazing grid                                      |

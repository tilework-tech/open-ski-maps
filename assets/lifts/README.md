# Killington lift model kit

Import `carrier.glb`, `tower.glb` or `terminal.glb` directly into a glTF 2.0 viewer or game engine. Each file includes its materials. These stylized models and the example span use illustrative dimensions.

| Folder | Lift | Source index |
| --- | --- | --- |
| `k1/` | K-1 Express Gondola | 0 |
| `snowdon/` | Snowdon Six Express | 1 |
| `skye/` | Skye Peak Express | 2 |

## Placement and motion

- Use metres, +Y up and +X forward. Place the carrier origin on the cable at the grip. Tower and terminal origins sit at cable height midway between lanes.
- The GLBs contain static poses. Rotate the chair’s `Bar` around local Z to 1.84 radians to raise it. On Snowdon, raise `Hood` to 1.3 radians first. Return each to zero to lower it.
- For a moving example, call `span(index)` from [src/span.js](src/span.js), add its `group` to your Three.js scene and call `update(elapsedSeconds)` on the returned object each frame. Pass total simulation time.

## Edit and rebuild

Edit the generators in [src/models](src/models). From the repository root, run `npm test`, then `npm run lifts:export` to rewrite the nine GLBs. The export reloads each file and compares its triangle count with the source.

The kit is tested with Three.js 0.180. It imports a lettering font that 0.188 no longer ships.

## Reference scope

The K-1 cabin follows the 2018 Sigma Diamond shape, including the paired door racks. Snowdon Six has one blue weather hood. Skye Peak Express represents the open detachable quad. Frames, grips, drives, line spacing and the snowy hill are simplified for visualization. Do not use them as construction drawings or surveyed terrain.

Reference galleries from Lift Blog

- https://liftblog.com/k1-killington-vt/
- https://liftblog.com/snowdon-six-express-killington-vt/
- https://liftblog.com/skye-peak-express/

Third-party licenses for Three.js and the lettering font are in [THIRD-PARTY.txt](THIRD-PARTY.txt).

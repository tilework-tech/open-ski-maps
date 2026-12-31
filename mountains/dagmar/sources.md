# Dagmar Ski Resort · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-31.

- The [HRDEM](https://open.canada.ca/data/en/dataset/957782bf-847c-4644-a757-e383c0057995) surveys ON-Central_East_2025 (74%) and TRCA-GTA_2023 (26%) from Natural Resources Canada cover the whole map at 1 m.
- Dagmar is a separate ski area 2 km south of [Ski Lakeridge](../ski-lakeridge). The two maps share no run, lift or route, and a test checks this. The config sets `"reviewedRoutesOnly": true`, because the forest tracks between the hills are already on the Lakeridge map.
- The 20 runs and 6 lifts match the resort’s [trail list](https://www.skidagmar.com/trailmap/). It marks Compound, Compound Snow Zone, Impound, Impound Jumpline, Dog Pound and Puppy Pound as terrain parks. OpenStreetMap tags them as freeride, so the config makes them parks without a grade.
- The Glades is a run through dense tree cover, so the map marks it as a glade.
- OpenStreetMap has no seat counts. The resort lists [two quads and two triples](https://www.skidagmar.com/about/). [Lift Blog](https://liftblog.com/dagmar-on/) names Big Daddy and Favourite as the quads, and Little Momma and Rendezvous as the triples.
- **Known gap:** the top terminal of Big Daddy [moved uphill in 2025](https://liftblog.com/big-daddy-dagmar-on/). [OpenStreetMap](https://www.openstreetmap.org/way/257947949) still has the older, shorter line, and no open source with the new position was found. Rebuild once OpenStreetMap has it.
- The hill stays open [until 9:30 pm](https://www.skidagmar.com/) on most days. No source says which runs have lights, so none is marked as lit.
- The map does not offer Backcountry. The builder found no mapped route or slope beside the lifts that is large enough, so it computes no ski lines.
- The map shows no live status.

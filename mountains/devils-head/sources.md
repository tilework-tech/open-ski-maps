# Devil's Head Ski Area · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Extract and checks dated 2026-12-31.

- The [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) survey WI_8County_2020_A20 covers the whole map at 1 m.
- The six quads and two carpets match the resort’s [trail map](https://www.devilsheadresort.com/wp-content/uploads/2023/05/IMG_4516-scaled-1.jpeg). OpenStreetMap has only numbers for four chairs and no name for two. By their place on the trail map, these two are Chair 4 and Chair 4¼.
- Three lines at the east edge, such as [this one](https://www.openstreetmap.org/way/1301655762), are left out. They have no name and no grade, OpenStreetMap marks them as ungroomed, and the trail map labels that slope “Future lift and 5 runs”.
- OpenStreetMap tags [Devil's Air Park](https://www.openstreetmap.org/way/755068676) as freeride. The trail map marks it as terrain park, so the map shows a park without a grade. The trail map puts the name [Sidewinder](https://www.devilsheadresort.com/?p=74), the resort’s main park, on its middle part.
- The resort sells [night tickets](https://www.devilsheadresort.com/ski-resort-mountain-sauk-merrimac-wi-wisconsin/lift-tickets/). OpenStreetMap does not say which runs are lit.
- The map does not offer Backcountry. The builder found no mapped route or slope beside the lifts that is large enough, so it computes no ski lines. The ski area borders [Parfrey’s Glen](https://dnr.wisconsin.gov/topic/statenaturalareas/ParfreysGlen), a state natural area where hiking off the signed trail is [not allowed](https://docs.legis.wisconsin.gov/code/admin_code/nr/001/45/13/2/c) (NR 45.13(2)(c)). The config also sets `navigation` to `false`, so that a later change of the limit cannot draw ski lines there.
- The map shows no live status, because no report is wired for it.

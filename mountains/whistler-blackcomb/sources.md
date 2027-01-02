# Whistler Blackcomb · source notes

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, Overpass extract of 2026-12-29. Lodges and places use an extract of 2027-01-02. Terrain flags have no field verification.

## References

Read on 2026-12-29, for facts only:

- Boundary: <https://www.openstreetmap.org/way/474288286>
- Closed terrain on Whistler Peak: <https://snowbrains.com/whistler-blackcomb-terrain-105-acres-closed/> and <https://unofficialnetworks.com/2026/11/25/whistler-peak-terrain-closed-2026-27/>
- Lift and trail names: <https://www.whistlerblackcomb.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx>
- Avalanche forecast: <https://avalanche.ca/>
- Restaurants in the lodges, read on 2027-01-02: <https://www.whistlerblackcomb.com/explore-the-resort/the-village/dining/christines>, <https://www.whistlerblackcomb.com/explore-the-resort/the-village/dining/steeps> and <https://www.whistlerblackcomb.com/explore-the-resort/the-village/dining/umbrella-bar.aspx>

## Reviewed

- OpenStreetMap marks Whistler Bowl, West Cirque, East Ridge, Sneaky Pete and The Coffin as closed for 2027, and the press reports the same closure after the rockslides of 2026. The runs show as out of service. A live report overrides this.
- OpenStreetMap grades 22 lines as freeride. Only Grey Zone is on the resort’s trail list, so only it is a run. The others are inside the ski area and show off the map’s run list, with a label that says so.
- One freeride line is left out because its mapped name is a slur.
- DOA leaves the ski area boundary, so it is a ski tour.
- Two groups of runs 5 km apart are called Everglades. The resort reports the one on Blackcomb, so the other carries the name of its mountain and shows no status.
- The Kadenwood Gondola is private and left out. The Bubly Tube Park has no mapped lift.
- Snowshoe loops in the valley are left out of Backcountry.
- Restaurants on the streets of the village are left out. Those on the mountain and at the lifts stay. A Tim Hortons on a street in Creekside is 148 m from a run, near enough for the builder, so the config removes it.
- OpenStreetMap lacks Christine's, Steeps Grill and the Umbrella Bar. The resort places Christine's in Rendezvous Lodge, Steeps Grill in Roundhouse Lodge and the Umbrella Bar outside Roundhouse Lodge. Their markers use the point of the lodge.
- Two restaurant points beside Rendezvous Lodge and Crystal Hut have no name, so they are left out.
- OpenStreetMap gives the whole ride time of the Whistler Village and Blackcomb gondolas to each of their two parts. It is shared out by length.
- OpenStreetMap maps no backcountry gate, so the map shows none.
- [ski-line-exclusions.json](ski-line-exclusions.json) keeps computed ski lines off the areas that OpenStreetMap marks as "Permanently Closed" for avalanche danger, and off its mapped cliffs (read on 2026-12-30). The terrain gives no cliff flags here, and OpenStreetMap does not map every cliff.

## Terrain

NRCan HRDEM 1 m lidar (Squamish 2016), with a few cells from LidarBC, covers the valley, 8% of the map. [NRCan MRDEM-30](https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da), a 30 m ground model, fills the rest. Against the lidar it is off by 2.7 m (standard deviation), and Terrain Tiles by 4.1 m. No cliff flags are shown.

## Live status

The report page holds the data for its own scripts, as on the other sites of Vail Resorts.

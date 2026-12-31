// What people checked by hand on each mountain. A rebuild or an import that
// loses one of these decisions fails here.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { folder, load, slugs } from "./packs.mjs";

const catalog = JSON.parse(
  readFileSync(new URL("../mountains/index.json", import.meta.url), "utf8"),
);
const live = catalog.filter((m) => m.status === "live");

// Exact totals from the reviewed sources. After an intended refresh of the map
// data, review the difference and update the row.
// slug, mapped runs, lifts, lit runs, off-map features, notes
const counts = [
  ["canyon-ski-resort", 31, 5, 0, 21, 0],
  ["misery-mountain", 32, 3, 0, 32, 0],
  ["hidden-valley-ab", 12, 3, 0, 11, 0],
  ["whispering-pines", 19, 3, 0, 26, 0],
  ["vista-ridge", 12, 4, 0, 27, 0],
  ["winsport", 13, 6, 9, 47, 0],
  ["kinosoo-ridge", 13, 3, 0, 4, 0],
  ["sunridge", 16, 5, 11, 42, 0],
  ["rabbit-hill", 8, 7, 0, 41, 0],
  ["snow-valley-ab", 10, 4, 10, 52, 0],
  ["asessippi", 22, 3, 0, 5, 0],
  ["holiday-mountain-mb", 12, 3, 0, 25, 0],
  ["minnedosa-ski-valley", 8, 2, 0, 9, 0],
  ["springhill-winter-park", 5, 3, 0, 20, 0],
  ["table-mountain", 11, 3, 0, 26, 0],
  ["wapiti-valley", 16, 2, 0, 37, 0],
  ["mission-ridge-sk", 9, 3, 0, 101, 0],
  ["maverick-mountain", 23, 1, 0, 16, 1],
  ["teton-pass", 39, 3, 0, 9, 1],
  ["bear-paw-ski-bowl", 27, 2, 0, 16, 1],
  ["magic-mountain-id", 32, 2, 0, 84, 0],
  ["dollar-mountain", 28, 5, 0, 0, 0],
  ["loup-loup", 18, 3, 0, 16, 1],
  ["sitzmark", 11, 2, 0, 6, 0],
  ["anthony-lakes", 23, 3, 0, 28, 1],
  ["warner-canyon", 21, 1, 0, 20, 0],
  ["cooper-spur", 9, 1, 0, 20, 0],
  ["boreal", 30, 7, 5, 129, 0],
  ["soda-springs", 18, 4, 0, 95, 1],
  ["tahoe-donner", 18, 5, 0, 158, 1],
  ["badger-pass", 10, 5, 0, 5, 1],
  ["alta-sierra", 8, 3, 0, 28, 1],
  ["granlibakken", 1, 1, 0, 41, 0],
  ["sky-tavern", 22, 4, 0, 148, 1],
  ["utah-olympic-park", 8, 5, 0, 0, 1],
  ["woodward-park-city", 13, 2, 13, 38, 1],
  ["giants-ridge", 37, 9, 0, 27, 0],
  ["spirit-mountain", 22, 7, 18, 71, 0],
  ["mount-kato", 19, 10, 18, 10, 0],
  ["wild-mountain", 20, 8, 19, 1, 0],
  ["andes-tower-hills", 18, 5, 0, 8, 0],
  ["steeplechase", 22, 4, 0, 4, 0],
  ["buck-hill", 16, 10, 0, 5, 0],
  ["hyland-hills", 15, 8, 0, 6, 0],
  ["buena-vista", 19, 6, 0, 3, 0],
  ["detroit-mountain", 22, 4, 0, 14, 0],
  ["powder-ridge-mn", 13, 6, 0, 4, 0],
  ["coffee-mill", 14, 3, 0, 7, 0],
  ["mount-ski-gull", 12, 4, 0, 13, 0],
  ["chester-bowl", 5, 1, 3, 18, 0],
  ["dagmar", 20, 6, 0, 0, 0],
  ["double-h-ranch", 3, 2, 0, 0, 1],
  ["eagle-rock", 9, 3, 0, 0, 1],
  ["oglebay", 2, 1, 0, 3, 0],
  ["pocono-ranch-lands", 4, 1, 0, 0, 2],
  ["sapphire-valley", 2, 2, 0, 0, 0],
  ["mount-itasca", 2, 2, 0, 58, 0],
  ["mount-eyak", 15, 2, 0, 14, 1],
  ["birch-hill", 15, 2, 3, 0, 1],
  ["hilltop", 14, 2, 0, 9, 1],
  ["skeetawk", 12, 1, 0, 0, 1],
  ["hillberg", 18, 2, 0, 0, 2],
  ["harper-mountain", 21, 3, 6, 10, 2],
  ["fairmont-hot-springs", 25, 3, 0, 17, 2],
  ["mount-sima", 18, 3, 0, 7, 2],
  ["sunburst", 11, 8, 0, 9, 0],
  ["grand-geneva", 19, 6, 0, 6, 0],
  ["christmas-mountain", 13, 2, 5, 0, 0],
  ["bruce-mound", 13, 5, 0, 5, 0],
  ["camp-10", 15, 2, 0, 13, 0],
  ["mont-du-lac", 11, 3, 0, 18, 0],
  ["ausblick", 9, 2, 0, 0, 1],
  ["heiliger-huegel", 7, 2, 0, 0, 1],
  ["crystal-ridge", 9, 5, 0, 13, 0],
  ["blackhawk-ski-club", 5, 3, 0, 0, 1],
  ["cuchara-mountain-park", 9, 1, 0, 31, 1],
  ["echo-mountain", 7, 2, 0, 19, 0],
  ["howelsen-hill", 16, 4, 1, 17, 0],
  ["kendall-mountain", 10, 1, 0, 86, 0],
  ["hogadon-basin", 22, 2, 0, 90, 0],
  ["meadowlark", 23, 2, 0, 37, 0],
  ["sleeping-giant", 20, 3, 0, 15, 1],
  ["white-pine", 29, 2, 0, 35, 0],
  ["ski-cloudcroft", 27, 1, 0, 20, 0],
  ["mount-lemmon-ski-valley", 21, 3, 0, 15, 1],
  ["lee-canyon", 29, 5, 0, 14, 1],
  ["mt-holly", 18, 12, 18, 13, 0],
  ["pine-knob", 16, 12, 17, 6, 0],
  ["bittersweet", 17, 10, 0, 5, 0],
  ["alpine-valley-mi", 18, 8, 18, 33, 0],
  ["timber-ridge", 22, 9, 0, 2, 0],
  ["cannonsburg", 16, 8, 0, 25, 0],
  ["mt-brighton", 25, 11, 0, 3, 0],
  ["otsego-club", 25, 5, 2, 63, 0],
  ["the-homestead-mi", 15, 4, 0, 33, 0],
  ["swiss-valley", 13, 5, 0, 3, 0],
  ["snow-snake", 10, 3, 0, 31, 0],
  ["missaukee-mountain", 4, 2, 0, 52, 0],
  ["taos-ski-valley", 172, 12, 0, 56, 1],
  ["angel-fire", 106, 8, 0, 34, 2],
  ["ski-santa-fe", 87, 7, 0, 9, 1],
  ["ski-apache", 46, 9, 0, 20, 1],
  ["arizona-snowbowl", 57, 8, 0, 15, 1],
  ["sunrise-park", 52, 7, 0, 58, 1],
  ["aspen-snowmass", 143, 16, 0, 44, 0],
  ["aspen-mountain", 163, 6, 0, 77, 0],
  ["aspen-highlands", 118, 5, 0, 58, 0],
  ["buttermilk", 50, 8, 0, 38, 0],
  ["copper-mountain", 151, 23, 0, 34, 0],
  ["crested-butte", 149, 15, 0, 80, 0],
  ["lutsen-mountains", 103, 8, 0, 69, 0],
  ["afton-alps", 59, 17, 1, 20, 0],
  ["welch-village", 57, 10, 0, 13, 0],
  ["cascade-mountain", 58, 11, 46, 0, 0],
  ["granite-peak", 58, 7, 6, 35, 0],
  ["alpine-valley-wi", 22, 15, 2, 6, 0],
  ["christie-mountain", 24, 4, 0, 4, 0],
  ["devils-head", 25, 8, 0, 3, 0],
  ["little-switzerland", 29, 7, 0, 21, 0],
  ["mt-la-crosse", 23, 4, 23, 4, 0],
  ["nordic-mountain", 21, 6, 16, 9, 0],
  ["trollhaugen", 30, 8, 29, 11, 0],
  ["tyrol-basin", 18, 5, 0, 14, 0],
  ["whitecap-mountain", 54, 6, 0, 11, 0],
  ["wilmot-mountain", 24, 10, 21, 33, 0],
  ["huff-hills", 19, 3, 0, 57, 0],
  ["frost-fire", 9, 2, 0, 46, 0],
  ["thrill-hills", 12, 2, 0, 105, 0],
  ["bottineau-winter-park", 8, 4, 0, 82, 0],
  ["sundown-mountain", 20, 6, 0, 55, 0],
  ["crescent-hill", 16, 2, 0, 4, 0],
  ["seven-oaks", 11, 4, 0, 77, 0],
  ["great-bear", 15, 2, 0, 15, 0],
  ["chestnut-mountain", 20, 8, 0, 7, 0],
  ["villa-olivia", 7, 4, 7, 13, 0],
  ["perfect-north", 21, 12, 3, 91, 0],
  ["paoli-peaks", 12, 5, 0, 4, 0],
  ["hidden-valley-mo", 13, 7, 0, 19, 0],
  ["snow-creek", 16, 5, 13, 12, 0],
  ["mad-river-mountain", 14, 9, 0, 3, 0],
  ["alpine-valley-oh", 9, 5, 8, 23, 0],
  ["terry-peak", 28, 5, 0, 17, 0],
  ["brian-head", 72, 13, 0, 112, 1],
  ["nordic-valley", 41, 6, 0, 14, 1],
  ["eagle-point", 42, 5, 0, 66, 1],
  ["cherry-peak", 36, 4, 0, 0, 1],
  ["castle-mountain", 161, 7, 0, 28, 1],
  ["marmot-basin", 99, 6, 0, 0, 1],
  ["mount-bohemia", 148, 2, 6, 0, 0],
  ["boyne-mountain", 62, 10, 0, 48, 0],
  ["the-highlands", 54, 7, 1, 51, 0],
  ["big-powderhorn-mountain", 48, 10, 0, 39, 0],
  ["nubs-nob", 45, 9, 0, 75, 0],
  ["crystal-mountain-mi", 56, 8, 22, 49, 0],
  ["schuss-mountain", 38, 8, 0, 71, 0],
  ["caberfae-peaks", 26, 5, 15, 59, 0],
  ["treetops", 21, 4, 0, 6, 0],
  ["marquette-mountain", 29, 2, 0, 107, 0],
  ["jackson-creek-summit", 34, 6, 0, 17, 0],
  ["black-river-basin", 22, 5, 0, 22, 0],
  ["porcupine-mountains", 24, 3, 0, 5, 0],
  ["mount-zion", 15, 3, 13, 81, 0],
  ["mont-ripley", 35, 4, 31, 108, 0],
  ["ski-brule", 24, 12, 3, 24, 0],
  ["pine-mountain", 35, 4, 0, 39, 0],
  ["norway-mountain", 24, 5, 0, 24, 0],
  ["antelope-butte", 47, 3, 0, 13, 0],
  ["red-river", 83, 7, 0, 59, 1],
  ["sunlight-mountain", 67, 3, 0, 27, 1],
  ["pajarito-mountain", 63, 6, 0, 43, 1],
  ["sandia-peak", 67, 4, 0, 16, 1],
  ["powderhorn", 57, 5, 0, 15, 1],
  ["sipapu", 64, 6, 0, 7, 1],
  ["silverton-mountain", 54, 1, 0, 38, 1],
  ["ski-cooper", 63, 5, 0, 25, 1],
  ["granby-ranch", 40, 6, 4, 74, 0],
  ["snow-king-mountain", 46, 9, 0, 27, 1],
  ["snowy-range", 36, 5, 0, 38, 0],
  ["pine-creek", 34, 2, 0, 21, 1],
  ["alta", 138, 11, 0, 174, 4],
  ["solitude", 83, 9, 0, 119, 3],
  ["brighton", 89, 8, 39, 105, 2],
  ["sundance", 91, 10, 21, 61, 2],
  ["wasatch-peaks-ranch", 58, 7, 0, 70, 3],
  ["beaver-mountain", 54, 6, 0, 49, 3],
  ["lookout-pass", 56, 5, 0, 17, 1],
  ["pebble-creek", 57, 3, 0, 10, 1],
  ["kelly-canyon", 55, 4, 30, 42, 1],
  ["soldier-mountain", 44, 3, 0, 46, 1],
  ["pomerelle", 46, 3, 0, 38, 1],
  ["grand-targhee", 126, 6, 0, 42, 1],
  ["arapahoe-basin", 160, 9, 0, 0, 1],
  ["loveland-basin", 114, 7, 0, 0, 1],
  ["wolf-creek", 162, 11, 0, 1, 1],
  ["purgatory", 112, 12, 0, 0, 1],
  ["eldora", 66, 10, 0, 0, 1],
  ["monarch-mountain", 79, 9, 0, 0, 1],
  ["montana-snowbowl", 64, 6, 0, 33, 1],
  ["red-lodge-mountain", 64, 7, 0, 12, 1],
  ["great-divide", 127, 6, 0, 70, 1],
  ["showdown", 40, 4, 0, 34, 0],
  ["turner-mountain", 29, 1, 0, 64, 1],
  ["blacktail-mountain", 23, 4, 0, 35, 1],
  ["nakiska", 84, 6, 0, 25, 2],
  ["mt-norquay", 86, 7, 3, 12, 2],
  ["whitefish", 136, 16, 9, 39, 2],
  ["bridger-bowl", 70, 11, 0, 48, 2],
  ["yellowstone-club", 114, 21, 0, 0, 1],
  ["discovery", 68, 8, 0, 56, 2],
  ["hudson-bay-mountain", 44, 4, 0, 42, 1],
  ["powder-king", 40, 3, 0, 10, 1],
  ["troll-resort", 38, 5, 0, 2, 1],
  ["sasquatch", 37, 5, 0, 34, 0],
  ["shames-mountain", 29, 3, 0, 4, 1],
  ["bluewood", 36, 4, 0, 14, 0],
  ["dodge-ridge", 64, 11, 0, 15, 0],
  ["homewood", 87, 4, 0, 48, 1],
  ["mt-shasta-ski-park", 35, 6, 0, 53, 0],
  ["mountain-high", 39, 10, 0, 54, 0],
  ["mt-hood-skibowl", 73, 8, 31, 35, 1],
  ["diamond-peak", 29, 6, 0, 37, 0],
  ["kicking-horse", 77, 5, 0, 31, 1],
  ["revelstoke", 82, 7, 0, 36, 0],
  ["big-white", 119, 15, 7, 56, 1],
  ["silver-star", 195, 10, 8, 42, 0],
  ["fernie", 151, 10, 0, 41, 0],
  ["panorama", 174, 10, 0, 30, 1],
  ["northstar", 139, 18, 0, 215, 0],
  ["mt-hood-meadows", 136, 11, 26, 32, 0],
  ["timberline-lodge", 63, 12, 11, 68, 0],
  ["sugar-bowl", 109, 12, 0, 140, 0],
  ["kirkwood", 74, 13, 0, 25, 0],
  ["sierra-at-tahoe", 48, 13, 0, 199, 0],
  ["abenaki", 7, 2, 0, 158, 3],
  ["adanac-ski-hill", 9, 2, 4, 307, 4],
  ["alpine-ski-club", 35, 5, 0, 24, 3],
  ["antoine-mountain", 17, 2, 0, 60, 3],
  ["appalachian-mountain", 12, 6, 13, 206, 4],
  ["arrowhead-recreation-area", 2, 1, 2, 208, 4],
  ["ascutney-outdoors", 28, 3, 0, 130, 3],
  ["attitash", 87, 8, 1, 102, 3],
  ["baker-mountain", 5, 1, 0, 76, 4],
  ["banff-sunshine", 167, 14, 0, 48, 3],
  ["bear-creek-mountain-resort-ski-slopes", 22, 6, 0, 40, 4],
  ["beartown", 5, 2, 0, 37, 4],
  ["beaver-valley", 30, 6, 0, 26, 3],
  ["beech", 13, 8, 0, 264, 3],
  ["belle-neige", 25, 4, 0, 512, 3],
  ["belleayre", 67, 8, 0, 74, 4],
  ["ben-eoin", 17, 2, 11, 67, 3],
  ["berkshire-east", 41, 6, 15, 70, 6],
  ["big-bear", 17, 6, 0, 53, 4],
  ["big-boulder-ski-resort-area", 18, 7, 0, 38, 4],
  ["big-moose-mountain", 19, 1, 0, 85, 3],
  ["big-rock-mountain", 33, 3, 0, 40, 3],
  ["black-mountain", 66, 5, 0, 255, 1],
  ["black-mountain-of-maine", 34, 3, 0, 44, 3],
  ["blue", 39, 13, 34, 31, 1],
  ["blue-hills", 15, 4, 5, 278, 4],
  ["blue-knob", 31, 5, 13, 354, 3],
  ["blue-mountain", 66, 13, 47, 26, 3],
  ["boler-mountain-london-ski-club", 15, 4, 0, 71, 4],
  ["bolton-valley", 84, 6, 5, 136, 4],
  ["boogie-mountain", 11, 1, 0, 19, 4],
  ["boston-mills", 7, 7, 1, 55, 4],
  ["bousquet-mountain", 18, 3, 12, 66, 2],
  ["boyce-park", 6, 2, 0, 104, 4],
  ["brandywine", 9, 7, 0, 21, 3],
  ["brantling-ski-slopes", 9, 6, 2, 3, 4],
  ["brattleboro-ski-hill", 2, 1, 0, 131, 4],
  ["bretton-woods", 115, 9, 2, 101, 5],
  ["brimacombe", 29, 7, 12, 37, 4],
  ["bristol-mountain", 40, 6, 37, 29, 3],
  ["bromley", 70, 8, 0, 65, 2],
  ["bromont", 99, 11, 67, 329, 1],
  ["bryce", 12, 6, 0, 46, 4],
  ["buffalo-ski-club", 37, 6, 0, 25, 5],
  ["burke", 74, 5, 0, 151, 5],
  ["calabogie-peaks", 27, 3, 0, 173, 3],
  ["caledon-ski-club", 26, 8, 0, 43, 4],
  ["camden-snow-bowl", 31, 4, 0, 42, 4],
  ["camelback", 37, 11, 24, 29, 1],
  ["camp-fortune", 30, 7, 21, 129, 3],
  ["campgaw-mountain", 13, 5, 6, 202, 3],
  ["campton-mountain", 4, 2, 0, 304, 4],
  ["canaan-valley", 39, 6, 0, 114, 4],
  ["cannon", 114, 10, 0, 66, 5],
  ["cape-smokey", 28, 2, 0, 101, 3],
  ["cataloochee", 18, 5, 0, 57, 3],
  ["catamount", 45, 7, 0, 53, 11],
  ["cazenovia-ski-club", 13, 3, 0, 19, 3],
  ["centre-de-plein-air-de-la-haute-gaspesie", 14, 1, 0, 63, 2],
  ["centre-de-plein-air-de-levis", 9, 2, 0, 314, 2],
  ["centre-de-ski-le-relais", 33, 7, 18, 113, 3],
  ["centre-de-ski-mont-bechervaise", 23, 2, 0, 104, 3],
  ["centre-de-ski-mont-belu", 15, 2, 1, 55, 3],
  ["centre-de-ski-saint-georges", 12, 3, 0, 89, 3],
  ["centre-vorlage", 22, 4, 0, 154, 3],
  ["chicopee", 14, 6, 14, 88, 4],
  ["club-ski-beauce", 9, 1, 6, 123, 2],
  ["cochrans", 8, 3, 0, 109, 3],
  ["crabbe-mountain", 53, 3, 10, 47, 3],
  ["craigleith-ski-club", 37, 6, 0, 26, 3],
  ["cranmore", 60, 7, 7, 132, 4],
  ["crotched-mountain", 28, 5, 25, 253, 3],
  ["crystal-mountain", 132, 11, 0, 8, 2],
  ["dartmouth-skiway", 53, 4, 0, 114, 2],
  ["devils-glen-country-club", 25, 4, 0, 18, 3],
  ["do-mi-ski", 6, 1, 0, 49, 2],
  ["dry-hill", 10, 3, 0, 13, 3],
  ["earl-bales-park-ski-and-snowboard-centre", 4, 2, 0, 50, 3],
  ["elk-mountain", 30, 7, 10, 125, 1],
  ["gallix", 22, 3, 0, 21, 3],
  ["georgian-peaks-club", 21, 5, 0, 23, 3],
  ["glen-eden", 19, 6, 17, 65, 4],
  ["gore", 114, 14, 1, 54, 12],
  ["granite-gorge", 16, 4, 0, 217, 3],
  ["greek-peak", 60, 9, 30, 40, 4],
  ["gunstock", 74, 6, 35, 222, 3],
  ["hatley-pointe", 21, 4, 0, 107, 3],
  ["heavenly", 168, 23, 0, 133, 2],
  ["hermon-mountain", 19, 2, 0, 16, 4],
  ["hidden-valley", 36, 7, 0, 156, 4],
  ["hidden-valley-highlands", 13, 4, 0, 72, 4],
  ["hockley-valley", 17, 4, 0, 20, 3],
  ["holiday-mountain", 21, 5, 5, 118, 3],
  ["holiday-valley", 72, 13, 31, 32, 3],
  ["holimont", 42, 6, 0, 23, 3],
  ["horseshoe-valley", 29, 6, 16, 71, 4],
  ["hunt-hollow-ski-club", 26, 3, 7, 81, 3],
  ["hunter-mountain", 68, 10, 0, 114, 4],
  ["jack-frost", 21, 7, 0, 36, 4],
  ["jay-peak", 100, 9, 0, 50, 6],
  ["jiminy-peak", 44, 8, 19, 86, 6],
  ["kamiskotia", 26, 2, 0, 16, 4],
  ["kanc-recreation-area", 9, 1, 0, 53, 3],
  ["king-pine", 17, 5, 0, 262, 3],
  ["kissing-bridge", 35, 8, 0, 32, 4],
  ["kiwissa-ski-hill", 12, 2, 0, 18, 3],
  ["labrador-mountain", 23, 5, 0, 95, 3],
  ["lake-louise", 172, 13, 0, 29, 2],
  ["laurel-mountain", 22, 2, 12, 116, 3],
  ["laurentian-ski-hill", 11, 3, 0, 57, 4],
  ["le-massif", 86, 9, 0, 134, 1],
  ["le-valinouet", 38, 5, 0, 18, 3],
  ["liberty", 25, 8, 0, 54, 3],
  ["lively-ski-hill", 4, 1, 0, 147, 3],
  ["loch-lomond", 22, 3, 7, 10, 4],
  ["lonesome-pine-trails", 18, 2, 7, 183, 4],
  ["loon", 91, 11, 0, 71, 7],
  ["lost-valley", 26, 3, 7, 32, 3],
  ["lyndon-outing-club", 17, 2, 0, 144, 3],
  ["mad-river-glen", 76, 5, 0, 75, 3],
  ["magic-mountain", 68, 5, 0, 102, 2],
  ["mammoth-mountain", 195, 28, 0, 3, 2],
  ["mansfield-ski-club", 20, 6, 0, 37, 3],
  ["maple-ski-ridge", 12, 4, 8, 49, 4],
  ["marble-mountain", 44, 3, 11, 44, 3],
  ["mark-arendz-provincial-ski-park-at-brookvale", 17, 2, 0, 63, 5],
  ["martock", 12, 3, 5, 129, 3],
  ["massanutten", 22, 9, 2, 200, 4],
  ["mccauley-mountain", 21, 5, 0, 42, 3],
  ["mcintyre", 27, 4, 22, 171, 3],
  ["middlebury-snow-bowl", 27, 4, 4, 135, 2],
  ["mohawk-mountain", 25, 7, 0, 115, 10],
  ["mont-adstock", 27, 1, 0, 65, 3],
  ["mont-apic", 9, 3, 0, 88, 3],
  ["mont-biencourt", 10, 2, 0, 108, 2],
  ["mont-blanc", 57, 7, 12, 275, 3],
  ["mont-cascades-ski", 27, 6, 3, 90, 3],
  ["mont-castor", 31, 3, 0, 150, 3],
  ["mont-chalco", 13, 2, 0, 100, 2],
  ["mont-chilly", 11, 1, 0, 64, 2],
  ["mont-farlagne", 25, 3, 0, 308, 3],
  ["mont-fortin", 11, 4, 11, 77, 2],
  ["mont-grand-fonds", 16, 3, 0, 41, 3],
  ["mont-habitant", 22, 3, 14, 378, 3],
  ["mont-kanasuta", 15, 2, 4, 204, 3],
  ["mont-lac-vert", 11, 2, 0, 36, 3],
  ["mont-orford", 66, 8, 0, 374, 2],
  ["mont-orignal", 17, 3, 9, 108, 3],
  ["mont-rigaud", 16, 3, 0, 590, 3],
  ["mont-sainte-anne", 78, 9, 19, 117, 1],
  ["mont-sauvage", 11, 1, 0, 560, 2],
  ["mont-ste-marie", 30, 3, 0, 194, 5],
  ["mont-sutton", 88, 6, 0, 149, 1],
  ["mont-ti-basse", 14, 4, 9, 44, 3],
  ["mont-tremblant", 157, 15, 2, 151, 1],
  ["mont-video", 20, 3, 5, 20, 3],
  ["mont-villa-saguenay", 5, 2, 0, 35, 2],
  ["montage-mountain", 29, 6, 24, 135, 3],
  ["mount-abram", 47, 4, 0, 66, 1],
  ["mount-baldy", 10, 3, 0, 34, 4],
  ["mount-dufour", 7, 2, 0, 71, 2],
  ["mount-evergreen", 17, 3, 0, 20, 3],
  ["mount-greylock-ski-club", 6, 2, 0, 52, 5],
  ["mount-jefferson", 10, 1, 0, 51, 4],
  ["mount-pakenham-ski-hill", 15, 6, 10, 66, 3],
  ["mount-peter", 17, 5, 0, 80, 5],
  ["mount-pisgah", 6, 1, 0, 27, 4],
  ["mount-pleasant-of-edinboro", 17, 4, 6, 8, 4],
  ["mount-snow", 107, 19, 0, 128, 2],
  ["mount-southington", 14, 6, 14, 79, 3],
  ["mount-st-louis-moonstone", 41, 10, 1, 31, 4],
  ["mount-sunapee", 87, 8, 0, 157, 3],
  ["mountain-creek", 44, 11, 1, 111, 5],
  ["mt-bachelor", 113, 15, 0, 3, 2],
  ["mystic-mountain", 5, 1, 0, 114, 4],
  ["nashoba-valley", 17, 12, 17, 120, 4],
  ["newcomb-ski-slope", 2, 1, 0, 71, 4],
  ["northeast-slopes", 16, 3, 0, 96, 3],
  ["northern-lights-ski-club", 5, 1, 0, 67, 3],
  ["oak-mountain", 21, 3, 0, 70, 3],
  ["ober-mountain", 10, 6, 7, 51, 3],
  ["okemo", 132, 21, 0, 67, 3],
  ["osler-bluff-ski-club", 33, 4, 0, 21, 3],
  ["otis-ridge", 12, 4, 7, 31, 4],
  ["owls-head", 36, 6, 0, 175, 2],
  ["palisades-tahoe", 282, 43, 0, 203, 2],
  ["parc-du-mont-comi", 20, 4, 0, 191, 3],
  ["parc-du-mont-saint-mathieu", 8, 2, 0, 281, 3],
  ["pats-peak", 38, 11, 29, 223, 3],
  ["peekn-peak", 25, 10, 15, 84, 4],
  ["petit-chamonix", 14, 2, 0, 20, 2],
  ["pico", 77, 5, 0, 132, 6],
  ["pin-rouge", 31, 2, 0, 55, 3],
  ["pinnacle-ski-club", 7, 2, 0, 26, 4],
  ["plattekill", 34, 2, 0, 23, 3],
  ["pleasant-mountain", 45, 5, 20, 81, 1],
  ["poley-mountain", 41, 5, 1, 75, 3],
  ["powder-ridge", 16, 8, 0, 271, 3],
  ["powderhouse-hill", 3, 1, 0, 223, 4],
  ["proctor", 5, 2, 0, 152, 4],
  ["quarry-road-trails", 2, 1, 0, 56, 4],
  ["ragged-mountain", 48, 5, 0, 219, 3],
  ["red-hill-outing-club", 4, 1, 0, 104, 4],
  ["roundtop", 30, 9, 0, 163, 3],
  ["royal-mountain", 22, 4, 0, 61, 4],
  ["saddleback", 76, 5, 0, 92, 2],
  ["saskadena-six", 40, 2, 0, 101, 3],
  ["saw-creek-estates", 6, 1, 0, 48, 3],
  ["searchmont-resort", 22, 4, 0, 61, 3],
  ["seven-springs", 64, 16, 0, 168, 3],
  ["shawnee-mountain", 28, 9, 0, 94, 3],
  ["sir-sams", 17, 3, 0, 4, 3],
  ["skaneateles-ski-club", 7, 3, 0, 13, 4],
  ["ski-bradford", 14, 9, 0, 155, 4],
  ["ski-butternut", 20, 10, 0, 43, 10],
  ["ski-chantecler", 26, 3, 0, 550, 3],
  ["ski-garceau", 38, 3, 0, 241, 4],
  ["ski-la-reserve", 31, 3, 0, 259, 3],
  ["ski-la-tuque", 21, 3, 9, 108, 3],
  ["ski-lakeridge", 21, 6, 0, 61, 4],
  ["ski-mont-avalanche", 8, 1, 0, 147, 2],
  ["ski-mont-gabriel", 29, 5, 0, 597, 3],
  ["ski-montcalm", 22, 6, 0, 278, 3],
  ["ski-morin-heights", 45, 5, 20, 219, 3],
  ["ski-quechee", 21, 3, 0, 109, 3],
  ["ski-saint-bruno", 22, 7, 0, 570, 3],
  ["ski-sawmill-family", 12, 5, 0, 64, 4],
  ["ski-sundown", 16, 5, 0, 219, 2],
  ["ski-ward", 9, 4, 1, 115, 4],
  ["ski-wentworth", 34, 3, 5, 86, 3],
  ["smokey-mountain-ski-club", 27, 4, 0, 417, 2],
  ["smugglers-notch", 110, 9, 0, 132, 4],
  ["snow-ridge", 26, 5, 0, 22, 4],
  ["snow-trails", 13, 7, 12, 15, 4],
  ["snow-valley", 47, 8, 13, 47, 4],
  ["snowshoe-mountain", 67, 13, 14, 130, 4],
  ["sommet-edelweiss", 25, 6, 19, 83, 3],
  ["sommet-olympia", 45, 6, 25, 615, 3],
  ["sommet-saint-sauveur", 60, 9, 41, 485, 4],
  ["song", 25, 4, 10, 27, 3],
  ["spring-mountain", 8, 4, 0, 98, 4],
  ["spruce-mountain-ski-slope", 10, 3, 0, 28, 4],
  ["station-de-ski-du-mont-bellevue", 12, 2, 1, 531, 3],
  ["station-de-ski-mont-edouard", 35, 2, 0, 72, 3],
  ["station-de-ski-mont-miller", 38, 1, 0, 184, 3],
  ["station-du-mont-gleason", 24, 5, 4, 60, 3],
  ["station-petit-chic-chocs", 11, 1, 0, 88, 3],
  ["station-touristique-baie-des-sables", 9, 1, 0, 135, 2],
  ["station-touristique-du-massif-du-sud", 34, 2, 0, 125, 3],
  ["station-touristique-stoneham", 63, 6, 34, 68, 4],
  ["station-touristique-val-saint-come", 46, 3, 0, 101, 5],
  ["storrs-hill", 6, 1, 3, 150, 4],
  ["stowe", 147, 12, 0, 245, 5],
  ["stratton", 133, 16, 0, 162, 2],
  ["sugar", 27, 8, 0, 291, 4],
  ["sugarbush", 142, 16, 0, 92, 3],
  ["sugarloaf", 147, 14, 0, 139, 2],
  ["sugarloaf-provincial-park", 15, 3, 3, 104, 2],
  ["sun-peaks", 252, 12, 1, 89, 2],
  ["sunday-river", 149, 20, 9, 165, 5],
  ["swain-ski-snowboard", 32, 5, 0, 12, 4],
  ["tenney", 64, 4, 0, 263, 1],
  ["the-heights-ski-country-club", 26, 5, 0, 75, 3],
  ["the-hermitage-club-at-haystack-mountain", 60, 5, 0, 129, 4],
  ["the-hideout", 5, 2, 0, 51, 4],
  ["the-homestead", 9, 2, 0, 95, 3],
  ["thunder-ridge", 19, 6, 3, 123, 4],
  ["timberline-mountain", 26, 4, 10, 102, 4],
  ["titcomb-mountain", 17, 3, 0, 12, 4],
  ["titus-mountain", 37, 8, 15, 50, 2],
  ["tobo-ski", 7, 2, 0, 55, 2],
  ["tri-town-ski-and-snowboard-village", 16, 2, 0, 65, 2],
  ["tussey-mountain", 16, 3, 9, 211, 4],
  ["uplands-ski-centre", 4, 2, 0, 95, 3],
  ["val-bialas", 8, 2, 0, 44, 4],
  ["val-direne", 25, 2, 0, 83, 3],
  ["val-neigette", 21, 3, 0, 139, 3],
  ["vallee-bleue", 28, 3, 0, 544, 3],
  ["vallee-du-parc", 3, 3, 0, 146, 2],
  ["veterans-memorial", 19, 3, 6, 152, 4],
  ["victor-constant", 8, 2, 0, 181, 4],
  ["villa-roma", 6, 1, 0, 37, 4],
  ["wachusett-mountain", 38, 8, 21, 133, 33],
  ["waterville-valley", 81, 10, 0, 74, 4],
  ["west-mountain", 25, 6, 0, 105, 2],
  ["whaleback-mountain", 40, 5, 23, 150, 1],
  ["whistler-blackcomb", 710, 35, 0, 338, 4],
  ["white-hills", 22, 2, 0, 16, 2],
  ["whiteface", 100, 11, 0, 35, 2],
  ["whitetail", 22, 8, 0, 126, 3],
  ["wildcat", 50, 4, 0, 134, 30],
  ["willard-mountain", 15, 5, 0, 30, 3],
  ["windham-mountain", 54, 10, 0, 55, 2],
  ["wintergreen", 23, 9, 9, 93, 5],
  ["winterplace", 27, 10, 25, 35, 4],
  ["wisp", 34, 12, 0, 281, 3],
  ["woods-valley", 19, 2, 0, 11, 4],
  ["yawgoo-valley", 14, 4, 0, 76, 3],
  ["vail", 321, 32, 0, 80, 0],
  ["beaver-creek", 249, 25, 0, 89, 0],
  ["keystone", 206, 19, 27, 66, 0],
  ["breckenridge", 264, 35, 0, 115, 4],
  ["snowbird", 214, 14, 1, 150, 6],
  ["jackson-hole", 184, 17, 0, 92, 5],
  ["big-sky", 484, 40, 0, 179, 0],
  ["deer-valley", 320, 33, 0, 219, 0],
  ["park-city", 424, 41, 0, 314, 0],
  ["powder-mountain", 162, 7, 0, 103, 0],
  ["sun-valley", 155, 12, 0, 15, 0],
  ["snowbasin", 165, 13, 0, 48, 0],
  ["steamboat", 192, 23, 7, 28, 0],
  ["telluride", 188, 19, 0, 64, 0],
  ["winter-park", 186, 24, 0, 72, 0],
  ["bear-valley", 96, 9, 0, 37, 0],
  ["china-peak", 91, 10, 0, 71, 0],
  ["june-mountain", 36, 7, 0, 43, 0],
  ["mount-rose", 78, 8, 0, 142, 0],
  ["mt-baker", 60, 10, 0, 27, 0],
  ["mt-spokane", 61, 7, 17, 58, 0],
  ["bear-mountain", 28, 11, 0, 55, 0],
  ["mount-ashland", 50, 6, 5, 29, 0],
  ["mt-baldy", 29, 4, 0, 23, 0],
  ["snow-summit", 36, 15, 9, 67, 0],
  ["snow-valley-mountain-resort", 42, 10, 1, 42, 0],
  ["willamette-pass", 32, 6, 6, 22, 0],
  ["red-mountain", 94, 8, 0, 99, 3],
  ["mount-washington-bc", 222, 9, 49, 84, 3],
  ["whitewater", 95, 5, 0, 24, 3],
  ["kimberley", 72, 5, 0, 17, 2],
  ["cypress-mountain", 91, 7, 24, 86, 2],
  ["apex-mountain", 78, 4, 1, 58, 1],
  ["stevens-pass", 103, 14, 18, 53, 0],
  ["summit-at-snoqualmie", 104, 19, 0, 135, 0],
  ["alyeska", 97, 7, 1, 13, 0],
  ["49-degrees-north", 85, 6, 0, 62, 0],
  ["white-pass", 63, 8, 5, 8, 0],
  ["mission-ridge", 69, 7, 5, 16, 0],
  ["baldy-mountain-bc", 38, 3, 0, 12, 0],
  ["murray-ridge", 26, 2, 0, 1, 2],
  ["ski-land", 45, 1, 0, 13, 0],
  ["mount-timothy", 38, 4, 0, 9, 1],
  ["purden-ski-village", 23, 2, 0, 2, 0],
  ["alpental", 36, 6, 1, 2, 2],
  ["schweitzer", 118, 10, 6, 133, 2],
  ["bogus-basin", 149, 10, 46, 101, 1],
  ["tamarack", 91, 7, 0, 122, 1],
  ["silver-mountain", 98, 7, 0, 56, 2],
  ["brundage", 97, 6, 0, 107, 0],
  ["lost-trail", 69, 8, 0, 54, 2],
  ["arctic-valley", 21, 3, 0, 12, 2],
  ["donner-ski-ranch", 67, 7, 0, 154, 0],
  ["eaglecrest", 37, 3, 0, 2, 0],
  ["grouse-mountain", 57, 8, 16, 130, 1],
  ["hoodoo", 47, 6, 14, 117, 0],
  ["manning-park", 62, 5, 0, 15, 0],
  ["mt-seymour", 72, 4, 22, 27, 0],
];
// Lifts whose model says something about the place.
const lifts = {
  dagmar: [
    ["Big Daddy", { archetype: "quad", seats: 4 }],
    ["Favourite", { archetype: "quad", seats: 4 }],
    ["Little Momma", { archetype: "triple", seats: 3 }],
    ["Rendez-Vous", { archetype: "triple", seats: 3 }],
  ],
  "pocono-ranch-lands": [["Double Chair", { archetype: "double", seats: 2 }]],
  "maverick-mountain": [
    [
      "Maverick Double",
      {
        outOfService: "No chairlift this winter after the 2026 Sand Creek Fire",
      },
    ],
  ],
  "teton-pass": [
    [
      "No-Name Lift",
      { outOfService: "Not operating, by the resort’s trail map" },
    ],
  ],
  "dollar-mountain": [
    ["Dollar", { archetype: "quad", seats: 4, detachable: true }],
    ["Quarter Dollar", { archetype: "quad", seats: 4, detachable: true }],
    ["Elkhorn", { archetype: "triple", seats: 3 }],
  ],
  "loup-loup": [["Quad Chair", { archetype: "quad", seats: 4 }]],
  "anthony-lakes": [["Rock Garden", { archetype: "triple", seats: 3 }]],
  boreal: [
    ["Accelerator", { archetype: "quad", detachable: true }],
    ["Lost Dutchman", { archetype: "triple", seats: 3 }],
  ],
  "soda-springs": [
    ["Crystal Bowl", { archetype: "triple", seats: 3 }],
    ["Lion's Head", { archetype: "double", seats: 2 }],
  ],
  "tahoe-donner": [["Snowbird Chairlift", { archetype: "triple", seats: 3 }]],
  "badger-pass": [["Eagle", { archetype: "triple", seats: 3 }]],
  granlibakken: [
    ["Granlibakken Poma", { archetype: "surface", surface: "platter" }],
  ],
  "sky-tavern": [
    ["America", { archetype: "triple", seats: 3 }],
    ["Sky Ridge", { archetype: "triple", seats: 3 }],
  ],
  "utah-olympic-park": [
    ["Game Changer", { archetype: "quad", detachable: true }],
  ],
  "mount-eyak": [["Single Chair", { archetype: "single", seats: 1 }]],
  "birch-hill": [
    ["Chairlift", { archetype: "double", seats: 2 }],
    ["Magic Carpet", { archetype: "carpet" }],
  ],
  hilltop: [
    ["The Triple", { archetype: "triple", seats: 3 }],
    ["The Platter", { surface: "platter", archetype: "surface" }],
  ],
  skeetawk: [["Lift 1", { archetype: "triple", seats: 3 }]],
  hillberg: [
    ["Hillberg Chairlift", { archetype: "double", seats: 2 }],
    ["T-Bar", { surface: "t-bar", archetype: "surface" }],
  ],
  "harper-mountain": [["Huser", { archetype: "triple", seats: 3 }]],
  "fairmont-hot-springs": [
    ["Sundance Triple Chair", { archetype: "triple", seats: 3 }],
  ],
  "mount-sima": [["Quad Chair", { archetype: "quad", seats: 4 }]],
  "grand-geneva": [
    ["Grand Notch", { archetype: "double", seats: 2 }],
    ["Grand Valley", { archetype: "double", seats: 2 }],
    ["Grand Slope", { archetype: "double", seats: 2 }],
  ],
  "bruce-mound": [["Chairlift", { archetype: "triple", seats: 3 }]],
  "camp-10": [["Double Chair", { archetype: "double", seats: 2 }]],
  ausblick: [["Triple Chair", { archetype: "triple", seats: 3 }]],
  "blackhawk-ski-club": [
    ["East Side Rope Tow", { surface: "rope", archetype: "surface" }],
  ],
  "caberfae-peaks": [
    ["East Peak Triple", { archetype: "triple", seats: 3 }],
    ["Green Mountain Flying Carpet", { archetype: "carpet" }],
  ],
  "jackson-creek-summit": [
    ["Voyageur Express", { archetype: "six", seats: 6, detachable: true }],
  ],
  "black-river-basin": [
    ["Ascender", { id: "181603081", archetype: "double", seats: 2 }],
    ["Brigantine", { id: "181603079", seats: 2 }],
    ["Capstan", { id: "181603080", seats: 2 }],
    ["Draw Stroke", { id: "181603078", archetype: "double", seats: 2 }],
  ],
  "marquette-mountain": [["River Lift", { archetype: "double", seats: 2 }]],
  treetops: [["Magic Carpet", { archetype: "carpet" }]],
  "ski-brule": [["Homestead Chair", { archetype: "double", seats: 2 }]],
  "cuchara-mountain-park": [["Chair 4", { archetype: "double", seats: 2 }]],
  "howelsen-hill": [["Schnackenberg Poma Lift", { surface: "platter" }]],
  "lee-canyon": [["Sherwood", { archetype: "triple", seats: 3 }]],
  "sleeping-giant": [
    ["Bighorn", { outOfService: "Closed for winter 2026–27" }],
    ["Cub Tow", { outOfService: "Closed for winter 2026–27" }],
    ["Sheepeater", { outOfService: "Closed for winter 2026–27" }],
  ],
  "white-pine": [["Great Spirit Lift", { archetype: "triple", seats: 3 }]],
  "angel-fire": [["Lift #2", { retired: true }]],
  "ski-apache": [
    ["Lincoln Triple Chair #2", { archetype: "triple", seats: 3 }],
  ],
  "arizona-snowbowl": [["Arizona Gondola", { archetype: "chondola" }]],
  "aspen-snowmass": [
    ["Two Creeks", { archetype: "quad", detachable: true }],
    ["Elk Camp", { archetype: "six", detachable: true }],
  ],
  "aspen-mountain": [
    ["Silver Queen", { archetype: "gondola", seats: 6 }],
    ["Nell Bell", { archetype: "quad", detachable: true }],
  ],
  "aspen-highlands": [["Loge Peak", { archetype: "quad", detachable: true }]],
  buttermilk: [["Panda Peak", { archetype: "double", seats: 2 }]],
  "copper-mountain": [
    ["American Eagle", { archetype: "chondola", detachable: true }],
    ["Excelerator", { archetype: "quad", detachable: true }],
  ],
  "crested-butte": [["The High Lift", { surface: "t-bar" }]],
  "nubs-nob": [
    ["Gray Lift", { seats: 3 }],
    ["Brown Lift", { seats: 3 }],
    ["Black Lift", { seats: 4 }],
    ["Orange Lift", { seats: 3 }],
    ["Red Lift", { seats: 4 }],
    ["Purple Lift", { seats: 2 }],
    ["Yellow Lift", { seats: 3 }],
  ],
  powderhorn: [
    ["Wild West Express", { archetype: "quad", seats: 4, detachable: true }],
  ],
  "red-river": [["Rug Rat", { archetype: "carpet" }]],
  showdown: [["Payload", { archetype: "triple", seats: 3 }]],
  nakiska: [["Gold Chair", { archetype: "quad", detachable: true }]],
  whitefish: [
    [
      "Chair 11 Flower Point",
      { outOfService: "Closed until the resort installs a new motor" },
    ],
    ["Heritage T-Bar", { surface: "t-bar" }],
  ],
  "yellowstone-club": [
    ["Lake", { archetype: "bubble-6", seats: 6 }],
    ["Alpine Greens", { archetype: "tram", seats: 8 }],
  ],
  discovery: [["Granite", { archetype: "triple", seats: 3 }]],
  "grouse-mountain": [
    ["Red Skyride", { archetype: "tram", seats: 100 }],
    ["Short Cut Handle Tow", { surface: "rope" }],
  ],
  schweitzer: [
    ["Stella", { archetype: "six", detachable: true }],
    ["Great Escape Quad", { archetype: "quad", detachable: true }],
    ["Creekside Express", { archetype: "quad", detachable: true }],
  ],
  "bogus-basin": [["Bitterroot #5", { archetype: "quad", seats: 4 }]],
  tamarack: [
    ["Tamarack Express", { archetype: "quad", detachable: true }],
    ["Buttercup Chair", { archetype: "quad", seats: 4 }],
  ],
  "silver-mountain": [["Silver Mountain Gondola", { archetype: "gondola" }]],
  brundage: [["Centennial Express", { archetype: "quad", detachable: true }]],
  "lost-trail": [["Huckleberry Lift", { archetype: "double", seats: 2 }]],
  alpental: [
    ["Armstrong Express", { archetype: "quad", detachable: true }],
    ["Internationale", { archetype: "triple", seats: 3 }],
  ],
  "stevens-pass": [
    ["Kehr's Chair", { archetype: "quad", seats: 4 }],
    ["Jupiter Express", { archetype: "quad", detachable: true }],
  ],
  "summit-at-snoqualmie": [
    ["Silver Fir Express", { archetype: "quad", detachable: true }],
    ["Hidden Valley", { archetype: "triple", seats: 3 }],
  ],
  alyeska: [
    ["Aerial Tram", { archetype: "tram", seats: 60 }],
    ["Glacier Bowl Express", { archetype: "quad", detachable: true }],
  ],
  "49-degrees-north": [
    ["Northern Spirit Express #1", { archetype: "quad", detachable: true }],
    ["Gold Fever #7", { archetype: "carpet" }],
  ],
  "white-pass": [
    ["Couloir Express", { archetype: "quad", seats: 4, detachable: true }],
    ["Long Carpet", { archetype: "carpet" }],
  ],
  "mission-ridge": [
    ["Chair 2 - Wenatchee Express", { archetype: "bubble-4", seats: 4 }],
  ],
  "alpine-valley-wi": [
    ["Super Glide", { archetype: "quad", detachable: true }],
    ["Snowdrift", { archetype: "triple", seats: 3 }],
  ],
  "christie-mountain": [["T-Bar", { surface: "t-bar" }]],
  "little-switzerland": [
    ["Red Quad", { archetype: "quad", seats: 4 }],
    ["Chair 3", { archetype: "double" }],
  ],
  "tyrol-basin": [["Beginner Rope Tow", { surface: "rope" }]],
  "wilmot-mountain": [
    ["Lift 4", { archetype: "double" }],
    ["Lift 10", { surface: "rope" }],
  ],
  steamboat: [["Christie Peak Express", { midUnload: 7, seats: 6 }]],
  telluride: [
    ["Chondola", { archetype: "chondola", seats: 4 }],
    ["Plunge Express", { archetype: "quad", detachable: true }],
  ],
  "winter-park": [
    ["Pony Express", { archetype: "double", detachable: false }],
    ["Village Cabriolet", { openAir: true, transfer: true }],
  ],
  "big-sky": [
    ["Lone Peak Tram", { archetype: "tram", seats: 75 }],
    ["Explorer Gondola", { archetype: "gondola", seats: 10 }],
  ],
  "park-city": [
    ["Sunrise Gondola", { archetype: "gondola", seats: 10 }],
    ["Flatiron", { archetype: "double", transfer: true }],
    ["Quicksilver Gondola", { transfer: true }],
  ],
  "sun-valley": [["Lookout Express", { archetype: "six", seats: 6 }]],
  "powder-mountain": [
    ["Sundown Express", { archetype: "quad", detachable: true }],
  ],
  snowbasin: [["Allen Peak Tram", { archetype: "tram", seats: 15 }]],
  "bolton-valley": [["Wilderness", { midUnload: 17 }]],
  bromley: [["Lord's Prayer T-Bar", { surface: "t-bar" }]],
  cannon: [
    ["Cannon Mountain Aerial Tramway II", { archetype: "tram", retired: true }],
    ["Valar", { surface: "t-bar" }],
    ["Huckerbrook Handle Tow", { surface: "rope" }],
  ],
  "jay-peak": [["Aerial Tram", { archetype: "tram", seats: 60 }]],
  "le-massif": [["Massif Express", { archetype: "gondola", seats: 8 }]],
  loon: [
    ["Kancamagus 8", { archetype: "bubble-8" }],
    ["Tote Road Quad", { transfer: true }],
  ],
  "mad-river-glen": [
    [
      "Single Chair",
      { archetype: "single", midUnload: 15, skipTowers: [1, 24] },
    ],
  ],
  "mont-sainte-anne": [
    ["L'Express du Sud", { archetype: "bubble-4" }],
    ["L'Échappée", { surface: "t-bar" }],
  ],
  "mont-tremblant": [["Duncan Express", { archetype: "quad" }]],
  "mount-snow": [["Bluebird Express #17", { archetype: "bubble-6" }]],
  okemo: [["Sunburst Six", { archetype: "bubble-6", color: "#ff8118" }]],
  stowe: [
    ["Over Easy Transfer Gondola", { archetype: "gondola", transfer: true }],
  ],
  stratton: [["Summit Gondola", { archetype: "gondola", seats: 10 }]],
  sugarbush: [
    ["Slide Brook Express Quad", { archetype: "quad", transfer: true }],
    ["Castlerock Double", { archetype: "double", skipTowers: [6, 11] }],
  ],
  "sunday-river": [
    ["Chondola", { archetype: "chondola", seats: 6 }],
    ["Jordan 8", { archetype: "bubble-8", color: "#ec2037" }],
  ],
  "waterville-valley": [
    ["Tecumseh Express", { archetype: "bubble-6", color: "#617380" }],
  ],
  whiteface: [["Cloudsplitter Gondola", { archetype: "gondola" }]],
  "black-mountain": [
    ["J-Bar", { archetype: "surface", surface: "j-bar" }],
    ["Platter Pull", { surface: "platter" }],
  ],
  "black-mountain-of-maine": [["T-Bar", { surface: "t-bar" }]],
  bromont: [["4 (L'Express du Village)", { archetype: "chondola", seats: 6 }]],
  camelback: [["Black Bear 6", { archetype: "bubble-6", color: "#617380" }]],
  "centre-de-ski-le-relais": [
    ["L’Hexago", { archetype: "six", detachable: true }],
    ["B-Téléski simple", { surface: "t-bar", seats: 1 }],
  ],
  "crotched-mountain": [
    ["Crotched Rocket", { archetype: "quad", detachable: true }],
  ],
  "elk-mountain": [["Lift G Cable Tow", { surface: "rope" }]],
  "holiday-valley": [
    ["Mardi Gras Six Xpress", { archetype: "six", detachable: true }],
  ],
  massanutten: [["Flying carpet", { surface: "j-bar" }]],
  "mont-grand-fonds": [["T-bar supérieur · OSM", { surface: "t-bar" }]],
  "mont-orford": [["3-Gondole Hybride", { archetype: "chondola", seats: 6 }]],
  "mount-abram": [["Maine T", { surface: "t-bar" }]],
  "mountain-creek": [
    ["The Cabriolet", { archetype: "gondola", openAir: true }],
    ["North carpet", { archetype: "carpet" }],
  ],
  "oak-mountain": [
    ["Bunny T-Bar", { surface: "t-bar" }],
    ["Village T-Bar", { surface: "t-bar" }],
  ],
  "owls-head": [
    ["Sommet", { detachable: true, aliases: ["Main Quad"] }],
    ["Bleu", { aliases: ["Blue Chair"] }],
  ],
  "parc-du-mont-comi": [["Poma", { surface: "platter" }]],
  "pats-peak": [
    ["Gusty J-Bar", { surface: "j-bar" }],
    ["Willy-Wa", { surface: "rope" }],
    ["Hurricane Quad", { archetype: "quad", detachable: false }],
  ],
  "ski-quechee": [["Pony Lift", { surface: "rope" }]],
  "snowshoe-mountain": [["Soaring Eagle Express", { detachable: true }]],
  "sommet-saint-sauveur": [
    ["Sommet Express", { archetype: "six", detachable: true }],
  ],
  "station-touristique-stoneham": [
    ["La Tempête Express", { archetype: "bubble-4", color: "#617380" }],
  ],
  sugar: [
    ["Easy Street Express", { archetype: "quad", detachable: true }],
    ["Handle Tow", { surface: "rope", retired: true }],
  ],
  tenney: [["Terrain park rope tow", { surface: "rope" }]],
  "the-hermitage-club-at-haystack-mountain": [
    ["Barnstormer", { archetype: "bubble-6", color: "#617380" }],
  ],
  "timberline-mountain": [["6-Person Chair", { detachable: true }]],
  "whaleback-mountain": [["West Side T-Bar", { surface: "t-bar" }]],
  "ober-mountain": [
    [
      "Ober Mountain Aerial Tramway",
      { archetype: "tram", seats: 120, transfer: true },
    ],
    ["Handle Tow", { surface: "j-bar" }],
  ],
  roundtop: [["J-Bar", { surface: "j-bar" }]],
  liberty: [["Terrain Park J-Bar", { surface: "j-bar" }]],
  "osler-bluff-ski-club": [
    ["Beehive J-Bar", { archetype: "surface", surface: "j-bar" }],
  ],
  "cape-smokey": [
    ["Atlantic Gondola", { archetype: "gondola", seats: 6 }],
    ["J-Bar", { surface: "j-bar" }],
  ],
  "blue-mountain": [
    ["Silver Bullet Express", { archetype: "six", detachable: true }],
  ],
  "alpine-ski-club": [
    ["Summit Express", { archetype: "six", detachable: true }],
  ],
  "craigleith-ski-club": [
    ["Comet", { archetype: "quad", detachable: true }],
    ["Funnel Express", { archetype: "quad" }],
  ],
  "mont-orignal": [
    ["Sextuple débrayable", { archetype: "six", detachable: true }],
    ["Poma", { surface: "platter" }],
  ],
  "crabbe-mountain": [
    ["T-Bar", { surface: "t-bar" }],
    ["Handle Tow", { surface: "rope" }],
  ],
  "marble-mountain": [
    ["Lightning Express", { archetype: "quad", detachable: true }],
  ],
  "mont-castor": [["Poma Débrayable A", { surface: "platter" }]],
  "station-de-ski-mont-miller": [["T-bar", { surface: "t-bar" }]],
  "mount-st-louis-moonstone": [
    ["Adventure8 Express", { archetype: "bubble-8", detachable: true }],
    ["Josl Huter6 Express", { archetype: "six" }],
  ],
  "horseshoe-valley": [
    ["Copeland Express", { archetype: "six", detachable: true }],
  ],
  "snow-valley": [["Wide Load", { archetype: "six", detachable: false }]],
  "smokey-mountain-ski-club": [["Poma Lift C", { surface: "platter" }]],
  "hidden-valley": [
    ["Crossover Handle Tow", { surface: "rope", aliases: ["Tracker Tow"] }],
  ],
  "mount-pleasant-of-edinboro": [["Poma J-Bar", { surface: "j-bar" }]],
  "titcomb-mountain": [["Forster’s Flyer", { surface: "t-bar" }]],
  "mont-ti-basse": [
    ["Téléski double", { surface: "t-bar" }],
    ["Téléski simple", { surface: "platter" }],
  ],
  gallix: [["Remonte-pente à assiette", { surface: "platter" }]],
  "sugarloaf-provincial-park": [["T-Bar", { surface: "t-bar" }]],
  "yawgoo-valley": [["Rope Tow", { surface: "rope" }]],
  "cazenovia-ski-club": [["Hall T-Bar", { surface: "t-bar" }]],
  brimacombe: [["T-Bar #5", { surface: "t-bar" }]],
  abenaki: [
    ["Main Rope Tow", { surface: "rope" }],
    ["Kiddie Tow", { surface: "rope" }],
  ],
  "dry-hill": [
    ["Double Chair", { archetype: "double" }],
    ["T-Bar", { surface: "t-bar" }],
    ["Magic Carpet", { archetype: "carpet" }],
  ],
  "kanc-recreation-area": [["Kanc Rope Tow", { surface: "rope" }]],
  cochrans: [
    ["Cochran's T-Bar", { surface: "t-bar" }],
    ["Mighty Mite", { surface: "rope" }],
  ],
  "boston-mills": [
    ["Buena Vista", { archetype: "quad" }],
    ["Lift 1", { archetype: "double" }],
  ],
  "mount-evergreen": [["Skyline T-Bar Lift", { surface: "t-bar" }]],
  "northern-lights-ski-club": [["Northern Lights T-Bar", { surface: "t-bar" }]],
  "ski-lakeridge": [["Rieky’s Express", { archetype: "six" }]],
  vail: [
    ["Gopher Hill Lift", { archetype: "triple", retired: false }],
    ["Game Creek Express Lift", { archetype: "six" }],
    ["Eagle Bahn Gondola", { archetype: "gondola", seats: 12 }],
  ],
  "beaver-creek": [
    ["Centennial Express Lift", { archetype: "chondola" }],
    ["Riverfront Express Gondola", { transfer: true }],
  ],
  keystone: [
    ["Bergman Express", { archetype: "six" }],
    ["Outpost Gondola", { archetype: "gondola", transfer: true }],
  ],
  breckenridge: [
    ["BreckConnect Gondola", { archetype: "gondola", seats: 8 }],
    ["Imperial SuperChair", { archetype: "quad", detachable: true }],
    ["Horseshoe Bowl T-Bar", { surface: "t-bar" }],
  ],
  alta: [
    ["Sunnyside", { archetype: "six" }],
    ["Supreme", { archetype: "quad", detachable: true }],
    ["Wildcat", { archetype: "double" }],
  ],
  brighton: [["Crest 6", { archetype: "six" }]],
  sundance: [["Magic Carpet 3", { archetype: "carpet" }]],
  "wasatch-peaks-ranch": [
    ["Diamond Peak", { archetype: "bubble-4", detachable: true }],
  ],
  snowbird: [
    ["Aerial Tram", { archetype: "tram", seats: 125 }],
    ["Chickadee", { archetype: "quad", seats: 4 }],
    ["Wilbere", { archetype: "quad", seats: 4 }],
  ],
  "jackson-hole": [
    ["Aerial Tram", { archetype: "tram", seats: 100 }],
    ["Sublette Quad Chair", { archetype: "quad", detachable: true }],
    ["Thunder Quad Chair", { archetype: "quad", detachable: true }],
  ],
};
// Every outline and warned route, by count.
const outlines = {
  "rabbit-hill": 3,
  "perfect-north": 1,
  "paoli-peaks": 2,
  "mount-kato": 2,
  "wild-mountain": 1,
  "andes-tower-hills": 1,
  "buena-vista": 2,
  "mount-sima": 1,
  "echo-mountain": 2,
  "hogadon-basin": 1,
  "lee-canyon": 1,
  "pine-knob": 1,
  "otsego-club": 3,
  "the-homestead-mi": 1,
  "taos-ski-valley": 1,
  "ski-santa-fe": 12,
  "aspen-snowmass": 3,
  "aspen-mountain": 9,
  "aspen-highlands": 6,
  "copper-mountain": 3,
  "crested-butte": 117,
  "christie-mountain": 3,
  "granite-peak": 3,
  "boyne-mountain": 1,
  "the-highlands": 1,
  "nubs-nob": 3,
  "crystal-mountain-mi": 7,
  "porcupine-mountains": 13,
  "mont-ripley": 8,
  "sunlight-mountain": 9,
  sipapu: 1,
  "silverton-mountain": 1,
  "granby-ranch": 1,
  alta: 13,
  solitude: 7,
  "kelly-canyon": 3,
  "soldier-mountain": 1,
  "arapahoe-basin": 13,
  "loveland-basin": 1,
  "wolf-creek": 31,
  eldora: 7,
  "monarch-mountain": 9,
  "montana-snowbowl": 3,
  whitefish: 1,
  "bridger-bowl": 5,
  "yellowstone-club": 2,
  eaglecrest: 3,
  "grouse-mountain": 1,
  "mt-seymour": 4,
  alpental: 1,
  schweitzer: 1,
  "bogus-basin": 2,
  "silver-mountain": 1,
  "lost-trail": 10,
  "hudson-bay-mountain": 1,
  "mount-ashland": 8,
  "willamette-pass": 2,
  "dodge-ridge": 2,
  "kicking-horse": 4,
  revelstoke: 11,
  "big-white": 3,
  panorama: 1,
  "bear-valley": 1,
  "china-peak": 2,
  "mount-rose": 2,
  "mt-spokane": 8,
  "stevens-pass": 8,
  "summit-at-snoqualmie": 2,
  "49-degrees-north": 3,
  "white-pass": 3,
  "mission-ridge": 3,
  steamboat: 11,
  telluride: 1,
  "winter-park": 6,
  northstar: 5,
  "mt-hood-meadows": 5,
  "timberline-lodge": 8,
  "sugar-bowl": 10,
  "sierra-at-tahoe": 2,
  "big-sky": 13,
  "deer-valley": 1,
  snowbasin: 3,
  "crystal-mountain": 6,
  "mt-bachelor": 15,
  attitash: 2,
  belleayre: 7,
  bromley: 3,
  cannon: 5,
  gore: 1,
  "hunter-mountain": 1,
  loon: 1,
  "mount-snow": 4,
  pico: 1,
  "ragged-mountain": 16,
  saddleback: 3,
  stowe: 4,
  stratton: 5,
  wildcat: 7,
  "blue-knob": 4,
  "calabogie-peaks": 1,
  "camden-snow-bowl": 10,
  "canaan-valley": 3,
  "labrador-mountain": 1,
  "mont-blanc": 2,
  "mount-abram": 3,
  "mountain-creek": 3,
  "pats-peak": 7,
  "shawnee-mountain": 1,
  "ski-quechee": 1,
  "station-touristique-val-saint-come": 2,
  "swain-ski-snowboard": 3,
  tenney: 5,
  "the-hermitage-club-at-haystack-mountain": 5,
  "titus-mountain": 13,
  "whaleback-mountain": 6,
  wintergreen: 1,
  roundtop: 1,
  cataloochee: 1,
  "blue-mountain": 3,
  "marble-mountain": 1,
  "laurel-mountain": 1,
  "camp-fortune": 4,
  "ski-morin-heights": 4,
  "hatley-pointe": 2,
  "the-homestead": 3,
  "mont-habitant": 2,
  "ski-chantecler": 7,
  "ski-mont-gabriel": 7,
  "bear-creek-mountain-resort-ski-slopes": 1,
  "belle-neige": 3,
  "centre-vorlage": 1,
  "hidden-valley": 3,
  "hidden-valley-highlands": 1,
  "mont-ti-basse": 2,
  "mount-pleasant-of-edinboro": 6,
  "mount-southington": 1,
  "northeast-slopes": 1,
  "otis-ridge": 1,
  "ski-sawmill-family": 4,
  "snow-ridge": 7,
  "tussey-mountain": 3,
  "vallee-bleue": 6,
  winterplace: 1,
  "appalachian-mountain": 1,
  "ski-bradford": 1,
  mcintyre: 1,
  "val-bialas": 2,
  "mount-pakenham-ski-hill": 12,
  "mont-villa-saguenay": 1,
  "uplands-ski-centre": 1,
  vail: 1,
  breckenridge: 21,
  snowbird: 7,
  "whistler-blackcomb": 43,
  "palisades-tahoe": 9,
  "lake-louise": 2,
  "banff-sunshine": 7,
  "red-mountain": 17,
  "mount-washington-bc": 12,
  whitewater: 10,
  "cypress-mountain": 2,
  "baldy-mountain-bc": 11,
};
const steep = {
  "magic-mountain-id": 11,
  "anthony-lakes": 2,
  "soda-springs": 1,
  "cuchara-mountain-park": 22,
  "angel-fire": 2,
  "aspen-highlands": 2,
  "crested-butte": 9,
  "the-highlands": 5,
  "nubs-nob": 9,
  "granby-ranch": 1,
  alta: 11,
  solitude: 8,
  brighton: 6,
  "beaver-mountain": 11,
  "pebble-creek": 2,
  "soldier-mountain": 10,
  "grand-targhee": 6,
  "wolf-creek": 1,
  "montana-snowbowl": 1,
  nakiska: 1,
  "grouse-mountain": 2,
  hoodoo: 15,
  "manning-park": 4,
  "mt-seymour": 1,
  alpental: 2,
  "bogus-basin": 6,
  tamarack: 14,
  "silver-mountain": 2,
  brundage: 5,
  bluewood: 2,
  "mt-shasta-ski-park": 2,
  "mt-hood-skibowl": 1,
  revelstoke: 9,
  "silver-star": 6,
  panorama: 6,
  "bear-valley": 7,
  "mt-baker": 19,
  "mt-spokane": 1,
  "mt-hood-meadows": 4,
  "timberline-lodge": 6,
  "sugar-bowl": 4,
  "sierra-at-tahoe": 1,
  "stevens-pass": 7,
  "summit-at-snoqualmie": 3,
  "white-pass": 1,
  "big-sky": 23,
  "park-city": 9,
  "sun-valley": 1,
  snowbasin: 3,
  "mt-bachelor": 3,
  bromont: 13,
  "mont-orford": 18,
  "mont-sutton": 7,
  "le-massif": 19,
  "middlebury-snow-bowl": 85,
  "mont-sainte-anne": 9,
  "mont-tremblant": 26,
  "mount-snow": 1,
  "mount-sunapee": 7,
  sugarloaf: 18,
  whiteface: 2,
  "big-moose-mountain": 85,
  "big-rock-mountain": 40,
  "hunt-hollow-ski-club": 81,
  "cape-smokey": 101,
  "crabbe-mountain": 47,
  "marble-mountain": 44,
  holimont: 23,
  "laurel-mountain": 116,
  liberty: 54,
  "camp-fortune": 129,
  "ski-morin-heights": 219,
  "sommet-olympia": 615,
  "hatley-pointe": 107,
  "kissing-bridge": 32,
  "the-homestead": 95,
  martock: 129,
  "poley-mountain": 75,
  "ski-wentworth": 86,
  "mont-orignal": 108,
  "sommet-edelweiss": 83,
  "station-du-mont-gleason": 60,
  "alpine-ski-club": 24,
  "antoine-mountain": 60,
  "craigleith-ski-club": 26,
  "mont-habitant": 378,
  "ski-chantecler": 550,
  "ski-mont-gabriel": 597,
  "mont-adstock": 65,
  "mont-farlagne": 308,
  "mont-lac-vert": 36,
  "centre-de-ski-mont-belu": 55,
  "parc-du-mont-saint-mathieu": 281,
  "val-neigette": 139,
  "mont-castor": 150,
  "station-de-ski-mont-miller": 183,
  "val-direne": 83,
  "ascutney-outdoors": 130,
  "bear-creek-mountain-resort-ski-slopes": 40,
  "beaver-valley": 26,
  "belle-neige": 512,
  "ben-eoin": 67,
  "big-boulder-ski-resort-area": 38,
  "blue-hills": 278,
  brimacombe: 37,
  bryce: 46,
  "buffalo-ski-club": 25,
  "cazenovia-ski-club": 19,
  "centre-de-ski-mont-bechervaise": 104,
  "centre-vorlage": 154,
  "devils-glen-country-club": 18,
  gallix: 20,
  "granite-gorge": 217,
  "hidden-valley": 156,
  "hidden-valley-highlands": 72,
  "holiday-mountain": 118,
  "horseshoe-valley": 71,
  kamiskotia: 16,
  "lonesome-pine-trails": 183,
  "lost-valley": 32,
  "lyndon-outing-club": 144,
  "mansfield-ski-club": 37,
  "mark-arendz-provincial-ski-park-at-brookvale": 63,
  "mccauley-mountain": 42,
  "mont-cascades-ski": 90,
  "mont-kanasuta": 204,
  "mont-rigaud": 590,
  "mont-ti-basse": 44,
  "mont-video": 20,
  "mount-pleasant-of-edinboro": 8,
  "mount-southington": 79,
  "mount-st-louis-moonstone": 31,
  "nashoba-valley": 120,
  "northeast-slopes": 96,
  "otis-ridge": 31,
  "peekn-peak": 84,
  "powder-ridge": 271,
  "searchmont-resort": 61,
  "ski-la-tuque": 108,
  "ski-montcalm": 278,
  "ski-saint-bruno": 570,
  "ski-sawmill-family": 64,
  "smokey-mountain-ski-club": 417,
  "snow-ridge": 22,
  "snow-valley": 47,
  "station-petit-chic-chocs": 88,
  "sugarloaf-provincial-park": 104,
  "the-heights-ski-country-club": 75,
  "thunder-ridge": 123,
  "titcomb-mountain": 12,
  "tussey-mountain": 211,
  "vallee-bleue": 544,
  "white-hills": 16,
  "willard-mountain": 30,
  winterplace: 35,
  "woods-valley": 11,
  "yawgoo-valley": 76,
  "appalachian-mountain": 206,
  "campgaw-mountain": 202,
  "mount-peter": 80,
  "caledon-ski-club": 43,
  "ski-lakeridge": 61,
  "glen-eden": 65,
  "veterans-memorial": 152,
  "ski-bradford": 155,
  "hermon-mountain": 16,
  cochrans: 109,
  mcintyre: 171,
  "storrs-hill": 150,
  "victor-constant": 181,
  "maple-ski-ridge": 49,
  "ski-ward": 115,
  proctor: 152,
  "mount-greylock-ski-club": 52,
  "mount-pisgah": 27,
  abenaki: 158,
  "dry-hill": 13,
  "kanc-recreation-area": 53,
  "baker-mountain": 76,
  "mount-jefferson": 51,
  "spring-mountain": 98,
  "ski-mont-avalanche": 147,
  "mont-sauvage": 560,
  "mont-chilly": 64,
  "centre-de-plein-air-de-la-haute-gaspesie": 63,
  "mont-biencourt": 108,
  "petit-chamonix": 20,
  "val-bialas": 44,
  "spruce-mountain-ski-slope": 28,
  "skaneateles-ski-club": 13,
  "centre-de-ski-saint-georges": 89,
  "mont-apic": 88,
  "station-de-ski-du-mont-bellevue": 531,
  "brantling-ski-slopes": 3,
  "mystic-mountain": 114,
  "villa-roma": 37,
  "mont-fortin": 77,
  "mont-chalco": 100,
  "tobo-ski": 55,
  "red-hill-outing-club": 104,
  "newcomb-ski-slope": 71,
  "campton-mountain": 304,
  "mount-pakenham-ski-hill": 66,
  "sir-sams": 4,
  "hockley-valley": 20,
  "vallee-du-parc": 146,
  "station-touristique-baie-des-sables": 135,
  "club-ski-beauce": 123,
  "laurentian-ski-hill": 57,
  "mount-dufour": 71,
  "tri-town-ski-and-snowboard-village": 65,
  chicopee: 88,
  "boler-mountain-london-ski-club": 71,
  "adanac-ski-hill": 307,
  beartown: 37,
  "quarry-road-trails": 56,
  "pinnacle-ski-club": 26,
  "boyce-park": 104,
  "saw-creek-estates": 48,
  "the-hideout": 51,
  "centre-de-plein-air-de-levis": 314,
  "mont-villa-saguenay": 35,
  "do-mi-ski": 49,
  "loch-lomond": 10,
  "mount-baldy": 34,
  "boogie-mountain": 19,
  "arrowhead-recreation-area": 208,
  "brattleboro-ski-hill": 131,
  "powderhouse-hill": 223,
  "earl-bales-park-ski-and-snowboard-centre": 50,
  "uplands-ski-centre": 95,
  "lively-ski-hill": 147,
  "kiwissa-ski-hill": 18,
  "mount-evergreen": 20,
  "northern-lights-ski-club": 67,
  "boston-mills": 55,
  brandywine: 21,
  "snow-trails": 15,
  snowbird: 13,
  "jackson-hole": 16,
  "whistler-blackcomb": 38,
  "palisades-tahoe": 3,
  "lake-louise": 2,
  "banff-sunshine": 36,
  "mount-washington-bc": 1,
  whitewater: 16,
  "cypress-mountain": 13,
};
const areas = {
  "pine-knob": ["The Wall"],
  "otsego-club": ["Bowl", "Mumps Glade", "Fun Police Glades"],
  "the-homestead-mi": ["Goat's Beard"],
  "copper-mountain": ["Union Meadows"],
  "crested-butte": ["Headwall", "Spellbound Bowl"],
  "granite-peak": ["Kingdom", "Beyond", "Westwood"],
  "christie-mountain": ["Timber Pup", "Maple Grove"],
  belleayre: ["Belleayre Glades", "Papoose Landing Learning Area"],
  bromley: ["Everglade", "Avalanche Glade", "The Plunge"],
  "hunter-mountain": ["Woodstock"],
  "mount-snow": ["Olympic Glades"],
  "ragged-mountain": ["The Abyss", "Miss Behavin'"],
  stowe: ["Nosedive Glades"],
  wildcat: ["Bonus Woods"],
  stratton: ["Diamond in the Rough"],
  "blue-knob": ["East Wall Glades", "Skyline Glades"],
  "camden-snow-bowl": ["Crows Nest Glade", "Whale Belly Glade"],
  "canaan-valley": ["Meadow Glades"],
  "mont-blanc": ["Forêt Magique"],
  "mount-abram": ["The Zone (Glades)"],
  "mountain-creek": ["Moonspin Glade"],
  "pats-peak": ["Tornado Glades", "Tree Skiing"],
  "swain-ski-snowboard": ["Shakey's Trees"],
  tenney: ["Grizzlies Glades"],
  "the-hermitage-club-at-haystack-mountain": ["Tri Force"],
  "titus-mountain": ["Outer Limits"],
  "whaleback-mountain": ["Kraken"],
  wintergreen: ["Sunrise Glades"],
  roundtop: ["Palisade"],
  cataloochee: ["Wild Cat Glade"],
  "blue-mountain": ["Happy Valley", "Big Baby"],
  "marble-mountain": ["Ugly Stick"],
  "laurel-mountain": ["DOC's Forest Glades"],
  "camp-fortune": ["Off-Piste", "Au-naturel"],
  "ski-morin-heights": ["Sous-bois Sept-Îles", "329"],
  "hatley-pointe": ["Beginners area", "The Glades"],
  "the-homestead": ["Yonder Weigh", "Upper Glades"],
  "mont-habitant": ["Le petit sous bois", "Sous-bois"],
  "ski-chantecler": ["L'À-Pic-Bois", "La Poule Mouillée"],
  "ski-mont-gabriel": ["Sous-bois L'Érablière", "La Merveilleuse"],
  "bear-creek-mountain-resort-ski-slopes": ["Discovery"],
  "belle-neige": ["Pic-Bois", "Orignal"],
  "centre-vorlage": ["Maple Lane"],
  "hidden-valley": ["Tracker", "Cobra Glades"],
  "hidden-valley-highlands": ["Dutchman's Glades"],
  "mont-ti-basse": ["Banked Slalom", "Sous-bois"],
  "mount-pleasant-of-edinboro": ["T-Bar line", "Concord Glade"],
  "mount-southington": ["Glacier"],
  "northeast-slopes": ["Rabbit Patch"],
  "otis-ridge": ["Glade"],
  "ski-sawmill-family": ["Lower Buzzsaw", "Lower Pete's Run"],
  "snow-ridge": ["Sapline Glades", "Upper Pocket Glades"],
  "tussey-mountain": ["Terrain Park", "Grizzly Glades"],
  "vallee-bleue": ["Forêt des Frimousses", "La Débarque"],
  winterplace: ["Panorama Glades"],
  "appalachian-mountain": ["The Highline"],
  mcintyre: ["Quarry Glades"],
  "val-bialas": ["Jr. Area", "The Glades"],
  breckenridge: ["Imperial Bowl", "Whale's Tail"],
  snowbird: ["Pipeline Bowl", "West Baldy"],
};
const warnings = {
  "grouse-mountain": /Capilano Watershed · No public access/,
  "sun-valley": /Outside the ski area/,
  attitash: /Managed Nordic trail/,
  belleayre: /Private land · No access assumed/,
  "berkshire-east": /Hiking only · Skiing prohibited/,
  burke: /Nordic network · check access/,
  "dartmouth-skiway": /Restricted · Forestry access/,
  gunstock: /Managed Nordic trail/,
  killington: /Private land below/,
  "le-massif": /access unverified/,
  "ragged-mountain": /Abandoned · Access unverified/,
  sugarbush: /Unpatrolled terrain/,
  "windham-mountain": /Multi-use · Skiing mapped/,
  "black-mountain": /Managed Nordic trail/,
  blue: /Unofficial cut · Access unverified/,
  camelback: /Big Pocono winter closure/,
  catamount: /Access prohibited · Do not enter/,
  "elk-mountain": /Shared rail trail/,
  "mohawk-mountain": /Private access · Permission required/,
  "mont-ste-marie": /Off-piste skiing prohibited/,
  "montage-mountain": /Montage prohibits uphill travel/,
  "parc-du-mont-comi": /Check permissions and closures/,
  "seven-springs": /Restricted · Forestry access/,
  "ski-la-reserve": /Expert only/,
  "ski-quechee": /Hiking only · Marked no skiing/,
  "station-touristique-stoneham": /Outside ski area/,
  wintergreen: /Uphill travel prohibited/,
  wisp: /Multi\-use · Skiing mapped/,
  "station-touristique-du-massif-du-sud":
    /Separate park access\. Check park openings and passes\./,
  "blue-mountain": /Ticket or season pass required · Check opening/,
  "big-moose-mountain": /Upper mountain · Check uphill board and closures/,
  "hunt-hollow-ski-club": /Nearby Nordic network · Check winter access/,
  "camp-fortune": /Hiking only · Marked no skiing/,
  martock: /Managed Nordic trail · Check pass requirements/,
  "poley-mountain": /Mapped as backcountry · Check access with patrol/,
  "ski-wentworth": /Managed Nordic trail · Check pass requirements/,
  "mont-orignal": /Hiking path · Ski access unverified/,
  "station-du-mont-gleason": /Hiking path · Ski access unverified/,
  "mont-adstock": /Mapped as backcountry · Check access with patrol/,
  "mont-castor":
    /Shared snowshoe path · Partial ascent · Touring pass required/,
  "station-de-ski-mont-miller": /Check access with patrol before touring/,
  "val-direne": /Expert terrain · Confirm access and registration at reception/,
  "ascutney-outdoors":
    /Unpatrolled upper mountain · Check snow cover and closures/,
  "bear-creek-mountain-resort-ski-slopes":
    /Seasonal access · Check with the resort/,
  "belle-neige": /Private land · Nordic exception only · Check permission/,
  "big-boulder-ski-resort-area":
    /Approximate corridor · Check posted uphill policy/,
  "cazenovia-ski-club":
    /Nordic multi\-use trail · Check access and grooming with the local network/,
  "centre-de-ski-mont-bechervaise":
    /Check posted access and conditions at the chalet/,
  "centre-vorlage": /Destination access only · Dec–Feb/,
  gallix: /Sector boundary · Access pass required · Unpatrolled/,
  "granite-gorge": /Multi\-use path · Skiing mapped, confirm winter access/,
  "hidden-valley": /Restricted · Forestry access/,
  "lonesome-pine-trails": /Managed Nordic trail · Check pass requirements/,
  "lost-valley": /Managed Nordic trail · Check pass requirements/,
  "lyndon-outing-club":
    /Kingdom Trails · Check winter access and pass requirements/,
  "mark-arendz-provincial-ski-park-at-brookvale":
    /Managed Nordic trail · Check pass requirements/,
  "mont-cascades-ski": /Destination access only · Dec–Feb/,
  "mont-video": /Abandoned sector · Access unverified · Check at chalet/,
  "nashoba-valley": /Managed Nordic trail · Check pass requirements/,
  "otis-ridge": /Off operator map · Check posted access/,
  "peekn-peak": /Managed Nordic trail · Check pass requirements/,
  "smokey-mountain-ski-club": /Managed Nordic trail · Check pass requirements/,
  "snow-ridge": /Shared corridor · Snowmobile and ATV traffic · Check access/,
  "sugarloaf-provincial-park": /Managed Nordic trail · Check pass requirements/,
  "titcomb-mountain": /Approximate corridor · Check posted uphill policy/,
  "tussey-mountain": /Approximate corridor · Check posted uphill policy/,
  "vallee-bleue": /Private land · Nordic exception only · Check permission/,
  abenaki: /Nordic trail · Check local access and grooming/,
  "appalachian-mountain": /Restricted · Forestry access/,
  "arrowhead-recreation-area":
    /Unpatrolled · Check permission and current closures/,
  "boston-mills": /Mapped Nordic trail · Check posted access and permission/,
  "campton-mountain":
    /Backcountry Nordic segment · Check winter access and permission/,
  "maple-ski-ridge":
    /Private farm trail · Check winter permission and posted limits/,
  "mont-sauvage": /Private terrain · Permission required/,
  "mount-greylock-ski-club":
    /Separate from club terrain · Partial map coverage/,
  "mount-pisgah": /Jackrabbit Trail · Stay on signed easements/,
  "newcomb-ski-slope":
    /Mapped classic Nordic travel · Check winter access and permission/,
  "petit-chamonix": /Uphill only · Check in at the chalet for access/,
  "powderhouse-hill": /Restricted · Forestry access/,
  "quarry-road-trails":
    /Hike-to terrain · Check posted closures and permission/,
  "red-hill-outing-club":
    /Private land · Crosses closed Ossipee Mountain ski area · Do not enter/,
  "spring-mountain":
    /Shared path · Check winter conditions, posted rules and permission/,
  breckenridge: /Snowshoe and Nordic network · Check pass requirements/,
  snowbird: /Unpatrolled avalanche terrain/,
  alta: /^Snowbird · /,
  solitude: /Open gates only/,
  "beaver-mountain": /not patrolled/,
  "jackson-hole": /Gates only · Unpatrolled/,
  "banff-sunshine": /Delirium Dive freeride zone · Avalanche gear/,
  heavenly: /Gates only · Unpatrolled/,
};

test("590 mountains are live, and each has its own pack folder", () => {
  assert.equal(live.length, 590);
  assert.deepEqual(live.map((m) => m.slug).sort(), [...slugs].sort());
  assert.deepEqual(
    [...counts.map(([slug]) => slug), "killington"].sort(),
    [...slugs].sort(),
  );
});
test("no web address belongs to two mountains", () => {
  const all = catalog.flatMap((m) => [m.slug, ...(m.aliases ?? [])]);
  assert.equal(new Set(all).size, all.length);
});
for (const [slug, runs, liftCount, lit, offmap, notes] of counts)
  test(
    slug + " keeps its reviewed runs, lifts, lights, routes and notes",
    () => {
      const pack = load(slug);
      assert.deepEqual(
        {
          runs: pack.trails.filter((t) => !t.area).length,
          lifts: pack.lifts.length,
          lit: pack.trails.filter((t) => t.lit).length,
          offmap: pack.offmap.length,
          notes: pack.notes.length,
        },
        { runs, lifts: liftCount, lit, offmap, notes },
      );
      for (const [name, facts] of lifts[slug] ?? []) {
        const lift = pack.lifts.find((l) => l.name === name);
        assert.ok(lift, name);
        for (const [key, value] of Object.entries(facts))
          assert.deepEqual(lift[key], value, name + " " + key);
      }
    },
  );
test("no outline or steepness warning gets lost", () => {
  for (const slug of slugs) {
    const { trails, offmap } = load(slug);
    assert.equal(
      trails.filter((t) => t.area).length,
      outlines[slug] ?? 0,
      slug + " areas",
    );
    assert.equal(
      offmap.filter((f) => f.maxSlope_deg != null).length,
      steep[slug] ?? 0,
      slug + " pitches",
    );
  }
  assert.equal(load("sugarloaf").offmap.filter((f) => f.area).length, 3);
  assert.ok(
    load("whiteface").offmap.some((f) => f.nearCliff),
    "the slides at Whiteface pass cliffs",
  );
});
test("every map measures the pitch of its runs on the ground it draws", () => {
  for (const slug of slugs) {
    const { trails, slope, mountain } = load(slug),
      { size, spacing_m } = mountain.terrain.dem;
    const cell = (v) => Math.round(v / spacing_m + (size - 1) / 2);
    const errors = trails
      .filter((t) => t.maxSlope_deg != null)
      .map(({ path, maxSlope_deg }) => {
        let steepest = 0;
        for (let i = 1; i < path.length; i++) {
          const [[x, z], [u, v]] = [path[i - 1], path[i]],
            steps = Math.max(1, Math.ceil(Math.hypot(u - x, v - z) / 6));
          for (let j = 0; j <= steps; j++) {
            const at = [x + ((u - x) * j) / steps, z + ((v - z) * j) / steps];
            steepest = Math.max(
              steepest,
              slope[cell(at[1]) * size + cell(at[0])],
            );
          }
        }
        return maxSlope_deg - steepest;
      });
    const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
    assert.ok(Math.abs(mean) < 3, slug + " is off by " + mean.toFixed(1));
  }
});
test("Yellowstone Club and Big Sky share no run, lift or route", () => {
  const ids = (slug) => {
    const { trails, lifts, offmap } = load(slug);
    return [...trails, ...lifts, ...offmap].map((f) => f.id);
  };
  const neighbor = new Set(ids("big-sky"));
  assert.deepEqual(
    ids("yellowstone-club").filter((id) => neighbor.has(id)),
    [],
  );
});
test("Dagmar and Ski Lakeridge, on the same ridge, share no run, lift or route", () => {
  const ids = (slug) => {
    const { trails, lifts, offmap } = load(slug);
    return [...trails, ...lifts, ...offmap].map((f) => f.id);
  };
  const neighbor = new Set(ids("ski-lakeridge"));
  assert.deepEqual(
    ids("dagmar").filter((id) => neighbor.has(id)),
    [],
  );
});
test("a lift that only the ski patrol may ride stays off the map", () => {
  for (const [slug, id] of [
    ["nakiska", "1325579254"],
    ["bridger-bowl", "428087163"],
  ])
    assert.equal(load(slug).find(id), undefined, slug);
});
test("lit and dark pieces of one run stay apart", () => {
  for (const [slug, lit, dark] of [
    ["bromont", "1343237652", "1343237651"],
    ["song", "1472547417", "1333662154"],
    ["whaleback-mountain", "252759634", "1360697514"],
    ["centre-de-ski-mont-belu", "762380157", "762381142"],
    ["glen-eden", "207238218", "207238214"],
  ]) {
    const pack = load(slug);
    assert.ok(pack.find(lit).lit, slug + " " + lit);
    assert.ok(!pack.find(dark).lit, slug + " " + dark);
  }
});
for (const [slug, names] of Object.entries(areas))
  test(slug + " shows its mapped areas under their own names", () => {
    const found = load(slug).trails.filter((t) => t.area);
    for (const name of names)
      assert.ok(
        found.some((t) => t.name === name),
        name,
      );
  });
for (const [slug, label] of Object.entries(warnings))
  test(slug + " warns about access on its routes", () =>
    assert.ok(load(slug).offmap.some((f) => label.test(f.accessLabel ?? ""))),
  );
test("the catalog's night skiing column matches the lit runs on each map", () => {
  for (const { slug, night } of live) {
    const { mountain, trails } = load(slug);
    assert.equal(
      mountain.nightSkiing.available === true || trails.some((t) => t.lit),
      night,
      slug,
    );
  }
});
test("catalog centers fall inside each mountain's terrain", () => {
  for (const { slug, center } of live) {
    const [west, south, east, north] = load(slug).mountain.bounds;
    const [lon, lat] = center;
    assert.ok(lon > west && lon < east && lat > south && lat < north, slug);
  }
});
test("a hill that closed for good never shows as open", () => {
  const pack = load("val-neigette"),
    { ops } = pack;
  for (const previous of [false, true])
    for (const f of [...pack.lifts, ...pack.trails]) {
      assert.ok(ops.closed(f, previous), f.name);
      assert.equal(ops.wait(f, previous), null, f.name);
      assert.match(f.outOfService, /closed since 2018/i);
    }
  assert.ok(pack.notes.some((n) => /private property/.test(n.body)));
});
test("neighbors in the Wasatch share no run and no lift", () => {
  const owner = new Map();
  for (const slug of [
    "alta",
    "brighton",
    "deer-valley",
    "park-city",
    "snowbird",
    "solitude",
  ]) {
    const { trails, lifts } = load(slug);
    for (const { id } of [...trails, ...lifts]) {
      assert.equal(owner.get(id), undefined, `${slug} repeats ${id}`);
      owner.set(id, slug);
    }
  }
});
test("private clubs say who may visit", () => {
  for (const slug of [
    "alpine-ski-club",
    "ausblick",
    "beaver-valley",
    "caledon-ski-club",
    "cazenovia-ski-club",
    "craigleith-ski-club",
    "devils-glen-country-club",
    "georgian-peaks-club",
    "heiliger-huegel",
    "hunt-hollow-ski-club",
    "mansfield-ski-club",
    "mystic-mountain",
    "osler-bluff-ski-club",
    "skaneateles-ski-club",
    "the-heights-ski-country-club",
    "yellowstone-club",
  ])
    assert.ok(
      load(slug).notes.some(
        (n) => /private/i.test(n.body) && /member|public/i.test(n.body),
      ),
      slug,
    );
  for (const [slug, visitors] of [
    ["blackhawk-ski-club", /members only/],
    ["double-h-ranch", /campers and their families/],
    ["eagle-rock", /property owners and their guests/],
    ["holimont", /for members and/],
    ["mount-greylock-ski-club", /members and their guests/],
    ["pocono-ranch-lands", /property owners and their guests/],
    ["proctor", /private training hill/],
    ["saw-creek-estates", /homeowners and authorized guests/],
    ["the-hideout", /for members and their guests/],
    ["wasatch-peaks-ranch", /members and their invited guests/],
    ["sky-tavern", /for members and their registered visitors/],
    ["victor-constant", /authorized sponsor/],
    ["birch-hill", /active Army post.*background check/],
    ["hillberg", /active military base.*no way in for the general public/],
  ])
    assert.ok(
      load(slug).notes.some((n) => visitors.test(n.body)),
      slug,
    );
});
test("a map with coarse ground says where its cliffs are unknown", () => {
  const { mountain, notes } = load("marble-mountain");
  assert.ok(mountain.terrain.hazards.lidarShare < 0.55);
  assert.match(mountain.generated.warnings.join(" "), /30 m MRDEM/);
  assert.ok(notes.some((n) => /30 m terrain/.test(n.body)));

  const labrador = load("smokey-mountain-ski-club");
  const { hazards } = labrador.mountain.terrain;
  assert.deepEqual([hazards.lidarShare, hazards.cliffs], [0, false]);
  assert.ok(labrador.notes.some((n) => /30 m grid/.test(n.body)));

  const churchill = load("northern-lights-ski-club"),
    ground = churchill.mountain.terrain.hazards;
  assert.deepEqual([ground.lidarShare, ground.cliffs], [0, false]);
  assert.match(
    churchill.mountain.generated.warnings.join(" "),
    /30 m MRDEM only/,
  );
  assert.ok(churchill.notes.some((n) => /30 m/.test(n.body)));

  for (const slug of [
    "grouse-mountain",
    "harper-mountain",
    "manning-park",
    "mount-eyak",
    "mt-seymour",
  ]) {
    const { hazards } = load(slug).mountain.terrain;
    assert.ok(hazards.lidarShare < 0.5, slug);
    assert.equal(hazards.cliffs, false, slug);
  }
});
test("Hoodoo and four Alaska hills keep their lidar, which the 1 m catalog lacks", () => {
  for (const slug of [
    "hoodoo",
    "eaglecrest",
    "birch-hill",
    "hilltop",
    "skeetawk",
  ]) {
    const { hazards } = load(slug).mountain.terrain;
    assert.ok(hazards.lidarShare > 0.9, slug);
    assert.equal(hazards.cliffs, true, slug);
  }
});
test("lifts and runs that people found out of service stay closed", () => {
  for (const [slug, names] of Object.entries({
    chicopee: ["Mount St. Louis Moonstone Way"],
    "hermon-mountain": ["T-Bar"],
    "skaneateles-ski-club": ["Bunny 2"],
    "villa-roma": ["Pepperoni Drop", "Gnocchi Run"],
    bromont: ["Sarnia (fermé)", "Gilroy (fermé)", "Monterey (fermé)"],
    "hidden-valley-highlands": ["Pucker Up", "Chalet Chute"],
    "poley-mountain": ["East platter · Unconfirmed"],
    "fairmont-hot-springs": ["Terrain Park", "Hang'em High Terrain Park"],
  })) {
    const { lifts, trails, ops } = load(slug);
    for (const name of names) {
      const found = [...lifts, ...trails].filter((f) => f.name === name);
      assert.ok(found.length, name);
      for (const f of found)
        for (const previous of [false, true])
          assert.ok(ops.closed(f, previous), slug + " " + name);
    }
  }
});
test("a map shows no status that nobody reported", () => {
  for (const { slug } of live) {
    const { lifts, trails, ops } = load(slug);
    for (const previous of [false, true]) {
      assert.equal(ops.known(previous), false, slug);
      for (const f of [...lifts, ...trails])
        assert.equal(ops.wait(f, previous), null, slug + " " + f.name);
    }
  }
});
test("a hill beside another ski area shows only its own lifts and runs", () => {
  const ids = (slug) => {
    const { lifts, trails } = load(slug);
    return [...lifts, ...trails].map((f) => f.id);
  };
  const summit = new Set(ids("summit-at-snoqualmie"));
  assert.ok(!ids("alpental").some((id) => summit.has(id)));
  const parkCity = new Set(ids("park-city"));
  assert.ok(!ids("deer-valley").some((id) => parkCity.has(id)));
  const loon = new Set(ids("loon"));
  assert.ok(!ids("kanc-recreation-area").some((id) => loon.has(id)));
});
test("Alpental keeps gated terrain and the Summit uphill route off its run list", () => {
  const { trails, offmap } = load("alpental");
  const excluded = [
    "Brownie Bowl",
    "What's That Trees",
    "Lower Return to Lifts",
    "Homework",
  ];
  assert.ok(!trails.some((t) => excluded.includes(t.name)));
  assert.ok(trails.some((t) => t.name === "Snake Dance"));
  assert.ok(!offmap.some((t) => t.id === "1008786595"));
});
test("a run called Half Pipe is no pipe unless its resort lists it as one", () => {
  for (const slug of ["silver-mountain", "tamarack"]) {
    const run = load(slug).trails.find((t) => t.name === "Half Pipe");
    assert.ok(run && !run.park && !run.halfpipe, slug);
  }
});
test("Silver Mountain's vertical drop starts at its lowest run, not in Kellogg", () => {
  const { vertical } = live.find((m) => m.slug === "silver-mountain"),
    { trails, elevation, mountain } = load("silver-mountain");
  const lowest = Math.min(
    ...trails.flatMap((t) => t.path.map((p) => elevation(...p))),
  );
  const drop = (mountain.elevation.summit_m - lowest) * 3.28084;
  assert.ok(Math.abs(vertical - drop) < 30, `${vertical} and ${drop}`);
});
test("a training park surrounded by private land shows no way out", () => {
  const { notes, offmap, navigation } = load("utah-olympic-park");
  assert.deepEqual(offmap, []);
  assert.equal(navigation, null);
  assert.equal(
    live.find((m) => m.slug === "utah-olympic-park").backcountry,
    false,
  );
  assert.ok(notes.some((n) => /athlete training/.test(n.body)));
});
test("a tow for snow tubing is not a ski lift", () => {
  assert.ok(!load("dry-hill").lifts.some((l) => l.id === "1546783317"));
  assert.ok(!load("bogus-basin").lifts.some((l) => l.id === "1239002101"));
  for (const [slug, carpets] of [
    ["soda-springs", ["236772145"]],
    ["woodward-park-city", ["992330431", "992330432"]],
    ["sunburst", ["256888578", "736279721"]],
    ["bruce-mound", ["1360484139"]],
    ["mont-du-lac", ["1364134675"]],
    ["crystal-ridge", ["733681543"]],
    ["birch-hill", ["933399436"]],
    ["harper-mountain", ["1100753271"]],
  ])
    assert.ok(!load(slug).lifts.some((l) => carpets.includes(l.id)), slug);
});
test("ski lines beyond the gates are tours, never runs of the resort", () => {
  const { trails, offmap } = load("jackson-hole");
  const beyond = offmap.filter((f) => /^Gates only/.test(f.accessLabel ?? ""));
  assert.ok(beyond.some((f) => f.name === "Rock Springs Bowl"));
  assert.ok(beyond.some((f) => f.name === "Cody Bowl"));
  for (const f of beyond) {
    assert.equal(f.kind, "tour", f.name);
    assert.ok(f.maxSlope_deg > 0, f.name);
  }
  const names = new Set(beyond.map((f) => f.name));
  assert.deepEqual(
    trails.filter((t) => names.has(t.name)),
    [],
  );
});
test("a mountain lake lies level with its shore, not in a pit from a bad survey", () => {
  // One lidar survey flattened this lake 88 m too low.
  const { mountain, elevation } = load("snowbird"),
    { origin, metersPerDegree } = mountain.projection;
  const x = (-111.61673 - origin[1]) * metersPerDegree[1],
    z = (origin[0] - 40.55837) * metersPerDegree[0];
  const shore = [0, 1, 2, 3].map((i) =>
    elevation(
      x + 130 * Math.cos((i * Math.PI) / 2),
      z + 130 * Math.sin((i * Math.PI) / 2),
    ),
  );
  assert.ok(elevation(x, z) > Math.min(...shore) - 10);
});

test("the lifts that make each western mountain what it is are on its map", () => {
  const iconic = {
    "whistler-blackcomb": ["Peak 2 Peak Gondola", "Peak Express"],
    heavenly: ["Heavenly Gondola", "Aerial Tramway"],
    "palisades-tahoe": ["Base to Base Gondola", "Aerial Tram", "Summit Six"],
    "banff-sunshine": ["Sunshine Village Gondola", "Super Angel Express"],
    "lake-louise": ["Grizzly Express Gondola", "Richardson's Ridge Express"],
    "sun-peaks": [
      "Burfield",
      "West Bowl Express",
      "Morrisey Platter Poma Lift",
    ],
    "red-mountain": ["Motherlode Chair", "Grey Mountain Chair"],
    "mount-washington-bc": ["Eagle Express", "Hawk Express", "Boomerang"],
    whitewater: ["Raven", "Silver King Chair", "Glory Ridge"],
    kimberley: ["Northstar Express", "Easter", "Tamarack"],
    "cypress-mountain": ["Sky Quad", "Lions Express Quad"],
    "apex-mountain": ["Quickdraw", "Stock's Chair", "T-Bar"],
  };
  for (const [slug, names] of Object.entries(iconic)) {
    const { lifts } = load(slug);
    for (const name of names)
      assert.ok(
        lifts.some((l) => l.name === name && !l.retired),
        slug + " " + name,
      );
    assert.ok(!lifts.some((l) => /tub(e|ing)/i.test(l.name)), slug);
  }
});
test("Mountain High holds its West and East resorts, and not the snow play hill", () => {
  const names = load("mountain-high").lifts.map((l) => l.name);
  for (const name of ["Blue Ridge Express", "Mtn High Express"])
    assert.ok(names.includes(name), name);
  assert.ok(!names.includes("Sunrise Quad"));
});
test("Homewood shows no lift that the gondola replaced, and says what is missing", () => {
  const { lifts, notes } = load("homewood");
  assert.deepEqual(lifts.map((l) => l.name).sort(), [
    "Ellis Chair",
    "Old Homewood Express",
    "Quail Chair",
    "South Carpet",
  ]);
  assert.ok(notes.some((n) => /gondola/i.test(n.title)));
});
test("a run whose line is a guess stays off the map", () => {
  const { trails } = load("dodge-ridge");
  assert.ok(!trails.some((t) => t.name === "Coyote Trail"));
});
test("Skibowl says that its ground is too coarse for cliffs", () => {
  const { mountain, notes } = load("mt-hood-skibowl"),
    { lidarShare, cliffs } = mountain.terrain.hazards;
  assert.deepEqual([lidarShare, cliffs], [0, false]);
  assert.ok(notes.some((n) => /no cliff flags/.test(n.body)));
  const surveys = JSON.stringify(mountain.generated.elevation);
  for (const sheet of ["w121x75", "w122x00"])
    assert.ok(surveys.includes(sheet + "_or_portland_2008"), sheet);
});
test("Palisades Tahoe holds both of its valleys", () => {
  const { trails, lifts } = load("palisades-tahoe"),
    [north, south] = [
      lifts.find((l) => l.name === "KT22 Express"),
      lifts.find((l) => l.name === "Scott"),
    ].map((l) => l.path[0][1]);
  assert.ok(south - north > 2000);
  assert.ok(trails.filter((t) => t.path[0][1] > south - 500).length > 20);
});
test("an entrance to a closed bowl is out of service, and freeride zones ask for gear", () => {
  const { trails, ops } = load("whistler-blackcomb");
  for (const name of ["Whistler Bowl", "Whistler Bowl Access", "West Cirque"]) {
    const runs = trails.filter((t) => t.name === name);
    assert.ok(runs.length, name);
    for (const run of runs) assert.ok(ops.closed(run, false), name);
  }
  // The resort reports the Everglades on Blackcomb, 5 km from these.
  const glades = trails.filter((t) => t.name === "Everglades"),
    far = trails.find((t) => t.id === "1173097991");
  assert.ok(glades.length && far.name !== "Everglades");
  const zones = load("banff-sunshine").offmap.filter((f) => f.kind === "cut");
  assert.ok(zones.length > 30);
  for (const f of zones) assert.match(f.accessLabel, /avalanche gear/i, f.name);
});
test("Huckleberry is gated backcountry and the crater is outside Timberline's runs", () => {
  for (const [slug, name] of [
    ["sierra-at-tahoe", "Huckleberry Gates"],
    ["timberline-lodge", "West Crater Rim"],
  ]) {
    const { trails, offmap } = load(slug);
    assert.ok(!trails.some((t) => t.name === name));
    assert.ok(offmap.some((t) => t.name === name && t.kind === "tour"));
  }
});

test("RED's gate stands where the resort describes it, and is marked approximate", () => {
  const { trails, offmap } = load("red-mountain"),
    gate = offmap.find((f) => f.kind === "exit"),
    near = (name) =>
      Math.min(
        ...trails
          .filter((t) => t.name === name)
          .flatMap((t) => t.path)
          .map(([x, z]) => Math.hypot(x - gate.point[0], z - gate.point[1])),
      );
  assert.ok(gate.approximate);
  for (const run of ["Silver Sheep", "Rino's Run"])
    assert.ok(near(run) < 10, run);
});

test("Wolf Creek shows the posted uphill route with its pass reminder", () => {
  const tour = load("wolf-creek").offmap.find(
    (f) => f.kind === "tour" && /Kelly Boyce.*Divide/.test(f.name),
  );
  assert.match(tour?.accessLabel ?? "", /uphill pass/i);
});

test("Utah and Alberta route review keeps restricted tracks out of navigation", () => {
  for (const slug of [
    "brian-head",
    "nordic-valley",
    "cherry-peak",
    "eagle-point",
    "marmot-basin",
    "castle-mountain",
  ]) {
    const pack = load(slug);
    assert.deepEqual(
      pack.offmap
        .filter((f) => ["private", "no"].includes(f.access))
        .map((f) => f.id),
      [],
      slug,
    );
  }
  const marmot = load("marmot-basin");
  assert.equal(marmot.navigation, null);
  assert.ok(marmot.notes.some((n) => /caribou/i.test(n.body)));
});
test("Afton Alps shows the chairs that its resort lists, and no removed ones", () => {
  const names = load("afton-alps").lifts.map((l) => l.name);
  assert.deepEqual(
    names.filter((n) => n.startsWith("Chair")).sort(),
    [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 15, 16, 17]
      .map((n) => "Chair " + n)
      .sort(),
  );
});
test("no route leads from Granite Peak or Devil's Head into closed state land", () => {
  for (const slug of ["granite-peak", "devils-head"]) {
    const { mountain, navigation } = load(slug);
    assert.equal(mountain.backcountry.available, false, slug);
    assert.equal(navigation, null, slug);
  }
});
test("Midwest terrain parks are the ones that their resorts name", () => {
  for (const [slug, names] of [
    [
      "granite-peak",
      [
        "Aspen",
        "Gem Stone",
        "Red Quartz",
        "Sky High",
        "The Grom Park",
        "Upper Dusky",
      ],
    ],
    ["welch-village", ["Heidi's Hollow", "Ski Bob"]],
    ["sunburst", ["North Park", "Ridge Runner", "South Park"]],
    ["grand-geneva", ["The Basin Terrain Park"]],
    ["bruce-mound", ["Show Off", "Terrain Park"]],
    ["crystal-ridge", ["Freestyle Terrain", "Pebble Park", "Rubble Stoke"]],
    ["christie-mountain", ["Rusty's Revenge"]],
    ["devils-head", ["Devil's Air Park"]],
    [
      "little-switzerland",
      ["41 Park", "Expedition Supply Park", "Happy Trail Park"],
    ],
    ["mt-la-crosse", Array(3).fill("Area 23 Terrain Park")],
    [
      "nordic-mountain",
      ["Poma Park", "Shortcut", "Skier's Outlet Park", "Thunder"],
    ],
    [
      "trollhaugen",
      ["Güttenhaugen", "Tomtebakken", "Valgrind Park", "Valhalla Park"],
    ],
    ["wilmot-mountain", ["The Gully", "The Rope"]],
  ])
    assert.deepEqual(
      load(slug)
        .trails.filter((t) => t.park)
        .map((t) => t.name)
        .sort(),
      names,
    );
});
test("Cascade Mountain leaves out the lines that have neither a name nor a grade", () => {
  const { trails } = load("cascade-mountain");
  assert.ok(!trails.some((t) => !t.name && !t.difficulty));
});
test("no route leads out of a private Wisconsin club", () => {
  for (const slug of ["ausblick", "heiliger-huegel", "blackhawk-ski-club"]) {
    const { offmap, navigation } = load(slug);
    assert.deepEqual(offmap, [], slug);
    assert.equal(navigation, null, slug);
  }
});
test("tubing lanes are not ski runs at Sunburst", () => {
  assert.ok(!load("sunburst").trails.some((t) => /tubing/i.test(t.name)));
});
test("Spirit Mountain and Wild Mountain show their rebuilt chairs on the new lines", () => {
  const chairs = (slug) =>
    load(slug).lifts.filter((l) => /double|triple|quad|six/.test(l.archetype));
  const bearing = ({ path: [[x, z], [u, v]] }) => Math.atan2(u - x, v - z);
  assert.deepEqual(
    chairs("spirit-mountain")
      .map((l) => l.name)
      .sort(),
    ["Big Air Chair", "Highline", "Spirit Express II"],
  );
  const [{ point: chalet }] = load("spirit-mountain").lodges.filter(
    (l) => l.name === "Skyline Chalet",
  );
  const highline = load("spirit-mountain").find("146915068"),
    [from, to] = [highline.path[0], highline.path.at(-1)];
  assert.ok(
    to[0] < from[0] - 500 && to[1] < from[1] - 100,
    "it climbs northwest",
  );
  assert.ok(Math.hypot(to[0] - chalet[0], to[1] - chalet[1]) < 200);
  const wild = chairs("wild-mountain");
  assert.deepEqual(
    wild.map((l) => [l.name, l.seats]).sort(),
    [1, 2, 3, 4].map((n) => ["Chair " + n, 4]),
  );
  const [second, third] = ["Chair 2", "Chair 3"].map((name) =>
    wild.find((l) => l.name === name),
  );
  assert.ok(
    Math.abs(bearing(second) - bearing(third)) < 0.1,
    "Chair 3 has run beside Chair 2 since 2023",
  );
});
test("Buck Hill has the ten lifts on its winter map", () => {
  assert.deepEqual(
    load("buck-hill")
      .lifts.map((l) => l.name)
      .sort(),
    [
      "Freeway Rope Tow",
      "Kildow's Climb Rope Tow",
      "Lakeview Quad",
      "Little Jibber Rope Tow",
      "Lookout Quad",
      "Magic Carpet",
      "Redtail Rope Tow",
      "Snow Days Triple",
      "Snow Tubing Carpet",
      "Wonder Carpet",
    ],
  );
});
test("Minnesota terrain parks are the ones that their resorts name", () => {
  for (const [slug, names] of [
    [
      "buck-hill",
      ["Halfpipe", "Little Jibber", "Redtail Ridge Park", "The Knob"],
    ],
    ["coffee-mill", ["Off Chute", "Singing Hill"]],
    ["hyland-hills", ["North Terrain Park", "South Terrain Park"]],
    [
      "wild-mountain",
      [
        "Back Stage",
        "Front Stage",
        "Main Stage",
        "Quarter Rabbit",
        "Terrain Park",
      ],
    ],
  ])
    assert.deepEqual(
      load(slug)
        .trails.filter((t) => t.park)
        .map((t) => t.name)
        .sort(),
      names,
      slug,
    );
});
test("Minnesota maps point to the ski lodge, not to a hotel or a closed chalet", () => {
  for (const [slug, names] of [
    ["giants-ridge", ["Main Chalet", "South Chalet"]],
    ["spirit-mountain", ["Grand Avenue Chalet", "Skyline Chalet"]],
    ["steeplechase", ["Chalet"]],
    ["powder-ridge-mn", ["Lodge"]],
    ["chester-bowl", []],
  ])
    assert.deepEqual(
      load(slug)
        .lodges.map((l) => l.name)
        .sort(),
      names,
      slug,
    );
});
test("no route or ski line crosses the bases around Birch Hill and Hillberg", () => {
  for (const slug of ["birch-hill", "hillberg"]) {
    const { offmap, navigation } = load(slug);
    assert.deepEqual(offmap, [], slug);
    assert.equal(navigation, null, slug);
  }
});
test("survey heights in feet reach the Alaska maps as meters", () => {
  // The highest ground of each ski area, from the USGS 10 m model.
  for (const [slug, summit] of [
    ["birch-hill", 307],
    ["skeetawk", 530],
  ]) {
    const { summit_m } = load(slug).mountain.elevation;
    assert.ok(Math.abs(summit_m - summit) < 10, `${slug} ${summit_m}`);
  }
});
test("Yukon keeps its own clock", () => {
  assert.equal(load("mount-sima").mountain.timezone, "America/Whitehorse");
});
test("the catalog's vertical drop is the one that the map measures", () => {
  // These three keep a figure that the map does not measure.
  const listed = ["silver-mountain", "stowe", "whiteface"];
  for (const { slug, vertical } of live) {
    if (listed.includes(slug)) continue;
    const { summit_m, base_m } = JSON.parse(
        readFileSync(folder(slug) + "/mountain.json", "utf8"),
      ).elevation,
      feet = (summit_m - base_m) / 0.3048;
    assert.ok(
      Math.abs(vertical - feet) <= 100,
      `${slug} ${vertical} ${Math.round(feet)}`,
    );
  }
});

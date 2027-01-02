// Where each mountain's status comes from, and how to read it. A source works
// only while its provider in providers.json has the status "wired".
//
// - `selectReport`: extract one resort from a shared feed before checking its date.
// - `groups`: the rows of the page. See readStatus in read.mjs.
// - `read`: for pages that rows cannot describe. Returns { kind, name } with the
//   status from `told` in status.mjs, which knows what the words mean. A
//   lift may also have a `wait` in minutes and `hours` as text, only if the resort
//   reports them.
// - `updated`: finds the date of the report in the text of the page. A function also
//   gets the other pages. A report that is a few days old is not used.
//   `oldest` sets another limit in days. With `undated`, the date belongs to
//   another part of the page, such as the weather. It still refuses an old page,
//   but is not shown as the date of the report.
// - `page`: where to send people, when `url` is a widget or data file.
// - `aliases`: names in the report that differ from the map, or null for
//   something that the map does not show. Never guess one.
// - `also`: more pages, such as one for the snow, by name. They may fail.
// - `groomed`: in a group, the mark or the words of a groomed run.
// - `hours`: in a group, the elements with the hours of the lift itself, never those
//   of the resort. See hours.mjs for what counts as a closing time.
// - `snow`: the labels of the depth and the snowfall. See readSnow in read.mjs. With
//   `updated`, a pattern for a date of its own, it counts only on that day.
// - `acres`: the label of the open acres, or a function. See readAcres in read.mjs.
// - `notes`: the elements that hold the resort's own words about the day.
// - `invited`: the resort's page offers this address to programs.
import { community } from "./community.mjs";
import { localDate, reportDate } from "./dates.mjs";
import { idaho } from "./idaho.mjs";
import { between } from "./hours.mjs";
import { midwest } from "./midwest.mjs";
import { rockies } from "./rockies.mjs";
import { southwest } from "./southwest.mjs";
import {
  aspen,
  boyne,
  cell,
  dashboard,
  forAgents,
  mountainCapital,
  pgri,
  slopeAccess,
  table,
  vail,
  widget,
} from "./platforms.mjs";
import {
  attribute,
  centimetres,
  nextData,
  onPage,
  picture,
  plainText,
  readSnow,
  readStatus,
  snowfall,
  suffix,
  tidy,
} from "./read.mjs";
import { joined, ticked, told } from "./status.mjs";

const texts = (page, selector) =>
  [...page.querySelectorAll(selector)].map((element) => {
    for (const br of element.querySelectorAll("br")) br.replaceWith("\n");
    return element.textContent;
  });
/** Text lines such as "Low’s Chair – Open". The pattern finds name and status. */
const lines = (selector, pattern) => (text) =>
  onPage(text, (page) =>
    texts(page, selector)
      .flatMap((block) => block.split("\n"))
      .flatMap((line) => {
        const [, name, status] = tidy(line).match(pattern) ?? [];
        return name ? [{ kind: "any", name, ...told(status) }] : [];
      }),
  );
/** Text blocks where a name is followed by a block with only its status. */
const pairs = (selector, clean) => (text) =>
  onPage(text, (page) => {
    const blocks = texts(page, selector).map(tidy).filter(Boolean),
      status = (block) => /^(open|closed|ouverte?|ferm[ée]e?)$/i.test(block);
    return blocks.flatMap((block, i) =>
      i && status(block) && !status(blocks[i - 1])
        ? [
            {
              kind: "any",
              name: blocks[i - 1].replace(clean ?? "", ""),
              ...told(block),
            },
          ]
        : [],
    );
  });

/** Names that are each followed by an icon in a block of its own. */
const marks = (names, open, closed) => (text) =>
  onPage(text, (page) => {
    let name;
    return [...page.querySelectorAll([names, open, closed].join())].flatMap(
      (part) => {
        if (part.matches(names)) {
          name = tidy(part.textContent) || name;
          return [];
        }
        const row = { kind: "any", name, ...told(part.matches(open)) };
        name = undefined;
        return row.name ? [row] : [];
      },
    );
  });
/** The words of an element itself, without those of the elements in it. */
const ownText = (element) =>
  tidy(
    [...element.childNodes]
      .filter((node) => node.nodeType === 3)
      .map((node) => node.data)
      .join(" "),
  );
/** Names that the report and the map spell differently. A person checked each one. */
const spellings = {
  "big-powderhorn-mountain": {
    "Lift 1": "1 Alpen",
    "Lift 2": "2 Flintlock",
    "Lift 3": "3 Buckshot",
    "Lift 4": "4 Bovidae",
    "Lift 5": "5 Smoke",
    "Lift 6": "6 Ricochet",
    "Lift 7": "7 Big Bird",
    "Lift 8": "8 Tamarou",
    "Lift 9": "9 Shotgun",
    "Handle Tow": "Surface lift",
  },
  "boyne-mountain": {
    "South McLouth": "South McClouth",
    "Center McLouth": "Center McClouth",
    "North McLouth": "North McClouth",
    "Crazy Mustache": "Crazy Moustache",
    "Grice's Way": "Griece's Way",
    "Shepard's Glade": "Shepherd's Glade",
  },
  "the-highlands": {
    "Amy's Park": "Amy's Terrain Park",
    "Funland Park": "Funland Terrain Park",
    "FunCross Park": "Fun Cross Terrain Park",
    "Loren's Lollapalooza Glade": "Loren's Lollapaloosa Glade",
    "The Gulch": "The Gultch",
    "Sendlhofer's Legacy": "Sendelhofer's Legacy",
  },
  "deer-valley": {
    "East Village Gondola Mid Station": "East Village Gondola I",
    "East Village Gondola": "East Village Gondola II",
  },
  "park-city": {
    "Skyway Gondola": "Canyons Village Skyway",
    "9990 Express": "Ninety-Nine 90 Express",
    "Quicksilver CV Side": "Quicksilver Gondola",
    "Quicksilver MV Side": "Quicksilver Gondola",
  },
  "bolton-valley": {
    "Lower Bently": "Lower Bentley",
  },
  "jay-peak": {
    "Chalet Meadow": "Chalet Meadows",
    "Perry Merril Ave": "Perry Merrill Ave",
    Purgatory: "Purgutory",
  },
  "ragged-mountain": {
    "Ragged Andy": "Raggedy Andy",
  },
  tenney: {
    "Kel's Kamikazi Glades": "Kel's Kamikaze Glade",
    "Ski's Chute Glades": "Skis Chutes Glade",
  },
  "waterville-valley": {
    "Sunny Side": "Sunnyside Triple",
    "Pfosi's Pfolly": "Pfosi's Folly",
  },
  saddleback: {
    Frostbite: "Frostbbite",
  },
  "holiday-valley": {
    Mistletoe: "Mistletow",
  },
  "labrador-mountain": {
    "Minipi Rapids": "Minpi Rapids",
  },
  "royal-mountain": {
    "Captain Jack": "Captain Jack's",
  },
  "swain-ski-snowboard": {
    "Glen's Run": "Glenn's Run",
  },
  "west-mountain": {
    Bannister: "Banister",
  },
  camelback: {
    "Julius Caesar": "Julius Caeser",
    "Little Caesar": "Little Ceasar",
    "Oak Grove": "Oak Groove",
    Basilisk: "Basalisk",
  },
  wisp: {
    "Randall's Run": "Randal's Run",
  },
  "canaan-valley": {
    "Meadows 1": "Meadow 1",
  },
  wintergreen: {
    "Loggers Alley": "Logger Alley",
  },
  "belle-neige": {
    "Benoît Dufresnes": "Benoît Dufresne",
  },
  "camp-fortune": {
    Canadien: "Canadian",
  },
  "centre-de-ski-le-relais": {
    "La fougerole": "La Fougerolle",
  },
  "mont-orford": {
    "Passe à Liguori": "Passe à Ligori",
  },
  "ski-montcalm": {
    "15 Nancy Greene": "15. Nance Greene",
  },
  "ski-morin-heights": {
    "SNOPRK les Sommet haut": "SNOPRK les Sommets haut",
  },
  "calabogie-peaks": {
    "Beginner Bowl": "Beginners Bowl",
    "Dillon's Dip": "Dilon's Dip",
  },
  "mansfield-ski-club": {
    Boomerang: "Boomarang",
  },
  "searchmont-resort": {
    "Wolf's Head": "Woolf's Head",
  },
  "the-heights-ski-country-club": {
    "Mardi Gras": "Mardis Gras",
    "Jack Rabit": "Jack Rabbit",
  },
  "marble-mountain": {
    "Sleep Hallow": "Sleepy Hollow",
  },
  "white-hills": {
    "mcbride's hill": "MacBrides Hill",
  },
  stowe: {
    "Over Easy Gondola": "Over Easy Transfer Gondola",
    "Main St. Headwall": "Main Street Headwall",
  },
  "mount-sunapee": { "Hawes Hideout": "Hawes's Hideout" },
  attitash: {
    Ammonoosuc: "Ammonousuc",
    "Wildfred's Gawm": "Wilfred's Gawm",
    "Crawfords Path": "Crawford Path",
  },
  wildcat: {
    "Al's Folly": "Alls-Folly",
    "The Chute": "The-Chutes",
    "Hainsville Pass": "Hainesville Pass",
  },
  "hunter-mountain": {
    "20th Century (C Lift)": "20th Century Quad",
    "Bleeker Street": "Bleecker Street",
  },
  "jack-frost": { "Snow Chute": "Sno Chute" },
  roundtop: {
    "Upper Lafayette": "Upper Lafeyette Leap",
    "Lower Lafayette": "Lower Lafeyette Leap",
    "Palisades Glades": "Palisade Glade",
  },
  "seven-springs": { "Philips Run": "Phillip's Run" },
  "laurel-mountain": { "Heagan's Cut": "Hegan's Cut" },
  sugarloaf: {
    "#3 T-Bar/Bateau": "Bateau T-Bar",
    Hayburner: "Hayburnder",
    "Hard Tack": "Hard Track",
  },
  "pleasant-mountain": {
    "Li'l Pine Beginner Carpet": "Li'l Pine",
    "Lower Kancamagus": "Lower Kancamangus",
    "Upper Kanc": "Upper Kancamangus",
  },
  breckenridge: {
    "Freeway Terrain Park": "Freeway Terrain Park & Pipe",
  },
  loon: {
    "Springboard Park": "Springboard",
    "Little Sister Park": "Little Sister",
  },
  killington: {
    "Reason Park": "Reason",
    "Timberline Park": "Timberline",
    "Easy Street Park": "Easy Street",
    "Skyeship Express Gondola Stage I": "Skyeship Express Gondola Stage 1",
    "Skyeship Express Gondola Stage II": "Skyeship Express Gondola Stage 2",
  },
  "mt-bachelor": { "Beverly Hills": "Beverley Hills" },
  "bretton-woods": {
    "Skyway Gondola": "Bretton Woods Skyway Gondola",
    Carroll: "Carrol",
    "McIntire's Ride": "Mcintyre's Ride",
    "Minahan's Ridge": "Minhan Ridge",
    Agassiz: "Aggassiz",
    "Lizzie Bourne Glade": "Lizzie Borne Glades",
    "Stickney's Escape": "Stickney Escape",
    "Lazy Man": "Lazy Man's",
    "Mount Stickney Glade #1": "Stickney 1",
    "Mount Stickney Glade #2": "Stickney 2",
    "Mount Stickney Glade #3": "Stickney 3",
    "Mount Stickney Glade #4": "Stickney 4",
    "Mount Stickney Glade #5": "Stickney 5",
  },
  "mount-abram": {
    "Snidely Whiplash": "Snidley Whiplash",
    Egomaineah: "Egomainieh",
    "Lower Fractured Fairytales": "Lower Fractured Fairy Tails",
    "Lower Zephyr": "Lower Zephyr's",
    "Maine T-Bar": "Maine T",
  },
  "berkshire-east": { "T-Bar Express Quad": "T-Bar Express" },
  "windham-mountain": { "Upper Wall Street": "Upper Wall ST" },
  "greek-peak": {
    Visions: "Lift 1A - Visions Express",
    "Crisaen Way": "Crisean Way",
    Thantos: "Thanatos",
    "Down & Dirty": "Down n' Dirty",
  },
  "kissing-bridge": {
    "Crazy Eights": "Crazy 8's",
    World: "World Chair",
    "Surface Lift (Magic Carpet)": "Magic Carpet",
  },
  plattekill: { "Shredded Mozzarella": "Shredded Mozzeralla" },
  "elk-mountain": {
    "East Chair (Double) B": "Lift B East Chair",
    "East Chair (Double) C": "Lift C East Chair",
    "Middle Chair (Double) D": "Lift D Middle Chair",
    "North Chair (Double) E": "Lift E North Chair",
    "North Chair (Quad) F": "Lift F North Chair",
    "Stompin' Grounds Terrain Park": "Stomping Grounds Terrain Park",
  },
  "station-touristique-stoneham": {
    "Le Tapis Magique": "B-Tapis magique",
    "Le Mille-Pattes": "C-Tapis magique",
  },
  "mont-sutton": {
    "IV Ouest": "IV OW",
    Starlet: "3 Startlet",
    "Dou-de-Lom": "Dou-le-lom",
  },
  bromont: {
    "#4 Télésiège sextuple et télécabines - L'Express du Village":
      "4 (L'Express du Village)",
    "#6 Télésiège quadruple - L'Express des Épinettes":
      "6 (Express des Épinettes)",
    "#2 Télésiège quadruple du Mont Soleil": "2 (Mt Soleil)",
    "#9 Télésiège quadruple des Cantons": "9 (Versant des Cantons)",
    "#7 Télésiège quadruple du Midi": "7 (Versant du Midi)",
    "#8 Télésiège double de la Côte Ouest": "8 (Versant de la Côte Ouest)",
    "Max Parrot": "Max Perrot",
    Pittsburgh: "Pittsburg",
    Hawkesbury: "Hawksbury",
  },
  "owls-head": { Kamikazee: "Kamikaze" },
  "station-touristique-du-massif-du-sud": { "La Familiale": "La Familliale" },
  "ski-garceau": {
    "Chiquita II": "Chiquita 2",
    "Chiquita III": "Chiquita 3",
    "Casse gueule I": "Casse-gueule 1",
    "Casse gueule II": "Casse-gueule 2",
    "Casse gueule III": "Casse-Gueule 3",
    "Cap romain I": "Cap Romain 1",
    "Cap romain II": "Cap Romain 2",
    "Cap romain III": "Cap Romain 3",
  },
  "ski-la-reserve": { "Familiale haut": "Familliale haut" },
  "horseshoe-valley": {
    Bushwacker: "Bushwhacker",
    "Copeland Express 6 Person Chair": "Copeland Express",
  },
  "snow-valley": { pennys: "Penny's Lane", "recken run": "Reckon Run" },
  "mammoth-mountain": {
    "Main Pipe": "Main Park Half Pipe",
    "Forest Trail": "Forest Trail Park",
    "Broadway Express 1": "Broadway Express",
    "Stump Alley Express 2": "Stump Alley Express",
    "Face Lift Express 3": "Face Lift Express",
    "Roller Coaster Express 4": "Roller Coaster Express",
    "Unbound Express 6": "Unbound Express",
    "Cloud Nine Express 9": "Cloud Nine Express",
    "Gold Rush Express 10": "Gold Rush Express",
    "Discovery Express 11": "Discovery Express",
    "Eagle Express 15": "Eagle Express",
    "Canyon Express 16": "Canyon Express",
    "Schoolyard Express 17": "Schoolyard Express",
    "High 5 Express": "High Five Express",
    "Comin' Thru": "Commin Through",
    "St. Moritz": "Saint Moritz",
    "Kiwi Flats": "Kiwi Flat",
  },
  "whistler-blackcomb": {
    "Fitzsimmons 8 Express": "Fitzsimmons Express",
    "Whistler T-Bar": "T-Bar 2",
    "Base 2 - Blackcomb - Ski and Ride School Only": "Base2 Carpet",
    "Chateau Carpet - Blackcomb": "Chateau Carpet",
    "Scampland Carpet - Whistler - CLC -Whistler Kids Only": "Scampland Carpet",
    "Ross' Gold": "Ross's Gold",
    "Grand Finale": "Grande Finale",
    Krummholz: "Krummholtz",
    "Mathews' Traverse": "Matthew's Traverse",
    "McKonkey's - Upper": "Upper McConkeys",
    "Rock & Roll Lower": "Rock N'Roll - Lower",
    "Rock & Roll Upper": "Rock N'Roll - Upper",
    // The map has an upper and a lower part of it, and another run near by.
    "Kadenwood Trail": null,
  },
  heavenly: {
    "The Tram": "Aerial Tramway",
    Gondola: "Heavenly Gondola",
    Mott: "Mott Canyon",
    "Cloud Nine": "Cloud 9",
    "Groove Terrain Park": "Groove Park",
    "Ski Way Glades": "Ski Ways Glades",
  },
  "banff-sunshine": {
    Gondola: "Sunshine Village Gondola",
    "Super Angel Luxury Express Six Pack": "Super Angel Express",
    "Christmas Tree": "Christmas Trees",
    "N. Pocket": "North Pocket",
    "S. Pocket": "South Pocket",
    "TP Main Chutes": "Teepee Main Chutes",
    "Grizzly Terrain Park": "Grizzly Park",
    "Strawberry Terrain Park": "Strawberry Park",
    "Springhill Terrain Park": "Spring Hill Park",
    "Kid's Play Terrain Park": "Kid's Play Park",
    Wildside: "Wildslide",
  },
  "sun-peaks": {
    // This platter stands beside the Village Day Lodge.
    "Village Platter": "Platter Poma Lift",
    "Morrisey Platter": "Morrisey Platter Poma Lift",
    Chikamichi: "Chicamichi",
    "Little Headwalls": "Little Headwall",
    "Lone Fir Centre": "Lone Fir Center",
    "PV X-Course": "Powder Ventures Cross Course",
    "Terrain Park - Drop Zone": "Drop Zone",
  },
  "red-mountain": {
    "Grey Chair": "Grey Mountain Chair",
    // A snowcat and not a lift.
    "Kirkup Cat": null,
    "Capt Jack's Trees": "Captain Jack's Trees",
    "Ez Rider": "EZ Ryder",
    "Gamblers Towers": "Gambler Towers",
    "High Spirits": "High Spirit",
    Inagadavida: "Inagadadavida",
    "Roots Meadows": "Roots",
    "Schulz Trees": "Schultz Trees",
    "Unknown Legends": "Unknown Legend",
  },
  whitewater: {
    "Glory Chair": "Glory Ridge",
    "Trash Traverse": "Trash Chutes Traverse",
  },
  "mount-washington-bc": {
    "Hawk 6 Pack": "Hawk Express",
    "Westerly Lower": "Lower Westerley",
    "Westerly Upper": "Upper Westerley",
    "Training Carpet": "Teaching Carpet",
    "Tube Carpet": null,
    "Washington Terrain Park": "Terrain Park",
  },
  "cypress-mountain": {
    "B-Hip": "The B Hip",
    "Bilodeau's Gold": "Alexandre Bilodeau's (Moguls Run)",
    "Darkside Glades": "Darkside",
    "Elevator Glades": "Elevator",
    "Gibson Glades": "Gibsons Glades",
    "Horsefly Canyon": "Horsefly",
    "L.T.D. Glades": "L. T. D",
  },
  bryce: {
    "Lift One": "Chairlift #1",
    "Lift Two": "Chairlift #2",
    "Bunny Slope": "Bunny",
  },
};

/** The hours of each weekday, and those of the night when a lift has any. */
function powderHours({ Hours, NightHours }) {
  // Two dashes stand for no hours.
  const night = /[\p{L}\d]/u.test(NightHours || "") ? NightHours : null;
  const days = Object.entries(Hours ?? {}).flatMap(([day, hours]) => {
    if (/^closed$/i.test(hours?.Close)) return `${day} closed`;
    if (!hours?.Open || !hours.Close) return [];
    const daytime = `${day} ${hours.Open} - ${hours.Close}`;
    return night ? [daytime, `${day} ${night}`] : daytime;
  });
  return days.length ? { hours: days.join(", ") } : undefined;
}

// Public Mountain Powder feeds distinguish an open section from an open run.
const mountainPowder = {
  read: (text) =>
    JSON.parse(text).MountainAreas.flatMap((area) => [
      ...area.Lifts.map((lift) => ({
        kind: "lift",
        name: lift.Name,
        ...told(lift.StatusEnglish),
        ...powderHours(lift),
      })),
      ...area.Trails.map((trail) => ({
        kind: "trail",
        name: trail.Name,
        ...told(trail.StatusEnglish),
        ...((["Park", "Halfpipe"].includes(trail.TrailIcon) ||
          trail.TerrainParkOnRun === "Yes") && {
          park: true,
          // Zero is also the default on runs without any feature report.
          ...(trail.TerrainParkFeatures > 0 && {
            counts: { total: trail.TerrainParkFeatures },
          }),
        }),
        groomed: ["Yes", "First Shift", "Second Shift"].includes(
          trail.Grooming,
        ),
      })),
    ]),
  snow(text) {
    const { BaseArea: base, SnowBaseRangeCM: range } =
      JSON.parse(text).SnowReport;
    const [low, high] = range.split(" - ").map((n) => centimetres(n, "cm"));
    return snowfall({
      base: low,
      max: high,
      fresh: centimetres(base.Last24HoursCm, "cm"),
    });
  },
  acres(text) {
    const { OpenTerrainAcres: open, TotalTerrainAcres: total } =
      JSON.parse(text).SnowReport;
    return { open, total };
  },
  notes: (text) => [plainText(JSON.parse(text).SnowReport.Report ?? "")],
};

// The public directory includes separate summer entries with similar names.
const sharedPowder = (name, areas) => ({
  ...mountainPowder,
  provider: "alterra",
  url: "https://www.mtnpowder.com/feed/",
  updated: /^\{"reportedOn":"(\d{4}-\d\d-\d\d)/,
  selectReport(text) {
    const resort = JSON.parse(text).Resorts.find((r) => r.Name === name);
    if (!resort) throw new Error("No report for " + name);
    // The outer timestamp changes whenever the directory is generated.
    const { SnowReport, MountainAreas } = resort;
    return JSON.stringify({
      reportedOn: SnowReport.LastUpdate,
      SnowReport,
      MountainAreas: areas
        ? MountainAreas.filter((area) => areas.includes(area.Name))
        : MountainAreas,
    });
  },
});

// Big Bear publishes daytime and night operations in separate areas.
const bigBear = (name) => ({
  name,
  page: "https://www.bigbearmountainresort.com/mountain-information",
  ...sharedPowder(name, [name]),
});

/** Alta's page carries its lifts, runs and weather for its own scripts. */
const altaStatus = (html) =>
  JSON.parse(html.match(/window\.Alta = (\{.*?\});?\s*<\/script>/s)[1]);

function ashlandStatus(text) {
  return onPage(text, (page) => {
    const rows = [];
    for (const table of page.querySelectorAll("table")) {
      let kind;
      for (const row of table.querySelectorAll("tr")) {
        const cells = [...row.querySelectorAll("td")].map((td) =>
          tidy(td.textContent),
        );
        if (cells.join("|") === "Chair Lift|Status") kind = "lift";
        else if (cells.join("|") === "Run|Difficulty|Status") kind = "trail";
        else if (
          kind &&
          cells.length === (kind === "lift" ? 2 : 3) &&
          cells[0] !== "Uphill Access"
        ) {
          rows.push({
            kind,
            name: cells[0].replace(/ \(easiest\)$/i, ""),
            ...told(cells.at(-1)),
          });
        }
      }
    }
    return rows;
  });
}
/** The date beside the last "Last updated" in some HTML, as the page writes it. */
const lastUpdated = (html) =>
  html?.match(/[\s\S]*Last updated:\s*([^<]*)/i)?.[1].trim();

const isSameDay = (...pages) => {
  const [first, ...days] = pages.map(
    (html) => lastUpdated(html)?.match(/^[\d/]+/)?.[0],
  );
  return !!first && days.every((day) => day === first);
};

const whitePassDate = (text) =>
  text.split('id="snow-report"')[1]?.match(/Updated ([^<]*)/)?.[1];
/**
 * White Pass names the chairs that close earlier than the rest. It does not say which
 * chairs are "base area lifts", so the others have no hours.
 */
const whitePassHours = (html, name) =>
  onPage(html, (page) => {
    for (const line of texts(page, "p")) {
      const [, names, time] =
        tidy(line).match(/^(.+): Close promptly at (\d+:\d\d [ap]m) daily$/i) ??
        [];
      if (
        names
          ?.split(/,(?:\s*and\s)?|\sand\s/)
          .map(tidy)
          .includes(name)
      )
        return between(null, time);
    }
  });
/** The notes of White Pass, whose heading has a date of its own. */
const whitePassNotes = (text, selector) =>
  onPage(text, (page) => {
    const box = page.querySelector(".conditions-notes"),
      heading = box?.querySelector(".prose h5")?.textContent ?? "",
      // The heading gives its year, so any later day can read it.
      noted = reportDate(heading, new Date("2100-01-01"))?.date.slice(5),
      day = whitePassDate(text)
        ?.match(/(\d+)\/(\d+)/)
        ?.slice(1)
        .map((n) => n.padStart(2, "0"))
        .join("-");
    return noted && noted === day ? texts(box, selector).map(tidy) : [];
  });

const mountainReport = (lifts, trails) => ({
  updated: /Last Updated:\s*(\w+ \d{1,2})/i,
  groups: [
    table(lifts, "lift", 1, 3, { hours: cell(4) }),
    table(trails, "trail", 1, 2, { groomed: ".mc__icon-groomed" }),
  ],
});

/** The rows of Banff Sunshine's report. */
const sunshine = ["lift", "trail"].map((kind) => ({
  kind,
  rows: ".node--type-" + kind,
  name: ".title",
  // The grade stands before the name of a run, the hours after that of a lift.
  clean:
    /^(?:easiest|more difficult|most difficult|experts only) | \d+:\d\d ?[ap]m.*$/gi,
  status: ".icon-status",
  groomed: kind === "trail" ? ".icon-condition" : undefined,
  hours: kind === "lift" ? ".hours" : undefined,
}));

function silverStarAlpine(text) {
  const { lift, trail } = JSON.parse(text);
  return {
    lift: lift.filter(
      (l) => l.season !== "summer" && !/Tube Town/i.test(l.name),
    ),
    trail: trail.filter(
      (t) => t.type === "alpine_trail" && t.include && t.season !== "summer",
    ),
  };
}

/**
 * The words of a status at Revelstoke. "Marginal" has the class of a standby, so
 * the class counts only without words. "Groomed" stands in place of a status there,
 * and nothing on the page says that such a run is open.
 */
const revelstokeStatus = (name) => (row) => {
  const text = row.querySelector(`.${name} .status-text`);
  return (text && ownText(text)) || suffix(`${name}--`)(row);
};

/** A note at Grouse Mountain, such as "To Midstation", says that only a part is meant. */
function grouseStatus(status, note) {
  if (!note) return told(status);
  const row = told(`${status} ${note}`);
  return row.open === null ? row : told(null);
}

const bigWhiteDate = (text) =>
  text.match(/Last Updated:\s*<strong>(\w+ \d+\w*, 20\d\d)/i)?.[1];

/** The hours that follow their label in a card of Hudson Bay Mountain. */
const regularHours = (card) => {
  const parts = texts(card, "p").map(tidy),
    hours = parts[parts.indexOf("Regular Open/Close:") + 1];
  return hours !== parts[0] && hours ? { hours } : undefined;
};

// Each lift, lodge and trail has its own timestamp. Only use ski reports
// from the latest reported day, even when the cards appear out of order.
function hudsonBay(text) {
  return onPage(text, (page) => {
    const cards = [...page.querySelectorAll('[role="listitem"]')].flatMap(
      (card) => {
        const [name, status] = texts(card, "h2").map(tidy);
        const lift = /(?:t-bar|lift)$/i.test(name);
        const park = /terrain park$/i.test(name);
        if (!lift && !park && !/^rotary trail to town$/i.test(name)) return [];
        const stamp = tidy(card.textContent).match(
          /Last Updated:\s*([a-z]+ \d{1,2}, 20\d\d)/i,
        )?.[1];
        const date = Date.parse(stamp + " UTC");
        if (!Number.isFinite(date)) return [];
        return [
          {
            date,
            rows: [
              {
                kind: lift ? "lift" : "trail",
                name,
                ...told(status),
                park,
                ...(lift && regularHours(card)),
              },
              ...(lift ? texts(card, "li") : []).map((run) => ({
                kind: "trail",
                name: tidy(run),
                open: null,
                groomed: true,
              })),
            ],
          },
        ];
      },
    );
    const latest = Math.max(...cards.map((c) => c.date));
    return {
      date: cards.length ? new Date(latest).toISOString().slice(0, 10) : null,
      rows: cards.filter((c) => c.date === latest).flatMap((c) => c.rows),
    };
  });
}

const mountainCapitalGroups = [
  {
    kind: "lift",
    rows: 'li[class*="m-lift-status-"]',
    name: "h3",
    status: mountainCapital,
    hours: ".has-m-h-small-font-size:not(.m-status)",
  },
  {
    kind: "trail",
    rows: "li.m-filter-target.m-filter-status",
    name: "h4",
    status: mountainCapital,
    groomed: ".m-filter-value-groomed",
  },
];

/** The times of today at Mt. Hood Meadows, as one text. */
const realHours = (times) =>
  Array.isArray(times)
    ? {
        hours: times
          .map((time) => `${time?.beginTime} - ${time?.endTime}`)
          .join(", "),
      }
    : undefined;

/** Minutes after midnight at Greek Peak, such as 1260, as 21:00. */
const clockOf = (minutes) =>
  /^\d+$/.test(minutes ?? "")
    ? [Math.floor(minutes / 60) % 24, minutes % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":")
    : undefined;

/** One time of Cannon or Bromley, such as 2026-12-30T16:00:00-05:00, as its day and its clock. */
const stampOf = (stamp) =>
  String(stamp)
    .match(/^(20\d\d-\d\d-\d\d)T(\d\d:\d\d)/)
    ?.slice(1) ?? [];
function stamped(open, close) {
  const [day, time] = stampOf(close);
  return between(stampOf(open)[1], time, day);
}

// The visible Cherry Peak table uses the first record in the page's Wix dataset.
// Other records on that page describe earlier days.
function cherryDate(text) {
  const data = text.match(
    /<script[^>]*id="wix-warmup-data"[^>]*>([\s\S]*?)<\/script>/i,
  )?.[1];
  if (!data) return null;
  const store = JSON.parse(data).appsWarmupData?.dataBinding?.dataStore;
  const records = store?.recordsByCollectionId?.weather_data_output;
  for (const { itemIds } of Object.values(
    store?.recordInfosByDatasetId ?? {},
  )) {
    const first = records?.[itemIds?.[0]];
    if (first) return first._updatedDate?.$date;
  }
  return null;
}
function cherryRows(text) {
  return onPage(text, (page) =>
    [...page.querySelectorAll("h2")].flatMap((heading) => {
      const title = tidy(heading.textContent);
      if (
        !/^(Lifts|Easiest Trails|More Difficult Trails|Most Difficult Trails)$/i.test(
          title,
        )
      )
        return [];
      const group = heading.closest('[data-testid="mesh-container-content"]');
      if (!group) return [];
      const kind = /^lifts$/i.test(title) ? "lift" : "trail";
      return [
        ...group.querySelectorAll('[data-testid="mesh-container-content"]'),
      ].flatMap((row) => {
        const cells = texts(row, "p").map(tidy);
        if (cells.length !== 3) return [];
        const [name, status, condition] = cells;
        if (
          !name ||
          !/^(?:open|closed|on hold|delayed|standby|scheduled)$/i.test(status)
        )
          return [];
        return [
          {
            kind,
            name,
            ...told(status),
            groomed: kind === "trail" && /^groomed$/i.test(condition),
          },
        ];
      });
    }),
  );
}

function marmotRows(text) {
  return onPage(text, (page) =>
    [...page.querySelectorAll(".lf-status-group")].flatMap((group) => {
      const title = tidy(group.querySelector("h2")?.textContent ?? "");
      const kind =
        title === "Lift Status"
          ? "lift"
          : /Trail Status$/.test(title)
            ? "trail"
            : null;
      if (!kind) return [];
      return [...group.querySelectorAll(".lf-status-heading")].flatMap(
        (label) => {
          const name = tidy(label.textContent);
          // Hours also say "Open", and the grooming badge uses the open icon.
          const badges = texts(
            label.parentElement,
            ".lf-status-container .lf-status-status",
          ).map(tidy);
          if (!name || !badges.length) return [];
          return [
            {
              kind,
              name,
              ...told(badges[0]),
              groomed:
                kind === "trail" && badges.some((t) => /^groomed$/i.test(t)),
            },
          ];
        },
      );
    }),
  );
}

function eagleRows(text) {
  return onPage(text, (page) =>
    [...page.querySelectorAll("table.runs-table")].flatMap((table) => {
      const heading = table.querySelector("tr.label-status-row");
      const name = tidy(heading?.querySelector(".label")?.textContent ?? "");
      if (!name) return [];
      const park = name === "Terrain Parks";
      const status = heading.querySelector(".main-status")?.textContent;
      const runs = [
        ...table.querySelectorAll("tr:not(.label-status-row)"),
      ].flatMap((row) => {
        const cells = texts(row, "td").map(tidy);
        if (cells.length !== 3 || !cells[0]) return [];
        return [
          {
            kind: "trail",
            name: cells[0],
            ...told(cells[1]),
            groomed: /^groomed$/i.test(cells[2]),
            park,
          },
        ];
      });
      return park ? runs : [{ kind: "lift", name, ...told(status) }, ...runs];
    }),
  );
}

export const sources = [
  {
    slug: "brian-head",
    aliases: { "Moon Boggle": "Moonboogle", Outskirts: "Outskirks" },
    name: "Brian Head Resort",
    url: "https://www.brianhead.com/weather-conditions-webcams/",
    groups: mountainCapitalGroups,
  },
  {
    slug: "nordic-valley",
    aliases: { Cub: "Little Cub", "Ephriam’s Revenge": "Ephraim's Revenge" },
    name: "Nordic Valley Resort",
    url: "https://www.nordicvalley.ski/nordic-valley-weather-conditions-webcams/",
    groups: mountainCapitalGroups,
  },
  {
    slug: "cherry-peak",
    aliases: { "Little Bit": "Magic Carpet", Doubtful: "Doubtfull" },
    name: "Cherry Peak Ski Area",
    url: "https://www.skicpr.com/ski-report",
    updated: cherryDate,
    read: cherryRows,
  },
  {
    slug: "eagle-point",
    aliases: { "Black Diamonds Pass": "Black Daimaonds Pass" },
    name: "Eagle Point",
    url: "https://www.eaglepointresort.com/mountain-conditions/",
    read: eagleRows,
  },
  {
    slug: "marmot-basin",
    name: "Marmot Basin",
    url: "https://www.skimarmot.com/mountain/trail-map-lift-status/",
    read: marmotRows,
  },
  {
    slug: "castle-mountain",
    aliases: {
      "Sundance (Blue) Chair": "Sundance Triple Chair",
      "Tamarack (Red) Chair": "Tamarack Chair",
      "Minus One": "Minus 1",
      "Minus Two": "Minus 2",
    },
    name: "Castle Mountain Resort",
    url: "https://www.skicastle.ca/snowreport/",
    groups: [
      {
        kind: "lift",
        rows: ".cml-lifts tbody tr",
        name: "td:nth-child(2)",
        status: "td:nth-child(3)",
      },
      {
        kind: "trail",
        rows: ".cml-trails tbody tr",
        name: "td:nth-child(2)",
        status: "td:nth-child(3)",
        groomed: 'td:nth-child(4) img[src$="/D-D.svg"]',
      },
    ],
  },

  {
    slug: "red-river",
    name: "Red River Ski Area",
    url: "https://www.redriverskiarea.com/winter/winter-mountain/snow-report/",
    ...widget,
    groups: widget.groups.map((group) =>
      group.kind === "trail" ? { ...group, park: /^Pot O[’'] Gold$/i } : group,
    ),
    notes: undefined,
    aliases: {
      "Copper Toll Road": "Copper Toll Rd.",
      "Toni’s Twist": "Tony's Twist",
      "Whoop De Doo Haven": "Whoop Dee Do Haven",
    },
  },
  {
    slug: "pajarito-mountain",
    name: "Pajarito Mountain",
    url: "https://www.pajarito.ski/weather-conditions-webcams/lifts-and-trails/",
    groups: mountainCapitalGroups,
  },
  {
    slug: "sipapu",
    name: "Sipapu Ski and Summer Resort",
    url: "https://www.sipapu.ski/snow-report/",
    aliases: {
      "Lift 5": "Jackalope",
      "Ski School Magic Carpet": "Magic Carpet",
      "Jimbo Gully": "Jimbo Gulley",
      "Thunder Bunny": "Thinder Bunny",
    },
    groups: mountainCapitalGroups,
  },
  {
    slug: "sandia-peak",
    name: "Sandia Peak Ski Area",
    url: "https://sandia.ski/snow-report/",
    aliases: { "Double Eagle 2": "Double Eagle II" },
    updated: /Observed (\w+ \d+)/,
    oldest: 0,
    groups: ["lift", "trail"].map((kind) => ({
      kind,
      rows: ".sf-view-" + kind + "s tr[data-status]",
      name: "th",
      status: attribute("[data-status]", "data-status"),
      groomed: kind === "trail" ? /· Groomed/i : undefined,
    })),
    snow: { base: "Base depth", fresh: "24-hour snow" },
  },
  {
    slug: "sunlight-mountain",
    name: "Sunlight Mountain Resort",
    url: "https://sunlightmtn.com/explore/mountain-status/",
    groups: [
      {
        kind: "lift",
        rows: ".elementor-shortcode li:has(.condens_lgt)",
        name: ".condens_lgt",
        status: ".condens_bld",
      },
      {
        kind: "trail",
        rows: "li:has(.trl_nm)",
        name: ".trl_nm",
        park: /^Sherick Park$/i,
        clean: /\s*\((?:[A-Z_]*GROOMED|UNDEF)\)$/,
        status: ".trl_opn",
        groomed: /\(MORNING_GROOMED\)/,
      },
    ],
  },
  {
    slug: "powderhorn",
    name: "Powderhorn",
    url: "https://www.powderhorn.com/conditions/",
    updated: /Updated (\w+ \d+, 20\d\d)/,
    groups: [
      {
        kind: "lift",
        rows: ".pgri-clist--lifts .pgri-clist__row",
        name: ".pgri-clist__name",
        status: suffix("pgri-clist__pill--"),
      },
      {
        kind: "trail",
        rows: ".pgri-groom__run",
        name: ".pgri-groom__name",
        park: /\bpark$/i,
        clean: /^[●■◆]+\s*/,
        status: suffix("pgri-groom__status--"),
      },
    ],
  },
  {
    slug: "lookout-pass",
    name: "Lookout Pass",
    url: "https://skilookout.com/snow-report/",
    updated: /Last updated:\s*(\w+ \d+, 20\d\d)/i,
    groups: [
      {
        kind: "lift",
        rows: ".powderwatch-lift .lift-header",
        name: "h4",
        clean: /^Chair \d+:\s*/i,
        status: ".lift-status",
      },
      {
        kind: "trail",
        rows: ".slopes-table .slope-row",
        name: ".trail-name",
        status: ".status-badge",
        park: /\bpark$/i,
        groomed: ".groomed-badge.yes",
      },
    ],
    // Chair numbers on the snow report identify the corresponding OSM lifts.
    aliases: {
      "Timberwolf Triple": "Timber Wolf Chair 2",
      "Northstar Double": "North Star Chair 3",
      "Success Triple": "Chair 4",
    },
  },
  {
    slug: "grand-targhee",
    aliases: {
      "North Pole Terrain Park": "North Pole",
      "Screaming Cheetah": "Screaming Cheatah",
      "Crazy Horse Woods": "Croazy Horse Woods",
      "Instructor Chute": "Instructor's Chute",
      "Lost Groomers": "Lost Groomer",
      "Chief Joseph Bowl": "Chief Joe Bowl",
    },
    name: "Grand Targhee Resort",
    url: "https://www.grandtarghee.com/mountain/reports-hours/lifts-trails-report",
    groups: [
      {
        kind: "lift",
        rows: ".lifts-trails .node--type-lift.season-winter",
        name: ".title button",
        status: ".status",
        hours: ".field--name-field-hours",
      },
      {
        kind: "trail",
        // Downhill runs are grouped by lift. Mary's hike-to terrain has its own zone.
        rows: ".lifts-trails .accordion-content .node--type-trail.season-winter, .lifts-trails .node--type-trail.zone-79.season-winter",
        name: ".title",
        clean: /^(?:Beginner|Intermediate|Advanced|Expert|Terrain Park)\s+/i,
        status: ".status",
        groomed: /\bGroomed \((?:AM|PM)\)\s+(?:Open|Closed)$/i,
        park: /terrain park$/i,
      },
    ],
  },
  {
    slug: "arapahoe-basin",
    name: "Arapahoe Basin",
    page: "https://www.arapahoebasin.com/snow-report/",
    ...sharedPowder("Arapahoe Basin"),
    aliases: {
      "Pika Place Carpet": "Pika Place",
      "West Gully": "West Gullly",
      "North Fork": "Noth Fork",
      "Bailey Bros.": "Bailey Brothers",
      "4th Alley (West Alley)": "4th Alley",
      "1st Alley - David's Run": "David's Run",
      "SG 1": "Steep Gully 1",
      "SG 2": "Steep Gully 2",
      "SG 3": "Steep Gully 3",
      "SG 4": "Steep Gully 4",
      "SG 5": "Steep Gully 5",
    },
  },
  forAgents("eldora", "eldora", "Eldora", "eldora.com", {
    page: "https://www.eldora.com/the-mountain/current-conditions/trail-lift-status/",
    exclude: (row) =>
      ["Nordic", "Uphill"].includes(row.Sector) ||
      /school only|race (?:team )?training|lessons only/i.test(
        [row.Hours, row["Additional Notes"]].join(" "),
      ),
    aliases: { Sunkid: "Sun Kid", "4 O'Clock": "Four O'Clock Trail" },
  }),
  {
    slug: "purgatory",
    name: "Purgatory Resort",
    url: "https://www.purgatory.ski/mountain/weather-conditions-webcams/",
    groups: [
      ...mountainCapitalGroups,
      {
        kind: "trail",
        park: true,
        rows: 'li[class*="m-terrain-status-"]',
        name: "h3",
        status: mountainCapital,
      },
    ],
    aliases: {
      "666 (formerly No Mercy)": "666",
      "Purgatory Express #1": "Purgatory Village Express #1",
      "Engineer Double #2": "Engineer Lift #2",
      "Twilight Double #4": "Twilight Lift #4",
      "Grizzly Double #5": "Grizzly Lift #5",
      "Needles Triple #6": "Needles Lift #6",
      "Graduate Triple #7": "Graduate Lift #7",
      "Columbine Triple #9": "Columbine Lift #9",
    },
  },
  {
    slug: "monarch-mountain",
    name: "Monarch Mountain",
    url: "https://skimonarch.com/conditions/",
    updated: /Last Updated:\s*(\w+ \d{1,2}, 20\d\d)/i,
    groups: [
      table(".lifts-table tbody tr", "lift", 1, 2),
      ...[true, false].map((park) => {
        const symbol = '[data-label="Difficulty"] ellipse[fill="#FF9800"]';
        return {
          kind: "trail",
          rows:
            ".trails-table tbody tr" +
            (park ? ":has(" + symbol + ")" : ":not(:has(" + symbol + "))"),
          name: '[data-label="Trail"]',
          status: '[data-label="Status"]',
          groomed: '[data-label="Groomed"] circle[fill="#48A75E"]',
          park,
        };
      }),
    ],
  },
  rockies("fernie", "Fernie Alpine Resort", "skifernie.com", {
    "Mighty Moose Platter": "Mighty Moose",
  }),
  rockies("kimberley", "Kimberley Alpine Resort", "skikimberley.com"),
  rockies("kicking-horse", "Kicking Horse Resort", "kickinghorseresort.com", {
    "T2 North": "T2 North Ridge",
    "Jelly Bean Surface Lift": "Jelly Bean",
    // The report divides these ridges into faces. None has its own map feature.
    "T1 South": null,
    "T1 North": null,
    "CPR Ridge S.": null,
    "CPR Ridge N.": null,
    "Redempt. Rid. S.": null,
    "Redempt. Rid. N.": null,
    "Middle Ridge S.": null,
    "Middle Ridge N.": null,
    // Ozone is mapped only as a peak. White Wall has no mapped run.
    Ozone: null,
    "White Wall": null,
  }),
  rockies(
    "nakiska",
    "Nakiska",
    "skinakiska.com",
    {},
    {
      runs: "https://skinakiska.com/conditions/open-runs-report/",
      grooming: "https://skinakiska.com/conditions/grooming-report/",
    },
  ),
  {
    slug: "mt-norquay",
    name: "Mt Norquay",
    url: "https://banffnorquay.com/conditions/",
    updated: /Conditions update for (.{0,40})/i,
    // Each lift is a heading, with the rows of its runs below it. The name of a
    // run, its status and its grooming are separate elements in that order.
    read: (text) =>
      onPage(text, (page) => {
        const rows = [];
        for (const e of page.querySelectorAll(
          ".jet-toggle__label-text, .conditions-run-name, .run-status, .run-groomed",
        )) {
          const row = rows.at(-1);
          if (e.matches(".jet-toggle__label-text")) {
            const status = e.querySelector(".lift-status")?.textContent ?? "";
            const name = tidy(e.textContent.replace(status, ""));
            rows.push({ kind: "lift", name, ...told(status) });
          } else if (e.matches(".conditions-run-name"))
            rows.push({
              kind: "trail",
              name: tidy(e.textContent),
              open: null,
              groomed: false,
            });
          else if (row?.kind !== "trail") continue;
          else if (e.matches(".run-status"))
            Object.assign(row, told(suffix("status-")(e)));
          else row.groomed = e.matches(".groomed-groomed");
        }
        return rows;
      }),
    snow: {
      base: "Snow Base - Lower Mountain",
      max: "Snow Base - Upper Mountain",
      fresh: "Last 24 Hours",
      before: ["fresh"],
    },
    aliases: {
      "Tube Park": null,
      "Mystic Chair": "Mystic Express",
      "Artillery Chutes": "Artillery Chute",
      "Goat Chutes": "Goat Chute",
      // One name on the map covers both parts, so they must agree.
      "Abracadabra pitch": "Abracadabra",
      "Abracadabra lower": "Abracadabra",
    },
  },
  {
    slug: "whitefish",
    name: "Whitefish Mountain Resort",
    url: "https://skiwhitefish.com/snowreport/",
    updated: /Snow Reporter:(.{0,80})/i,
    groups: [
      {
        kind: "lift",
        rows: ".wmr-lift-section",
        name: ".wmr-accordion-header span",
        status: ".wmr-lift-status-img",
      },
      {
        kind: "trail",
        rows: ".wmr-lift-section .wmr-run-row",
        name: ".wmr-run-name",
        status: ".wmr-status-img",
        groomed: ".wmr-col-groomed",
        park: /\bPark$/,
      },
    ],
    snow: { base: "Settled Base", fresh: "Past 24 Hours" },
    aliases: {
      "Bigfoot T-Bar 2": "Bigfoot T-Bar",
      "Bench Runs": "Bench Run",
      "Depot Terrain Park": "The Depot",
      "2nd Street Park": "2nd Street",
    },
  },
  {
    slug: "bridger-bowl",
    name: "Bridger Bowl",
    url: "https://bridgerbowl.com/weather",
    updated: /Last updated (.{0,50})/i,
    groups: [
      {
        kind: "lift",
        rows: "#lift-status + ul > li",
        name: ".font-bold",
        status: "span:last-child",
      },
    ],
    snow: { base: "Base Depth" },
  },
  {
    slug: "discovery",
    name: "Discovery Ski Area",
    // robots.txt asks for 30 seconds between requests, so a visit reads one page.
    url: "https://www.skidiscovery.com/trail-report/",
    updated: /UPDATED:\s*(.{0,40})/,
    read: (text) =>
      onPage(text, (page) => [
        // A heading holds one or two lifts, such as "EASY TRIPLE CHAIR - OPEN",
        // with hard spaces between them. "OPEN FRIDAY" is a plan.
        ...[...page.querySelectorAll("#section1 h4")]
          .flatMap((heading) => heading.textContent.split("\u00a0"))
          .flatMap((part) => {
            const [, name, status] = tidy(part).match(/^(.+?) - (.+)$/) ?? [];
            return name ? { kind: "lift", name, ...told(status) } : [];
          }),
        ...[...page.querySelectorAll("#section1 tr")].flatMap((row) => {
          const [, name, status, condition] = row.querySelectorAll("td");
          if (!condition || row.querySelector("h5")) return [];
          return {
            kind: "trail",
            name: tidy(name.textContent),
            ...told(status.textContent),
            groomed: /^groomed$/i.test(tidy(condition.textContent)),
          };
        }),
      ]),
    aliases: {
      "Jubliee Triple Chair": "Jubilee",
      "Tap'er Lite": "Tap Lite",
      "Catch-A-Wave": "Catchwave",
      Russell: "Russel",
    },
  },
  {
    slug: "panorama",
    aliases: { "Campbell's Canyon": "Cambell's Canyon" },
    name: "Panorama Mountain Resort",
    url: "https://www.panoramaresort.com/panorama-today/daily-snow-report",
    updated: /Last published\s+\d+:\d+\s*[ap]m\s+(\d+\s+\w+,?\s+20\d\d)/i,
    read(text) {
      return onPage(text, (page) =>
        [...page.querySelectorAll("#lifts-info tr, #trails-info tr")].flatMap(
          (row) => {
            const name = row.querySelector("td")?.textContent,
              status = row.querySelector(".label")?.textContent,
              isLift = !!row.closest("#lifts-info"),
              hours = isLift && row.querySelector(cell(3))?.textContent;
            if (!name || !status || /Snowcat/i.test(name)) return [];
            return {
              kind: isLift ? "lift" : "trail",
              name: tidy(name),
              // A run with a race on it is closed to everybody else.
              ...told(/race in progress/i.test(status) ? "closed" : status),
              groomed: !!row.querySelector(".groomed-icon"),
              ...(hours && { hours: tidy(hours) }),
            };
          },
        ),
      );
    },
  },
  {
    slug: "silver-star",
    aliases: {
      "Home Run Tee Bar": "Home Run Tee",
      "Cloud 9": "Cloud Nine",
      "Russty Whistle": "Rusty Whistle",
      "Spruce Meadow": "Spruce Meadows",
    },
    name: "Silver Star Mountain Resort",
    page: "https://www.skisilverstar.com/the-mountain/weather-conditions/lift-trail-status/",
    url: "https://api.skisilverstar.com/api/v1/dor/lift-trail-report",
    // The public site reads this JSON directly. The API robots URL redirects to the homepage.
    invited: true,
    updated(text) {
      const { lift, trail } = silverStarAlpine(text);
      const latest = Math.max(
        ...[...lift, ...trail].map((row) => Number(row.updated) || 0),
      );
      return latest
        ? localDate(new Date(latest * 1000), "America/Vancouver")
        : null;
    },
    read(text) {
      const { lift, trail } = silverStarAlpine(text);
      return [
        ...lift.map((l) => ({
          kind: "lift",
          name: l.name,
          ...told(l.status),
          ...(typeof l.hours === "string" && { hours: tidy(l.hours) }),
        })),
        ...trail.map((t) => ({
          kind: "trail",
          name: t.name,
          ...told(t.status),
          groomed: /^groomed_/.test(t.groom_status),
        })),
      ];
    },
  },
  {
    slug: "big-white",
    aliases: {
      "Snow Ghost Express 6 Pack": "Snow Ghost Express",
      "Lower Gem Lift": "Lower Gem Lift Line",
      "Upper Gem Lift": "Upper Gem Lift Line",
    },
    name: "Big White Ski Resort",
    url: "https://www.bigwhite.com/mountain-conditions/lift-status-hours",
    also: { trails: "https://www.bigwhite.com/grooming-report" },
    updated: bigWhiteDate,
    read(text, { trails }) {
      const lifts = readStatus(text, {
        groups: [
          {
            kind: "lift",
            rows: ".panel .open_icon, .panel .closed_icon",
            name: "strong",
            clean: /\s*\(free access\)/i,
            open: ".open_icon",
            closed: ".closed_icon",
            // They stand between the name and the status, without a tag.
            hours: ownText,
          },
        ],
      }).filter((l) => !/tube park|beginner area lifts/i.test(l.name));
      if (
        !trails ||
        !bigWhiteDate(text) ||
        bigWhiteDate(text) !== bigWhiteDate(trails)
      )
        return lifts;
      const runs = onPage(trails, (page) =>
        [...page.querySelectorAll(".run-line")].flatMap((row) => {
          const title = row.querySelector(".run-name"),
            label = row
              .querySelector(
                'img[alt="Open"],img[alt="Open and Groomed"],img[alt="Closed"]',
              )
              ?.getAttribute("alt");
          if (!title || !label) return [];
          for (const note of title.querySelectorAll("div")) note.remove();
          return {
            kind: "trail",
            name: tidy(title.textContent),
            ...told(label),
            groomed: label === "Open and Groomed",
          };
        }),
      );
      return lifts.concat(runs);
    },
  },
  {
    slug: "hudson-bay-mountain",
    name: "Hudson Bay Mountain",
    url: "https://www.hudsonbaymountain.com/snowreport",
    updated: (text) => hudsonBay(text).date,
    read: (text) => hudsonBay(text).rows,
    snow: { base: "Alpine Base Depth", unit: "cm" },
  },
  {
    slug: "powder-king",
    name: "Powder King Mountain Resort",
    url: "https://www.powderking.com/mountain/ski-report",
    updated: (text) =>
      plainText(text).match(/LAST UPDATED:\s*(.{1,55}?\b20\d\d)/i)?.[1],
    aliases: {
      "Chair Lift": "Powder King Triple Chair",
      "T-Bar": "Alpine",
      "Jim's Way": "Jim's Way (T-Bar Connector)",
      "Octopus's Garden": "Octopus's Garden (Snow-cross)",
      "Lower Abbey": "Lower Abbey Road",
    },
    read: (text) =>
      onPage(text, (page) => {
        const lifts = texts(page, "p,h3").flatMap((line) => {
          const [, name, status] =
            tidy(line).match(
              /^(chair lift|t\s*-\s*bar|handle tow)(?: \([^)]+\))?\s*-\s*(.+)$/i,
            ) ?? [];
          return name ? [{ kind: "lift", name, ...told(status) }] : [];
        });
        const runs = [...page.querySelectorAll("tr")].flatMap((row) => {
          const [, label, result, extra] = row.querySelectorAll("td");
          if (!result || extra) return [];
          const name = tidy(label.textContent).match(/^\d+\s+(.+)$/)?.[1];
          if (!name) return [];
          const parts = texts(result, "p")
            .map((p) => tidy(p).match(/^(Upper|Lower):\s*(.*)$/i))
            .filter(Boolean);
          if (parts.length)
            return parts.map(([, section, status]) => ({
              kind: "trail",
              name: section + " " + name,
              ...told(status),
            }));
          return [{ kind: "trail", name, ...told(result.textContent) }];
        });
        return lifts.concat(runs);
      }),
  },
  {
    slug: "troll-resort",
    name: "Troll Resort",
    url: "https://www.trollresort.com/",
    updated: (text) =>
      plainText(text).match(
        /Morning Report\s+((?:\w+day\s+)?[a-z]+\s+\d{1,2}(?:,? 20\d\d)?)/i,
      )?.[1],
    read: (text) =>
      onPage(text, (page) =>
        texts(page, "p").flatMap((line) => {
          const [, names, park, status] =
            tidy(line).match(
              /^(?:([a-z +]+?) lifts?|(terrain park)):\s*(.+)$/i,
            ) ?? [];
          if (park)
            return [{ kind: "trail", name: park, park: true, ...told(status) }];
          return names
            ? names
                .split(/\s*\+\s*/)
                .map((name) => ({ kind: "lift", name, ...told(status) }))
            : [];
        }),
      ),
    snow: { base: "Total Base", fresh: "Last 24 hours", unit: "cm" },
  },
  {
    slug: "sasquatch",
    name: "Sasquatch Mountain Resort",
    url: "https://sasquatchmountain.ca/wp-json/custom/v1/lifts",
    page: "https://sasquatchmountain.ca/snow-report/",
    updated: (text) => JSON.parse(text).status_updated,
    aliases: {
      "Yeti Chair": "Yeti Cruiser Quad",
      "Whistle Punk Chair": "Whistlepunk Double",
      "JJ's": "J.J's",
      Undercut: "Undercut Road",
      "Molly Hogan": "Molly Hogan's",
    },
    read: (text) =>
      JSON.parse(text).lifts.flatMap((lift) => [
        {
          kind: "lift",
          name: lift.lift_name,
          ...told(lift.lift_status),
          ...between(lift.open_time, lift.close_time),
        },
        ...(lift.runs ?? []).map((run) => ({
          kind: "trail",
          name: run.run_name.replace(/^[🟢🟦◆♦️\s]+/u, ""),
          ...told(run.run_status),
          groomed: run.groomed === true,
          park: /terrain park$/i.test(run.run_name),
        })),
      ]),
  },
  {
    slug: "revelstoke",
    name: "Revelstoke Mountain Resort",
    url: "https://www.revelstokemountainresort.com/mountain/conditions/lifts-grooming/",
    updated: (text) =>
      text.match(/lifts-runs__timestamp[^]*?(20\d\d-\d\d-\d\d)/)?.[1],
    read(text) {
      const rows = readStatus(text, {
        groups: [
          {
            kind: "lift",
            rows: ".lifts-runs__header:has(.lift-status)",
            name: "h2",
            status: revelstokeStatus("lift-status"),
          },
          {
            kind: "trail",
            rows: ".lifts-runs__table tr",
            name: ".run-name",
            status: revelstokeStatus("run-status"),
            groomed: ".run-status--groomed",
          },
        ],
      });
      // Each elevation band reports independently. An uncertain or conflicting
      // section cannot establish an opening or grooming of the entire run.
      const runs = Map.groupBy(
        rows.filter((r) => r.kind === "trail"),
        (r) => r.name,
      );
      return [
        ...rows.filter((r) => r.kind === "lift"),
        ...[...runs].map(([name, bands]) => ({
          kind: "trail",
          name,
          ...joined(bands),
          groomed: bands.every((band) => band.groomed),
        })),
      ];
    },
  },

  // Cascades and Sierra Nevada
  {
    slug: "mt-hood-meadows",
    name: "Mt. Hood Meadows",
    page: "https://www.skihood.com/mountain-report",
    url: "https://www.skihood.com/api/weather/trails",
    also: { lifts: "https://www.skihood.com/api/weather/poi?include=Lifts" },
    aliases: {
      "Mt. Hood Express": "Mount Hood Express",
      "Super Pipe": "Superpipe",
      "Accordian Bowl": "Accordion Bowl",
      "1 1/2 Bowl": "1½ Bowl",
      "Texas Trail": "Texas Trails",
      "Wee Bee Gee Bee": "Wee Gee Bee Gee",
      "Heather Runout": "Heather Canyon Runout",
    },
    read(text, extra) {
      const rows = (report, key) =>
        report
          ? JSON.parse(report).data.flatMap((group) => group[key] ?? [])
          : [];
      return [
        ...rows(extra.lifts, "lifts").map((lift) => ({
          kind: "lift",
          name: tidy(lift.name),
          ...told(lift.openingStatus),
          ...realHours(lift.openingTimesReal),
        })),
        ...rows(text, "trails")
          .filter((t) => t.trailType === "DOWNHILL_SKIING")
          .map((t) => ({
            kind: "trail",
            name: tidy(t.name),
            ...told(t.openingStatus),
            groomed: t.groomingStatus === "GROOMED",
            ...(t.trailLevel === "TERRAIN_PARKS" && { park: true }),
          })),
      ];
    },
  },
  {
    slug: "timberline-lodge",
    name: "Timberline Lodge",
    url: "https://timberlinelodge.com/conditions/",
    aliases: { "Wingle's Wiggle": "Wingel's Wiggle" },
    read: (text) =>
      onPage(text, (page) =>
        [...page.querySelectorAll("table")].flatMap((table) => {
          const title = tidy(table.querySelector("th")?.textContent ?? "");
          if (!["Lifts", "Terrain Parks", "Trail"].includes(title)) return [];
          return [...table.querySelectorAll("tbody tr")].flatMap((row) => {
            row.querySelector("td small")?.remove();
            // The table of lifts has its hours in the last column.
            const [name, status, grooming, comment] = texts(row, "td").map(
              tidy,
            );
            if (!name || name === "Palmer Snowcat") return [];
            // The grooming table gives closures in comments. A pass by a groomer cannot open a run.
            if (title === "Trail") {
              const park = /^terrain park$/i.test(status);
              return {
                kind: "trail",
                name: park ? name.replace(/ Terrain Park$/i, "") : name,
                ...(park && { park: true }),
                ...told(/^(?:open|closed)$/i.test(comment) ? comment : null),
                groomed: /^(AM|PM|Groomed)$/i.test(grooming),
              };
            }
            return {
              kind: title === "Lifts" ? "lift" : "trail",
              name,
              ...told(status),
              ...(title === "Terrain Parks" && { park: true }),
              ...(title === "Lifts" && comment && { hours: comment }),
            };
          });
        }),
      ),
  },
  {
    slug: "sugar-bowl",
    name: "Sugar Bowl Resort",
    url: "https://www.sugarbowl.com/conditions_report",
    read: (text) =>
      onPage(text, (page) => {
        const lifts = [...page.querySelectorAll(".lift_status_top")].flatMap(
          (row) => {
            const name = row.querySelector(".fw_semi_bold"),
              status = row.querySelector('[data-update-id$="_status_text"]'),
              // The page hides hours that do not apply.
              hours = row.querySelector(
                '[data-update-id$="_hours"]:not([style*="none"])',
              );
            return name && status
              ? [
                  {
                    kind: "lift",
                    name: tidy(name.textContent),
                    ...told(status.textContent),
                    ...(hours && { hours: tidy(hours.textContent) }),
                  },
                ]
              : [];
          },
        );
        const trails = [...page.querySelectorAll(".run_info_row")].flatMap(
          (row) => {
            let name = tidy(row.querySelector(".run_name")?.textContent ?? "");
            const status = row.querySelector(".run_status span");
            if (!name || !status) return [];
            // OSM maps East Face below Disney. Lincoln has a separate run of the same name.
            if (name === "East Face") {
              const lift = row
                .closest(".lift_status_dropdown")
                ?.querySelector(".lift_status_top .fw_semi_bold");
              const chair = tidy(lift?.textContent ?? "");
              if (chair === "Mt. Lincoln Express") name = "Lincoln East Face";
              else if (chair !== "Mt. Disney Express") return [];
            }
            return {
              kind: "trail",
              name,
              ...told(status.textContent),
              ...(row.querySelector(
                '.run_difficulty_icon[data-difficulty="5"]',
              ) && { park: true }),
              groomed: /\bgroomed\b/i.test(
                row.querySelector(".run_conditions")?.textContent ?? "",
              ),
            };
          },
        );
        return [...lifts, ...trails];
      }),
    aliases: {
      Gondola: "Village Gondola",
      "Sunset Upper": "Sunset Boulevard Upper",
      "Sunset Lower": "Sunset Boulevard Lower",
      "Mt. Disney Express": "Mount Disney Express",
      "Mt. Lincoln Express": "Mount Lincoln Express",
      "Mt. Judah Express": "Mount Judah Express",
    },
  },
  {
    slug: "sierra-at-tahoe",
    name: "Sierra-at-Tahoe",
    url: "https://sierraattahoe.com/lifts-trails-grooming/",
    read: (text) =>
      onPage(text, (page) =>
        [
          ...page.querySelectorAll(
            "li.sierra_lift, li.sierra_trail, li.sierra_park_feature",
          ),
        ].flatMap((row) => {
          const park = row.matches(".sierra_park_feature"),
            name = tidy(
              row.querySelector(park ? "h2" : "h4")?.textContent ?? "",
            ).replace(/\s*\(Ski\/Ride School Only\)$/i, ""),
            [status, grooming] = texts(row, ".sierra-status-badge").map(tidy);
          if (!name || /\btubing\b/i.test(name)) return [];
          return {
            kind: row.matches(".sierra_lift") ? "lift" : "trail",
            name,
            ...told(status),
            ...(park && { park: true }),
            ...(grooming && { groomed: grooming === "Yes" }),
          };
        }),
      ),
  },
  // Vermont
  {
    slug: "smugglers-notch",
    name: "Smugglers’ Notch Resort",
    url: "https://www.smuggs.com/conditions/winter-report/",
    snow: { base: "Man-Made Snow Depth" },
    groups: [
      {
        kind: "any",
        rows: ".facility-report_item",
        name: ".facility-report_title",
        status: ".facility-report_status",
        hours: ".facility-report_schedule-collection",
        clean: /\s+open \d.*$/i,
        groomed: '[title="Groomed"]',
      },
    ],
    aliases: {
      "Gary B's NW Passage": "Gary B's Northwest Passage",
      "The Zone Terrain Park": "The Zone",
    },
  },
  {
    slug: "bolton-valley",
    name: "Bolton Valley Resort",
    url: "https://snow.boltonvalley.com/snow-report/",
    page: "https://www.boltonvalley.com/winter/trail-maps-snow-reports/snow-reports/",
    ...widget,
  },
  {
    slug: "burke",
    name: "Burke Mountain",
    url: "https://www.skiburke.com/the-mountain/weather-conditions",
    snow: { base: "Base Depth", before: true },
    groups: [
      {
        kind: "lift",
        rows: "tr.el-item",
        name: "td:first-child",
        open: '[uk-icon*="circle-check"]',
        closed: '[uk-icon*="x-square"]',
        mark: attribute("[uk-icon]", "uk-icon"),
      },
      {
        kind: "trail",
        rows: "tr.el-item",
        name: cell(2),
        clean: /\(Race Training\)$/,
        open: '[uk-icon*="circle-check"]',
        closed: '[uk-icon*="x-square"]',
        mark: attribute("[uk-icon]", "uk-icon"),
      },
    ],
    aliases: {
      "Enchanted Forest": "Enchanted Forest Glade",
    },
  },
  {
    slug: "jay-peak",
    name: "Jay Peak Resort",
    url: "https://digital.jaypeakresort.com/conditions/snow-report/snow-report/",
    page: "https://jaypeakresort.com/skiing-riding/snow-report-maps/snow-report",
    ...widget,
    updated: /Snow Report\s*(\w+day \w+ \d+)/,
    aliases: {
      "Stateside Carpet": "Stateside Moving Carpet",
      "Tramside Carpet": "Tramside Moving Carpet",
      "The Jet Lower": "Lower Jet",
    },
  },
  {
    slug: "saskadena-six",
    name: "Saskadena Six",
    url: "https://www.saskadenasix.com/winter/conditions",
    updated: /\w+day, (\w+ \d+)\w*, \d+:\d+\s*[AP]M/i,
    groups: [
      {
        kind: "any",
        rows: ".node--type-lift-trail",
        name: ".title",
        status: ".status",
        groomed: /\bGroomed/,
      },
    ],
    aliases: {
      "Conveyor Lift": "Beginner Carpet",
    },
  },
  // New Hampshire
  {
    slug: "cannon",
    name: "Cannon Mountain",
    url: "https://www.cannonmt.com/mountain-report",
    updated: /Last Updated:?\s*(.{0,60})/i,
    read(text) {
      const { data } = nextData(text);
      const lifts = data.trailsLiftsEntries.flatMap((entry) => entry.lifts),
        trails = Object.entries(data)
          .filter(([key]) => key.endsWith("TrailsFieldEntries"))
          .flatMap(([, entries]) => entries);
      return [
        ...lifts.map(({ title, liftStatus, dailyHours }) => {
          // Seven entries carry the date of today, so only equal ones are clear.
          const [first, ...others] = new Set(
            (Array.isArray(dailyHours) ? dailyHours : []).map(
              (day) => stamped(day?.open, day?.close)?.hours,
            ),
          );
          return {
            kind: "lift",
            name: title,
            ...told(liftStatus),
            ...(first && !others.length && { hours: first }),
          };
        }),
        // A run lists what is true of it. The site shows one without "open" as
        // closed, unless it waits for an inspection.
        ...trails.map(({ title, trailStatus }) => ({
          kind: "trail",
          name: title,
          ...told(
            ["open", "pendingInspection"].find((part) =>
              trailStatus.includes(part),
            ) ?? "closed",
          ),
          groomed: trailStatus.includes("groomed"),
        })),
      ];
    },
    aliases: { "Valar T-Bar": "Valar" },
  },
  {
    slug: "gunstock",
    name: "Gunstock Mountain Resort",
    url: "https://www.gunstock.com/winter/snow-report/",
    ...widget,
  },
  {
    slug: "king-pine",
    name: "King Pine Ski Area",
    url: "https://conditions.kingpine.com/conditions/snow-report/",
    page: "https://www.kingpine.com/the-mountain/snow-report/",
    ...widget,
    aliases: {
      "Cubby Carpet": "Cubby Carpet (approx.)",
    },
  },
  {
    slug: "ragged-mountain",
    name: "Ragged Mountain Resort",
    url: "https://www.raggedmountainresort.com/mountain-report-cams/",
    updated: /(\d+\/\d+\/20\d\d) \d+:\d+[ap]m/,
    ...pgri,
  },
  {
    slug: "tenney",
    name: "Tenney Mountain Resort",
    url: "https://skitenney.propapps.io/snow-report/",
    page: "https://skitenney.com/snow-report/",
    ...widget,
    // The map has JT's Slide. Nothing shows which of the two is right.
    aliases: { "JJ's Slide": null },
  },
  {
    slug: "waterville-valley",
    name: "Waterville Valley Resort",
    url: "https://features.waterville.com/propsnow",
    page: "https://www.waterville.com/snow-report-maps",
    ...widget,
    aliases: {
      "High Country": "High Country T-Bar",
    },
  },
  {
    slug: "granite-gorge",
    name: "Granite Gorge Mountain Park",
    url: "https://granitegorge.com/conditions/",
    updated: /Last Updated:?\s*(.{0,60})/i,
    groups: [
      { kind: "lift", rows: ".gg-condition-row:not([data-trail-type])" },
      { kind: "trail", rows: ".gg-condition-row[data-trail-type]" },
    ].map((group) => ({
      ...group,
      name: ".gg-condition-label",
      status: suffix("is-", ".gg-condition-pill"),
    })),
    aliases: {
      "Handle Tow (Park Ave)": "Park Ave Tow",
    },
  },
  // Maine
  {
    slug: "saddleback",
    name: "Saddleback Mountain",
    url: "https://saddlebackapi.netlify.app/.netlify/functions/getAll",
    page: "https://www.saddlebackmaine.com/mountain-report/",
    // Every status is for this minute. After hours most turn into "out of period",
    // which says nothing about the day, or "forecast", which is a plan.
    read: (text) => {
      const { lifts, trailsByName } = JSON.parse(text).data;
      return [
        ["lift", lifts],
        ["trail", trailsByName],
      ].flatMap(([kind, features]) =>
        Object.values(features).map(
          ({ name, openingStatus, groomingStatus, operatingHours }) => ({
            kind,
            name,
            ...told(openingStatus),
            groomed: groomingStatus === "GROOMED",
            ...(kind === "lift" &&
              between(operatingHours?.beginTime, operatingHours?.endTime)),
          }),
        ),
      );
    },
    snow(text) {
      const { snowTotalDepth: depth, freshSnowFallDepth24H: fresh } =
        JSON.parse(text).data.snow;
      return snowfall({
        base: centimetres(depth.value, depth.unit),
        fresh: centimetres(fresh.value, fresh.unit),
      });
    },
    notes: (text) => [plainText(JSON.parse(text).data.mountainReport ?? "")],
  },
  {
    slug: "titcomb-mountain",
    name: "Titcomb Mountain",
    url: "https://www.titcombmountain.com/the-mountain",
    read: lines("p", /^(.+?)\*?:\s*(open|closed)$/i),
    aliases: {
      Pony: "Pony Tow",
    },
  },
  {
    slug: "big-rock-mountain",
    name: "Big Rock Mountain",
    url: "https://bigrockmaine.com/mountain/trail-report/",
    snow: { base: "Base Depth", fresh: "Past 24 Hours?" },
    groups: [table("tr", "any", 2, 4)],
    aliases: {
      "Quad Chair": "Sunrise Quad",
      "Triple Chair": "Apollo Triple",
      "Surface Carpet": "Space Shuttle Carpet",
      "Wendell's Way": "Wendle's Way",
      "Family Trail Access": "Family Access",
    },
  },
  {
    slug: "big-moose-mountain",
    name: "Big Moose Mountain",
    url: "https://skibigmoose.com/trail-report-1",
    updated: /Last Updated:?\s*(.{0,60})/i,
    read: pairs('[data-aid$="_TITLE"], [data-aid$="_PRICE"]'),
    aliases: {
      "Triple Chair": "Donaher Triple",
    },
  },
  // Massachusetts and Connecticut
  {
    slug: "otis-ridge",
    name: "Otis Ridge",
    url: "https://otisridge.com/conditions/",
    snow: { base: "Base" },
    updated: /updated:?\s*(.{0,60})/i,
    groups: [table("tr", "any", 1, 2)],
  },
  {
    slug: "wachusett-mountain",
    name: "Wachusett Mountain",
    url: "https://axiom-api.wachusett.com/api/SnowReport/Status",
    page: "https://www.wachusett.com/the-mountain/your-visit/snow-report/",
    // The list holds what is open today and leaves out the rest.
    read: (text) => {
      const { Lifts, Trails } = JSON.parse(text);
      return [
        ["lift", Lifts],
        ["trail", Trails],
      ].flatMap(([kind, features]) =>
        features.map(({ Name, Status }) => ({
          kind,
          name: Name,
          ...told(Status.Open),
          groomed: !!Status.Grooming,
        })),
      );
    },
    notes: (text) => [plainText(JSON.parse(text).Report.DailyMessage ?? "")],
  },
  {
    slug: "mohawk-mountain",
    name: "Mohawk Mountain",
    url: "https://www.mohawkmtn.com/snow-report/",
    updated: /Date\s*(\w+ \d+, 20\d\d)/,
    read: (text) =>
      onPage(text, (page) =>
        ["lift", "trail"].flatMap((kind) =>
          [...page.querySelectorAll(`.${kind}.clearfix`)].map((row) => {
            const cells = [...row.querySelectorAll(".cell")].map((e) =>
              tidy(e.textContent),
            );
            const [name, , isOpen] = cells;
            return {
              kind,
              name,
              ...ticked(isOpen === "Yes", isOpen === "No", isOpen),
            };
          }),
        ),
      ),
  },
  {
    slug: "powder-ridge",
    name: "Powder Ridge Mountain Park & Resort",
    url: "https://powderridgepark.com/trail-report/",
    snow: { base: "Base Depth" },
    groups: [
      {
        kind: "any",
        rows: ".sc-rs-cardv",
        name: ".sc-rs-cardv__name",
        status: ".sc-rs-pill",
        clean:
          /^(Easiest|Easier|More difficult|Most difficult|Advanced|Expert( only)?|Intermediate|Beginner|Terrain park)/i,
      },
    ],
  },
  // New York
  {
    slug: "mount-peter",
    name: "Mount Peter",
    url: "https://mtpeter.com/snow-report",
    updated: /Report for: (\w+ \d+, 20\d\d)/,
    groups: [table("tr", "any", 1, 2)],
  },
  {
    slug: "bristol-mountain",
    name: "Bristol Mountain",
    url: "https://www.bristolmountain.com/conditions/",
    updated: /Last Updated:?\s*(.{0,60})/i,
    groups: [table(".avia-table tr", "any", 1, 2)],
  },
  {
    slug: "buffalo-ski-club",
    name: "Buffalo Ski Center",
    url: "https://www.buffaloskicenter.com/trail-conditions/",
    updated: /Today’s Date: (\w+ \d+, 20\d\d)/,
    groups: [
      {
        kind: "any",
        rows: ".ski-resort-item",
        name: ".ski-resort-name",
        status: ".ski-resort-name + *",
        clean: /^\(\d+\)/,
      },
    ],
  },
  {
    slug: "holiday-valley",
    name: "Holiday Valley",
    url: "https://www.holidayvalley.com/snow-report/",
    snow: { base: "Base", fresh: "Past 24 Hrs" },
    groups: [
      {
        kind: "any",
        rows: ".grid-item",
        status: ".status-icon",
        groomed: 'img[src*="Groomed"]',
      },
    ],
    aliases: {
      "Mardi Gras 6": "Mardi Gras Six Xpress",
      "Woodstock Lower": "Lower Woodstock",
      "Bob Sled": "Boblsed",
      "Easy Way": "EZ Way",
    },
  },
  ...["labrador", "song"].map((area) => ({
    slug: area === "song" ? "song" : "labrador-mountain",
    provider: "skicny",
    name: area === "song" ? "Song Mountain Resort" : "Labrador Mountain",
    url: `https://www.skicny.com/${area}/ski-report/`,
    updated: /Last modified: (\w+ \d+)/,
    groups: [table("tr", "any", 1, 3, { clean: /^\d+\s/ })],
  })),
  {
    slug: "royal-mountain",
    name: "Royal Mountain Ski Area",
    url: "https://www.royalmountain.com/snow-report",
    read: lines(
      "p",
      /^(.+?)\s+(open|closed)\s+(?:\w+ chair|carpet|green|blue|black|double black)/i,
    ),
  },
  {
    slug: "swain-ski-snowboard",
    name: "Swain Resort",
    url: "https://swain.com/trail-report/",
    groups: [table("tr", "any", 1, 2, { groomed: /\bgroomed/i })],
  },
  {
    slug: "west-mountain",
    name: "West Mountain",
    url: "https://westmountain.com/trail-conditions/",
    groups: [table("tr", "any", 1, 3)],
  },
  // Mid-Atlantic and South
  {
    slug: "camelback",
    name: "Camelback Mountain",
    url: "https://conditions.camelbackresort.com/conditions/snow-report/",
    page: "https://www.camelbackresort.com/snow-report-conditions",
    ...widget,
    aliases: {
      Bactrian: "Bactrain",
    },
  },
  {
    slug: "montage-mountain",
    name: "Montage Mountain Resorts",
    url: "https://www.montagemountainresorts.com/trails/",
    groups: [table("tr", "any", 2, 3)],
    aliases: {
      "Limited (Bunny)": "Limited",
      "Snake (Gladed/Natural Trail)": "Snake",
    },
  },
  {
    slug: "ski-sawmill-family",
    name: "Ski Sawmill",
    url: "https://skisawmill.com/trail-map/",
    groups: [
      {
        kind: "any",
        rows: "li:has(.trailStatus)",
        status: suffix("", ".trailStatus"),
        clean: /(open|closed)$/i,
      },
    ],
  },
  {
    slug: "spring-mountain",
    name: "Spring Mountain Adventures",
    url: "https://springmountainadventures.com/conditions/",
    // Such as "B. Fawn - Closed" and "3. Boulder - triple chairlift - Closed".
    read: lines(
      "td p",
      /^(?:\w{1,2}(?:\.|\s-)\s+)?(\S.*?)(?:\s+-\s+\w+ chairlift)?\s+-\s+(open|closed)$/i,
    ),
  },
  {
    slug: "tussey-mountain",
    name: "Tussey Mountain",
    url: "https://tusseymountain.com/mountain-stats",
    snow: { base: "Base" },
    groups: [table("tr", "any", 1, 3)],
  },
  {
    slug: "wisp",
    name: "Wisp Resort",
    url: "https://www.wispresort.com/mountain-report-cams/",
    updated: /Updated (\w+ \d+, 20\d\d)/,
    ...pgri,
    aliases: {
      "Sunset Boulevard": "Sunset Blvd.",
    },
  },
  {
    slug: "canaan-valley",
    name: "Canaan Valley Resort",
    url: "https://www.canaanresort.com/trail-report",
    updated: /Last Updated:?\s*(.{0,60})/i,
    groups: [
      { kind: "lift", rows: "li", name: ".name", status: ".status" },
      table("tr", "trail", 1, 2),
    ],
  },
  {
    slug: "timberline-mountain",
    name: "Timberline Mountain",
    url: "https://timberlinemountain.com/snow-report/",
    updated: /Snow Report for (\w+ \d+)/,
    ...slopeAccess,
  },
  {
    slug: "wintergreen",
    name: "Wintergreen Resort",
    url: "https://www.wintergreenresort.com/mountain-report-cams/",
    updated: /Updated (\w+ \d+, 20\d\d)/,
    ...pgri,
  },
  {
    slug: "appalachian-mountain",
    name: "Appalachian Ski Mountain",
    url: "https://appskimtn.com/slope-report",
    snow: { base: "Base Depth" },
    updated: /Last Updated:?\s*(.{0,60})/i,
    groups: [
      {
        kind: "trail",
        rows: "li:has(.slope-report__status-icon)",
        name: ".slope-report__status-title",
        status: ".slope-report__status-status",
      },
      {
        kind: "lift",
        rows: "li:not(:has(.slope-report__status-icon))",
        name: ".slope-report__status-title",
        status: ".slope-report__status-status",
      },
    ],
  },
  {
    slug: "beech",
    name: "Beech Mountain Resort",
    url: "https://www.beechmountainresort.com/mountain/winter-trail-map/",
    // Lifts have a number and their hours. Runs have a mark for day and night.
    read: (text) =>
      onPage(text, (page) =>
        [...page.querySelectorAll("tr")].flatMap((row) => {
          const [name, day] = [...row.querySelectorAll("td")];
          if (!name) return [];
          const title = tidy(name.textContent),
            [, number] = title.match(/^(\d+) - /) ?? [];
          if (number)
            return {
              kind: "lift",
              name: "Lift " + number,
              ...ticked(/\d[AP]M/i.test(title), /closed$/i.test(title)),
              hours: name.querySelector(".scheduled-time")?.textContent,
            };
          return {
            kind: "trail",
            name: title,
            ...ticked(
              !!day?.querySelector(".fa-check-square"),
              !!day?.querySelector(".fa-times, .fa-window-close"),
              day?.querySelector("[class*='fa-']")?.className,
            ),
          };
        }),
      ),
  },
  {
    slug: "cataloochee",
    name: "Cataloochee Ski Area",
    url: "https://cataloochee.com/the-mountain/snow-report/",
    snow: { base: "Base", before: true },
    updated: /Updated: (\d+\/\d+\/20\d\d)/,
    groups: ["lift", "trail"].map((kind) => ({
      ...table(`.${kind}s-table tr`, kind, 1, 2),
      // Runs end in their length and lifts in their type.
      clean: /\s+(?:\d+'|\(.*\))$/,
    })),
  },
  {
    slug: "hatley-pointe",
    name: "Hatley Pointe",
    url: "https://hatleypointe.propapps.io/snow-report/",
    page: "https://hatleypointe.com/slope-report/",
    ...widget,
    aliases: {
      "Summit Lift": "Quad Lift",
    },
  },
  // Québec
  {
    slug: "belle-neige",
    name: "Belle Neige",
    url: "https://belleneige.com/ski-et-planche/conditions/",
    snow: { fresh: "24H", unit: "cm" },
    updated: /mises à jour:\s*(.{0,20})/,
    dayFirst: true,
    read: pairs(".mfn-list-desc, .title", /\s*\(.*\)$/),
  },
  {
    slug: "camp-fortune",
    name: "Camp Fortune",
    url: "https://campfortune.com/fr/conditions/",
    updated: /Mis à jour le (.{0,40})/,
    groups: [
      {
        kind: "any",
        rows: ".cf26-run",
        name: ".cf26-run__name",
        status: suffix("cf26-chip--"),
      },
    ],
  },
  {
    slug: "centre-de-ski-le-relais",
    name: "Le Relais",
    url: "https://www.skirelais.com/hiver/pistes-conditions-de-neige/",
    snow: { fresh: "24h", unit: "cm" },
    updated: /Conditions de neige\s*(\d+ \S+ 20\d\d)/,
    groups: [
      {
        kind: "any",
        rows: "tr[data-type]",
        name: cell(2),
        status: cell(3),
        clean: /\s*\(Parc.*\)$/,
      },
    ],
  },
  {
    slug: "le-massif",
    name: "Le Massif de Charlevoix",
    url: "https://www.lemassif.com/fr/montagne/hiver/remontees-pistes-et-damage",
    groups: ["lift", "trail"].map((kind) => ({
      kind,
      rows: ".node--type-" + kind,
      name: ".title .m-t-0",
      status: ".status",
      groomed: '.condition-icon[title="Damée"]',
      clean: /\s*\(sous-bois\)$/i,
    })),
  },
  {
    slug: "petit-chamonix",
    name: "Petit Chamonix",
    url: "https://petitchamonix.com/2026/conditions-des-pentes/",
    snow: { base: "Profondeur de la base" },
    updated: /MISE À JOUR LE : (\S+)/,
    groups: [
      {
        kind: "trail",
        rows: "tr",
        name: ".nom",
        open: ".jour.ok",
        closed: ".jour.not-ok",
        mark: attribute(".jour", "class"),
      },
    ],
  },
  {
    slug: "mont-adstock",
    name: "Mont Adstock",
    url: "https://montadstock.ca/cartes-des-sentiers-et-conditions/",
    read: marks(
      ".elementor-heading-title",
      'img[src*="OUVERT-PETITE"]',
      'img[src*="FERME-PETITE"]',
    ),
  },
  {
    slug: "mont-cascades-ski",
    name: "Mont Cascades",
    url: "https://montcascades.ca/ski/the-mountain/todays-report/",
    groups: [
      {
        kind: "any",
        rows: "tr[data-open-day]",
        name: ".name",
        open: '[data-open-day="true"]',
        closed: '[data-open-day="false"]',
        mark: attribute("[data-open-day]", "data-open-day"),
        groomed: '[data-groomed="true"]',
      },
    ],
  },
  {
    slug: "mont-grand-fonds",
    name: "Mont Grand-Fonds",
    url: "https://montgrandfonds.com/fr/live",
    snow: { fresh: "Neige 24h", unit: "cm" },
    updated: /Conditions pour le (.{0,40})/,
    groups: [
      {
        kind: "any",
        rows: ".mgf_liveInfo_item:has(.mgf_opening)",
        name: ".mgf_liveInfo_name",
        status: suffix("mgf_opening-"),
        clean: /^\d+[A-Z]?\s/,
      },
    ],
    aliases: {
      "T-bar pente école": "T-bar école",
      "Télésiège quadruple": "Quad fixe",
    },
  },
  {
    slug: "mont-lac-vert",
    name: "Mont Lac-Vert",
    url: "https://www.montlacvert.com/fr/",
    groups: [table("tr", "any", 1, 3)],
  },
  {
    slug: "mont-orford",
    name: "Mont-Orford",
    url: "https://montorford.com/fr-ca/hiver/conditions-ski/",
    updated: /(\d+ \S+ 20\d\d)/,
    groups: [
      {
        kind: "any",
        // A mountain is an item too, around those of its lifts.
        rows: "li.item:not(.domain)",
        name: ".title .name",
        status: attribute(".status[data-tippy]", "data-tippy"),
        hours: ".hours",
      },
    ],
    aliases: {
      "Télécabine hybride": "3-Gondole Hybride",
      "Quad Giroux Est": "1-Quad Giroux Est",
      "Quad Giroux Nord": "2-Quad Giroux Nord",
      Rapido: "4-Triple Rapido",
      "Alfred-Desrochers": "5-Quad Alfred D.",
      "Jean-d'Avignon": "Jean-Davignon",
    },
  },
  {
    slug: "mont-rigaud",
    name: "Mont Rigaud",
    url: "https://montrigaud.com/conditions/",
    snow: { fresh: "24h", unit: "cm" },
    groups: [
      {
        kind: "any",
        rows: ".piste-item",
        name: "p",
        status:
          ".entete-piste > :nth-child(2) p, .entete-piste > :nth-child(3) p",
      },
    ],
    aliases: {
      Doppelmayr: "B · Doppelmayr",
    },
  },
  {
    slug: "mont-ste-marie",
    name: "Mont Ste-Marie",
    url: "https://montstemarie.com/pages/conditions",
    snow: { fresh: "New Snow \\(24hrs\\)", unit: "cm" },
    groups: [table("tr", "any", 2, 3)],
  },
  {
    slug: "parc-du-mont-saint-mathieu",
    name: "Parc du Mont-Saint-Mathieu",
    url: "https://montstmathieu.com/conditions/",
    updated: /Mis à jour le : (\S+)/,
    // Rows of today's list share one class. The lists after it are for later.
    read: (text) =>
      onPage(text, (page) => {
        const rows = [...page.querySelectorAll('[class*="subcontainer_main"]')];
        return rows
          .filter((row) => row.className === rows[0].className)
          .map((row) => ({
            kind: "lift",
            name: tidy(row.querySelector("h6").textContent),
            ...ticked(
              !!row.querySelector(".services_status_icon_available"),
              !!row.querySelector(".services_status_icon_unavailable"),
              suffix("services_status_icon_")(row),
            ),
          }))
          .filter((row) => /^(télé|tapis)/i.test(row.name));
      }),
  },
  {
    slug: "ski-montcalm",
    name: "Ski Montcalm",
    url: "https://skimontcalm.com/conditions-en-montagne/",
    snow: { fresh: "Dernier 24h", unit: "cm" },
    groups: [
      {
        kind: "any",
        rows: ".rowDonnees",
        name: [".pistenumero", ".pistetitre"],
        status: ".pisteouverture.jour > .ouvert, .pisteouverture.jour > .ferme",
      },
    ],
  },
  ...[
    ["sommet-saint-sauveur", "Sommet Saint-Sauveur"],
    [
      "ski-mont-gabriel",
      "Sommet Gabriel",
      {
        "D-Jacques Lavoie": "Jacques Lavoie",
        "E-Denis Forget": "Denis Forget",
      },
    ],
    ["ski-morin-heights", "Sommet Morin Heights"],
    ["sommet-olympia", "Sommet Olympia"],
    ["sommet-edelweiss", "Sommet Edelweiss"],
  ].map(([slug, name, aliases]) => ({
    slug,
    provider: "les-sommets",
    name,
    aliases,
    url: "https://www.sommets.com/fr/quoi-faire/ski-et-planche/conditions-des-pistes/",
    // One page holds a list for each mountain, twice.
    read: (text) =>
      onPage(text, (page) => {
        const list = [...page.querySelectorAll("[data-summary]")].find(
          (element) =>
            JSON.parse(element.getAttribute("data-summary")).Name === name,
        );
        return ["lift", "trail"].flatMap((kind) =>
          JSON.parse(list.getAttribute(`data-${kind}-items`)).map(
            ({ Name, IsDay, IsDayOpen }) => ({
              kind,
              // "(14-A) Baldy" begins with its number on the paper map.
              name: Name.replace(/^\(\d+-? ?[A-Z]?\)\s*/, ""),
              ...told(IsDay ? IsDayOpen : null),
            }),
          ),
        );
      }),
  })),
  {
    slug: "ski-saint-bruno",
    name: "Ski Saint-Bruno",
    url: "https://skisaintbruno.ca/conditions-de-glisse/",
    groups: [
      {
        kind: "lift",
        rows: ".track-element.lift",
        name: [".identifier", ".type"],
        status: ".status",
      },
      {
        kind: "trail",
        rows: ".track-element.slope",
        name: ".name",
        status: ".status",
      },
    ],
    // The plain name of this lift would lose its "A" as an article.
    aliases: { "A Télésiège triple": "A · Triple" },
  },
  {
    slug: "station-touristique-val-saint-come",
    name: "Val Saint-Côme",
    url: "https://www.valsaintcome.com/conditions-et-horaire",
    snow: { fresh: "Depuis 24 h", unit: "cm" },
    groups: [
      {
        kind: "any",
        rows: "span.rounded-xl",
        name: "p",
        status: ":scope > span:last-child",
        clean: /^\d+[A-Z]?-/i,
      },
    ],
    aliases: {
      "Triple Fixe": "Triple",
    },
  },
  {
    slug: "pin-rouge",
    name: "Pin Rouge",
    url: "https://www.pinrouge.com/conditions",
    groups: [
      {
        kind: "any",
        rows: "tr",
        name: cell(2),
        status: cell(4),
      },
    ],
  },
  // Ontario
  {
    slug: "brimacombe",
    name: "Brimacombe",
    url: "https://brimacombe.ca/at-the-brim/snow-conditions-and-trails/",
    groups: [
      table("tr:has(td:nth-child(5))", "trail", 2, 4),
      table("tr:not(:has(td:nth-child(5)))", "lift", 2, 3),
    ],
  },
  {
    slug: "calabogie-peaks",
    name: "Calabogie Peaks",
    url: "https://calabogie.com/trail-status/",
    updated: /(\w+ \d+) \| Received/,
    read: pairs(".elementor-heading-title"),
  },
  {
    slug: "craigleith-ski-club",
    name: "Craigleith Ski Club",
    url: "https://craigleith.com/trails-weather-report/",
    read: marks(
      ".elementor-widget-text-editor",
      ".e-fas-check-circle",
      ".e-fas-window-close",
    ),
  },
  {
    slug: "glen-eden",
    name: "Glen Eden",
    url: "https://gleneden.on.ca/at-glen-eden/slope-conditions/",
    snow: { base: "Base Depth", unit: "cm" },
    groups: [
      {
        kind: "any",
        rows: ".lift-run",
        name: ".title",
        status: ".lift-run__meta-status",
      },
    ],
  },
  {
    slug: "loch-lomond",
    name: "Loch Lomond",
    url: "https://www.lochlomond.ca/conditions/",
    groups: [table("tr", "trail", 1, 2, { clean: /^\P{L}+/u })],
  },
  {
    slug: "mount-dufour",
    name: "Mount Dufour",
    url: "https://www.mountdufour.com/index.php/the-mountain/ski-conditions",
    snow: {
      base: "Snow Base",
      fresh: "New Snow \\(Last 24 Hours\\)",
      unit: "cm",
    },
    groups: [table("tr", "any", 1, 2)],
    aliases: {
      "Quad Lift": "Quad Chair",
      "Beginner's Trail": "Beginner Trail",
    },
  },
  {
    slug: "mount-evergreen",
    name: "Mount Evergreen",
    url: "https://www.skikenora.ca/downhill/",
    snow: {
      base: "Base depth",
      fresh: "New snow \\(24 h\\)",
      unit: "cm",
    },
    updated: /Updated: (\w+, \w+ \d+)/,
    groups: [
      // The table of runs has a column for the color, and that of lifts has not.
      {
        kind: "lift",
        rows: "tr:not(:has(td:nth-child(3)))",
        name: cell(1),
        status: cell(2),
      },
      table("tr", "trail", 1, 3),
    ],
  },
  {
    slug: "ski-lakeridge",
    name: "Ski Lakeridge",
    url: "https://ski-lakeridge.com/skiing-snowboarding/trail-status/",
    groups: [table("tr", "trail", 2, 3)],
  },
  {
    slug: "mansfield-ski-club",
    name: "Mansfield Ski Club",
    url: "https://www.mansfieldskiclub.com/ski-conditions/",
    snow: { base: "Base Depth", unit: "cm" },
    read: lines("p", /^(.+?)\s*[–-]\s*(open|closed)$/i),
  },
  {
    slug: "searchmont-resort",
    name: "Searchmont Resort",
    url: "https://searchmont.com/snow-report/",
    updated: /Updated (\w+ \d+)/,
    ...slopeAccess,
  },
  {
    slug: "the-heights-ski-country-club",
    name: "The Heights Ski & Country Club",
    url: "https://theheights.ski/our-club/trail-report/",
    updated: /Last Updated:?\s*(.{0,60})/i,
    groups: [
      {
        kind: "any",
        rows: "tr",
        name: "strong",
        status: ".status",
        clean: /^\d+[a-z]?:/i,
      },
    ],
  },
  // Atlantic Canada
  {
    slug: "crabbe-mountain",
    name: "Crabbe Mountain",
    url: "https://www.crabbemountain.com/mountain-report/",
    updated: /Last updated (\w+ \d+, 20\d\d)/,
    groups: [
      {
        kind: "lift",
        rows: ".rp-lift",
        name: "strong",
        status: ".rp-pill",
      },
      { kind: "trail", rows: ".rp-row", name: "strong", status: ".rp-pill" },
    ],
  },
  {
    slug: "marble-mountain",
    name: "Marble Mountain",
    url: "https://skimarble.com/terrain-status/",
    groups: [table("tr", "trail", 1, 3, { groomed: /\bgroomed/i })],
  },
  {
    slug: "white-hills",
    name: "White Hills Resort",
    url: "https://www.whitehillsresort.com/snow-report",
    // Every status is in every row, and a class hides those that are not true.
    groups: [
      {
        kind: "any",
        rows: ".lift-box, .trail-box",
        name: "h4",
        status: suffix(
          "status-",
          '[class*="status-"]:not(.w-condition-invisible)',
        ),
      },
    ],
    aliases: {
      "the by's trail": "Da By's Trail",
    },
  },
  {
    slug: "mont-farlagne",
    name: "Mont Farlagne",
    url: "https://republiknature.com/planifiez/",
    groups: [
      {
        kind: "any",
        rows: ".jet-listing-grid__item",
        name: "p",
        status: ".e-child > .e-child:last-child p",
        groomed: /(?<!non[ -])damée/i,
      },
    ],
  },
  {
    slug: "poley-mountain",
    name: "Poley Mountain",
    url: "https://www.poleymountain.com/mountain/conditions/",
    groups: [
      {
        kind: "any",
        rows: ".mt-row",
        name: ".mt-row__name",
        status: ".mt-st",
        clean: /(?:nights_stay.*|Glade)$/,
      },
    ],
    aliases: {
      "Terrain Park on Phil's Folly": null,
    },
  },
  {
    slug: "ski-wentworth",
    name: "Ski Wentworth",
    url: "https://conditions.skiwentworth.ca/conditions/snow-report/snow-report/",
    page: "https://www.skiwentworth.ca/snow-report",
    ...widget,
  },
  {
    slug: "sugarloaf-provincial-park",
    name: "Sugarloaf Provincial Park",
    url: "https://parcsugarloafpark.ca/conditions/",
    snow: { fresh: "24 Hours", unit: "cm" },
    updated: /Last Updated:?\s*(.{0,60})/i,
    groups: [
      {
        kind: "any",
        rows: "tr",
        name: ".conditions__table__title > span",
        status: ".conditions__table__status_inline",
        groomed: /\bGroomed/,
        clean: /^\d+[A-Z]?\./,
      },
    ],
    aliases: {
      Beginner: "Débutant",
    },
  },
  // Vail Resorts
  vail("northstar", "Northstar California", "northstarcalifornia.com", {
    report: "terrain-and-lift-status.aspx",
    aliases: {
      "Lookout Link Platter": "Lookout Link",
      "Axe Handle": "Ax Handle",
    },
  }),
  vail("kirkwood", "Kirkwood Mountain Resort", "kirkwood.com", {
    report: "terrain-and-lift-status.aspx",
    aliases: {
      "#4 Sunrise": "Sunrise (4)",
      Boylemaker: "Boylermaker",
      "Gold Rush": "Gold Rush Kids Adventure Zone",
      "Hide N' Seek": "Hide and Seek",
      "False Peak": "False Peak Chute",
      "#12 Ski School Magic Carpet": "Wonder Carpet 12",
      "#13 Public Magic Carpet": "Wonder Carpet 13",
    },
  }),
  vail("stowe", "Stowe Mountain Resort", "stowe.com", {
    report: "terrain-and-lift-status.aspx",
  }),
  vail("okemo", "Okemo Mountain Resort", "okemo.com"),
  vail("mount-snow", "Mount Snow", "mountsnow.com", {
    snow: "weather-report.aspx",
  }),
  vail("mount-sunapee", "Mount Sunapee", "mountsunapee.com"),
  vail("attitash", "Attitash Mountain Resort", "attitash.com"),
  vail("wildcat", "Wildcat Mountain", "skiwildcat.com"),
  vail("crotched-mountain", "Crotched Mountain", "crotchedmtn.com"),
  vail("hunter-mountain", "Hunter Mountain", "huntermtn.com"),
  vail("jack-frost", "Jack Frost", "jfbb.com", { area: "Jack Frost" }),
  vail("big-boulder-ski-resort-area", "Big Boulder", "jfbb.com", {
    area: "Big Boulder",
  }),
  vail("liberty", "Liberty Mountain Resort", "libertymountainresort.com"),
  vail("roundtop", "Roundtop Mountain Resort", "skiroundtop.com"),
  vail("whitetail", "Whitetail Resort", "skiwhitetail.com"),
  vail("seven-springs", "Seven Springs", "7springs.com"),
  vail("hidden-valley", "Hidden Valley", "hiddenvalleyresort.com"),
  vail("laurel-mountain", "Laurel Mountain", "laurelmountainski.com"),
  vail("boston-mills", "Boston Mills", "bmbw.com", {
    area: "Boston Mills",
    clean: / - Boston Mills$/,
  }),
  vail("brandywine", "Brandywine", "bmbw.com", {
    area: "Brandywine",
    clean: / - Brandywine$/,
  }),
  vail("afton-alps", "Afton Alps", "aftonalps.com", {
    aliases: {
      "Fannie's Folly": "Fannie's Folley",
      "Vickie's Valley": "Vicky's Valley",
      // The tubing hill, and two parks with their tows that OpenStreetMap lacks.
      "Tubing Carpet": null,
      "East Rope": null,
      "West Rope": null,
      East: null,
      West: null,
    },
  }),
  vail("breckenridge", "Breckenridge", "breckenridge.com", {
    report: "terrain-and-lift-status.aspx",
  }),
  vail("park-city", "Park City Mountain Resort", "parkcitymountain.com", {
    report: "terrain-and-lift-status.aspx",
    snow: "weather-report.aspx",
  }),
  vail("crested-butte", "Crested Butte Mountain Resort", "skicb.com", {
    snow: "weather-report.aspx",
    aliases: {
      "High Lift T-Bar": "The High Lift",
      "Gunsight Pass": "Gunsight Pass Road",
      "Houston's Access": "Houston Access",
      "Little Lizzy": "Little Lizzie",
      "Upper Keystone": "Keystone",
    },
  }),
  vail("vail", "Vail", "vail.com", {
    report: "terrain-and-lift-status.aspx",
    aliases: {
      "Adventure Ridge Tubing #28": null,
      "Wapiti Platter #24": "Wapiti",
      "Mongolia Platter #22": "Mongolia",
      "Mountaintop Express #4": "Mountain Top Express Lift",
      "Mil Creek Road": "Mill Creek Road",
      "Inner Mongolia": "Inner Mongolia Bowl",
      "Outer Mongolia": "Outer Mongolia Bowl",
      "Fall Line - Race Trail": "Fall Line",
      "Golden Peak Race - Race Trail": "Golden Peak Race",
      "Slalom Alley - Race Trail": "Slalom Alley",
      "Grand Junction CW": "Grand Junction Catwalk",
      "Lionsway - Lower": "Lower Lion’s Way",
      "Lionsway - Upper": "Upper Lion’s Way",
    },
  }),
  vail("beaver-creek", "Beaver Creek Resort", "beavercreek.com", {
    report: "terrain-and-lift-status.aspx",
    aliases: {
      "Centennial Express: Chair 6": "Centennial Express Lift",
      "Lower BC Mtn Express": "Lower Beaver Creek Mountain Express Lift",
      "Upper BC Mtn Express": "Upper Beaver Creek Mountain Express Lift",
      Ridgepoint: "Ridgepoint Skiway",
      "Saddleridge Skiway": "Saddleridge Way",
      Creekside: "Creekside Skiway",
      Borders: "Borders Skiway",
      "Leav the Beav": "Leave the Beav",
      Rhubarb: "Rihubarb Skiway",
      Wampum: "Wampum Skiway",
      "Barrel Stave": "Barrell Stave",
      "Gosawk Connector": "Goshawk Connector",
    },
  }),
  vail("keystone", "Keystone", "keystoneresort.com", {
    report: "terrain-and-lift-status.aspx",
    aliases: {
      "Tubing Hill": null,
      Jackwacker: "Jackwhacker",
      "Two Sled Road": "Two Sled",
      "Go Devil - Upper": "Go Devil",
      "Riperoo's Glade": "ripperoo's glade",
      "Riperoo's Forest": "ripperoo's forest",
      "Murphy's Mine": "murpheys mine",
    },
  }),
  vail("whistler-blackcomb", "Whistler Blackcomb", "whistlerblackcomb.com", {
    report: "terrain-and-lift-status.aspx",
  }),
  vail("heavenly", "Heavenly Mountain Resort", "skiheavenly.com", {
    report: "terrain-and-lift-status.aspx",
  }),
  // Boyne
  boyne("big-sky", "Big Sky Resort", "bigskyresort.com", "bs", {
    page: "https://www.bigskyresort.com/current-conditions",
  }),
  boyne("boyne-mountain", "Boyne Mountain", "boynemountain.com", "bm"),
  boyne(
    "the-highlands",
    "The Highlands at Harbor Springs",
    "highlandsharborsprings.com",
    "th",
  ),
  {
    slug: "mount-bohemia",
    name: "Mount Bohemia",
    url: "https://www.mtbohemia.com/current-conditions/",
    updated: /UPDATED\s+(\w+ \d{1,2}, 20\d\d)/i,
    // Bold paragraphs describe entire areas, not individual runs.
    read: (text) =>
      lines(
        ".wpb_text_column p:not(:has(strong))",
        /^(.+?)\s*[-–—]\s*(OPEN|CLOSED)$/i,
      )(text).map((row) => ({ ...row, kind: "trail" })),
  },
  {
    slug: "big-powderhorn-mountain",
    name: "Big Powderhorn Mountain Resort",
    page: "https://bigpowderhorn.net/trail-map/",
    url: "https://bigpowderhorn.net/wp-json/bpm-trail-map/v1/status",
    updated: (text) => new Date(JSON.parse(text).updated).toISOString(),
    read: (text) => {
      const { lifts, runs } = JSON.parse(text);
      return [
        ...lifts.map(({ name, status }) => ({
          kind: "lift",
          name,
          ...told(status),
        })),
        ...runs.map(({ name, status }) => ({
          kind: "trail",
          name,
          ...told(status),
          park: /\bPark$/i.test(name),
        })),
      ];
    },
  },
  {
    slug: "nubs-nob",
    name: "Nub's Nob",
    url: "https://www.nubsnob.com/conditions-tables/",
    updated: /Date:\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i,
    groups: ["lift", "trail"].map((kind) => ({
      kind,
      rows:
        ".glm-ski-conditions[data-region]" +
        (kind === "lift"
          ? "[data-region='ski-lift-information']"
          : ":not([data-region='ski-lift-information'])") +
        " .glm-conditions-record",
      name: ".cell-0",
      open: ".cell-1 .open-icon",
      closed: ".cell-1 .closed-icon",
      mark: attribute(".cell-1 i", "class"),
    })),
    aliases: { "Terrain Parks": null },
  },
  boyne("sugarloaf", "Sugarloaf", "sugarloaf.com", "sl"),
  boyne("sunday-river", "Sunday River", "sundayriver.com", "sr"),
  boyne("loon", "Loon Mountain Resort", "loonmtn.com", "loon"),
  boyne("pleasant-mountain", "Pleasant Mountain", "pleasantmountain.com", "pm"),
  boyne("cypress-mountain", "Cypress Mountain", "cypressmountain.com", "cy"),
  // Killington and Pico
  {
    slug: "killington",
    name: "Killington Resort",
    url: "https://www.killington.com/lifts-and-trails-status",
    ...dashboard,
  },
  {
    slug: "pico",
    provider: "killington",
    name: "Pico Mountain",
    url: "https://picomountain.com/lifts-and-trails-status",
    ...dashboard,
  },
  // The West
  vail("stevens-pass", "Stevens Pass", "stevenspass.com", {
    snow: "weather-report.aspx",
    aliases: {
      "Seventh Heaven": "7th Heaven",
      "Hagen Hill": "Haagen Hill",
      "76 Road": "Road 76",
    },
  }),
  boyne("alpental", "Alpental", "summitatsnoqualmie.com", "ss", {
    area: "Alpental",
    page: "https://www.summitatsnoqualmie.com/alpental/mountain-report",
    notes: null,
    aliases: {
      "St. Bernard Chair": "Saint Bernard",
      "St. Bernard": "Saint Bernard",
      "Upper International": "Upper Internationale",
      "Lower International": "Lower Internationale",
      Adrenaline: "Adrenalin",
      Schluct: "Schlucht",
    },
  }),
  boyne(
    "summit-at-snoqualmie",
    "The Summit at Snoqualmie",
    "summitatsnoqualmie.com",
    "ss",
    // Alpental is a mountain of its own, across the highway.
    {
      without: ["Alpental", "Uphill Travel"],
      aliases: {
        "Central to West Upper": "Central to West Upper Crossover",
        "West to Central Lower": "West to Central Lower Crossover",
        "West to Central Upper": "West to Central Upper Crossover",
        Chikamin: "Chickamin",
      },
    },
  ),
  {
    slug: "49-degrees-north",
    name: "49° North Mountain Resort",
    url: "https://www.ski49n.com/mountain-info/trail-status",
    also: {
      conditions: "https://www.ski49n.com/mountain-info/expanded-conditions",
    },
    // The page has a link in place of one of its runs.
    aliases: {
      "Silverlode Double": "Silver Lode #4",
      "Gold Pan Alley": "Gold Pan",
      Griz: "Gritz",
      "Hobbit Forest": "Hobbit Forrest",
      "Silver Drift": "Silver Drife",
      "Wolfs Den": "Wolf Den",
      "mountain-info/": null,
    },
    // The first date is that of the conditions, which every page repeats.
    updated: lastUpdated,
    read(text, { conditions }) {
      const trails = readStatus(text, {
        groups: [
          {
            kind: "trail",
            rows: ".mountain-stats h4",
            status: "span",
            clean: /\s*- *(?:Open|Closed|Groomed)?$/,
            groomed: /Groomed$/,
          },
        ],
      }).map(({ said, ...row }) =>
        row.groomed ? { ...row, open: true } : { ...row, said },
      );
      if (!isSameDay(conditions, text)) return trails;
      // The report names the chairs that run and says nothing about the others.
      const chairs = onPage(conditions, (page) =>
        [...page.querySelectorAll(".box")]
          .filter((box) => /^\s*Chairs Operating/.test(box.textContent))
          // A sentence about closed chairs is not a list of open ones.
          .filter(
            (box) =>
              !/\b(?:all|but|clos\w*|delay\w*|except|hold|later|no|not|until)\b/i.test(
                box.textContent,
              ),
          )
          .flatMap((box) =>
            box.querySelector("h3").textContent.split(/,(?:\s*and\s)?|\sand\s/),
          ),
      );
      return [
        ...chairs
          .map(tidy)
          .filter(Boolean)
          .map((name) => ({ kind: "lift", name, open: true })),
        ...trails,
      ];
    },
    snow: (text, { conditions }) =>
      isSameDay(conditions, text)
        ? readSnow(conditions, {
            snow: { base: "Snow Depth", fresh: "24 Hours" },
          })
        : null,
  },
  {
    slug: "white-pass",
    name: "White Pass Ski Area",
    // The conditions page loads its report from here. The lift table has no date.
    url: "https://skiwhitepass.com/fragments/blocks/074101ba-e952-45eb-9a87-d90143a17849/shared_component/0",
    also: { lifts: "https://skiwhitepass.com/the-mountain/hours-and-lifts" },
    page: "https://skiwhitepass.com/the-mountain/snow-report",
    aliases: {
      "4 The Birds (Chair 4)*": "4 The Birds",
      "Rib Eye Park": "Rib Eye (Ski Park)",
    },
    updated: whitePassDate,
    read: (text, { lifts }) => [
      ...(lifts
        ? readStatus(lifts, {
            groups: [table(".content tr", "lift", 1, 2)],
          }).map((row) => ({ ...row, ...whitePassHours(lifts, row.name) }))
        : []),
      ...whitePassNotes(text, "li").flatMap((line) => {
        const [, name, status, features] =
          line.match(
            /^(.+ Park) is (open|closed)(?: - (\d+) features?)?\.?$/i,
          ) ?? [];
        return name
          ? {
              kind: "trail",
              name,
              park: true,
              ...told(status),
              counts: { total: features },
            }
          : [];
      }),
    ],
    snow: { base: "Base Depth", fresh: "New Snow 24 Hours" },
    notes: (text) => whitePassNotes(text, ".prose > p"),
  },
  {
    slug: "mission-ridge",
    name: "Mission Ridge Ski & Board Resort",
    url: "https://www.missionridge.com/mountain-report/",
    aliases: {
      "Chair 2": "Chair 2 - Wenatchee Express",
      "Ottoban Carpet": "Ottobahn Carpet",
      "Chilli Fries": "Chilli Frys",
      Lomax: "Lowmax",
    },
    // The first date is that of the forecast above the status.
    updated: lastUpdated,
    read: (text) =>
      onPage(text, (page) => [
        ...[...page.querySelectorAll("table.status:not(.trail) tr")].flatMap(
          (row) => {
            const [name, status] = [".title", ".summit"].map((part) =>
              tidy(row.querySelector("td" + part)?.textContent ?? ""),
            );
            return name ? [{ kind: "lift", name, ...told(status) }] : [];
          },
        ),
        ...[...page.querySelectorAll("table.status.trail tr")].flatMap(
          (row) => {
            const [name, status] = [".trail", ".status"].map((part) =>
              tidy(row.querySelector("td" + part)?.textContent ?? ""),
            );
            const isPark = /Terrain Parks/.test(
              row.closest("table").querySelector("th.trail").textContent,
            );
            if (!name) return [];
            return {
              kind: "trail",
              name,
              ...(isPark && { park: true }),
              // The key on the page: AM and PM say when an open run was groomed.
              ...ticked(/^(?:O|AM|PM)$/.test(status), status === "X", status),
              groomed: /^[AP]M$/.test(status),
            };
          },
        ),
      ]),
    snow: (text) =>
      onPage(text, (page) => {
        const measure = (label, place) => {
          const row = [...page.querySelectorAll("table.conditions tr")].find(
            (r) => tidy(r.querySelector(".title")?.textContent ?? "") === label,
          );
          const inches = row?.querySelector(place)?.textContent.match(/[\d.]+/);
          return centimetres(inches?.[0] ?? null, "in");
        };
        return snowfall({
          base: measure("Base Depth", ".base"),
          max: measure("Base Depth", ".summit"),
          fresh: measure("24 hr snow", ".summit"),
        });
      }),
  },
  {
    slug: "mount-rose",
    name: "Mount Rose Ski Tahoe",
    url: "https://skirose.com/snow-report/",
    updated: /Last Update:\s*(\w+ \d+, 20\d\d)/i,
    aliases: { "Badlands Park": "Badlands" },
    groups: [
      {
        kind: "lift",
        rows: ".rose-data",
        name: ".column-lift-name .rose-name",
        status: ".column-status",
      },
      {
        kind: "trail",
        rows: ".fx-table-groom",
        name: ".fx-table-cell:nth-child(2)",
        // The grooming icon can replace the status icon.
        status: picture("img"),
        groomed:
          'img[data-src$="/groomed-v2.svg"], img[src$="/groomed-v2.svg"]',
      },
      {
        kind: "trail",
        park: true,
        rows: ".terrain-parks .rose-accordion",
        name: ".rose-name",
        status: ".column:last-child span",
      },
    ],
  },
  {
    slug: "mt-spokane",
    name: "Mt. Spokane",
    url: "https://www.mtspokane.com/trail-maps",
    aliases: {
      "Terrain Parks": null,
      "Uphill Route": null,
      "Half Hitch Handle Tow": null,
      "Half Hitch": "Half Hitch (Terrain Park)",
      "Allison's Way": "Alison's Way",
      "Swede's Folly": "Swede's Folley",
      "Upper NW Passage": "Upper Northwest passage",
    },
    read(text) {
      return onPage(text, (page) => {
        const rows = [],
          restricted = new Set();
        for (const tr of page.querySelectorAll("table.table tr")) {
          const [label, status, grooming] = [...tr.querySelectorAll("td")].map(
            (cell) => tidy(cell.textContent),
          );
          if (!label || !status) continue;
          if (grooming === undefined) {
            const name = label.replace(/,\s*Chair\s*\d+$/i, "");
            rows.push({ kind: "lift", name, ...told(status) });
            continue;
          }
          if (/experts? only/i.test(status))
            restricted.add(label.toLowerCase());
          rows.push({
            kind: "trail",
            name: label,
            ...told(status),
            groomed: /^Yes\s*\/\s*(?:AM|PM)\b/i.test(grooming),
            ...(/^(Half Hitch|Lamonga Pass)$/i.test(label) && { park: true }),
          });
        }
        // Another chair can list the same run without its expert restriction.
        for (const row of rows)
          if (row.kind === "trail" && restricted.has(row.name.toLowerCase())) {
            row.open = null;
            delete row.state;
          }
        return rows;
      });
    },
  },
  {
    slug: "granby-ranch",
    name: "Granby Ranch",
    url: "https://granbyranch.com/mountain-info/",
    updated: /Updated (\w+ \d+, 20\d\d) at/,
    aliases: {
      "Pony Carpet (Ski School Only)": null,
      // Nothing proves that this is the Deer Run of the map.
      "Deer Trail": null,
      "Spyder's Web": "Spider's Web",
    },
    read(text) {
      const kinds = {
        lifts: "lift",
        "east mountain": "trail",
        "west mountain": "trail",
      };
      return onPage(text, (page) =>
        [...page.querySelectorAll(".gbr-trail-section")].flatMap((section) => {
          // The other sections hold uphill routes and Nordic trails.
          const kind =
            kinds[
              tidy(
                section.querySelector(".gbr-trail-trigger__label").textContent,
              ).toLowerCase()
            ];
          if (!kind) return [];
          return [...section.querySelectorAll(".gbr-trail-row")].map((row) => ({
            kind,
            name: tidy(row.querySelector(".gbr-trail-row__name").textContent),
            ...told(suffix("gbr-trail-row--")(row)),
            ...(kind === "trail" && {
              groomed: !!row.querySelector(".gbr-trail-row__groomed"),
            }),
            ...(row.querySelector(".gbr-diff--terrain-park") && { park: true }),
          }));
        }),
      );
    },
    snow: { base: "Base", fresh: "24 Hour" },
  },
  {
    slug: "hoodoo",
    name: "Hoodoo Ski Area",
    url: "https://hoodoo.com/the-mountain/mountain-lift-status/",
    updated: /Grooming Information for (\w+, \w+ \d+, 20\d\d)/,
    // It closes on some weekdays, and then the page of the day before can stay.
    oldest: 0,
    read(text) {
      return onPage(text, (page) =>
        [...page.querySelectorAll("table")].flatMap((table) => {
          const [head, ...rows] = [...table.querySelectorAll("tr")].map(
            (tr) => [...tr.querySelectorAll("th, td")],
          );
          const kind = { trail: "trail", lift: "lift" }[
            tidy(head[0].textContent).toLowerCase()
          ];
          if (!kind) return [];
          return rows.map((cells) => {
            // The hours of a lift are a plan, so only "CLOSED" is a status.
            const [name, second, status, groomed] = cells;
            return {
              kind,
              // "OVER EASY, LOWER (Below top of Manzanita)"
              name: tidy(name.textContent.replace(/\(.*/s, "")),
              ...told(tidy((kind === "lift" ? second : status).textContent)),
              ...(kind === "trail" && {
                groomed: !!groomed?.querySelector('img[src*="black-check"]'),
              }),
            };
          });
        }),
      );
    },
    snow: { base: "Base:" },
  },
  {
    slug: "eaglecrest",
    name: "Eaglecrest Ski Area",
    url: "https://skieaglecrest.com/conditions/",
    updated: /Last updated:\s*(\w+ \d+, 20\d\d)/,
    undated: true,
    aliases: {
      Cheechako: "Cheechacko",
      // The map has one run where the report has two parts.
      "Upper Hilary's": "Hillary's",
      "Middle Hilary's": "Hillary's",
      "Lower Hilary's": "Lower Hillary's",
      "Hours of Operation": null,
      "Beacon Park": null,
    },
    read(text) {
      return onPage(text, (page) =>
        [...page.querySelectorAll("table")].flatMap((table) => {
          // The table of Nordic trails has a date in place of "Status".
          const head = tidy(
            [...table.querySelectorAll("th")]
              .map((th) => th.textContent)
              .join(" "),
          );
          const kind = {
            "chairlift status": "lift",
            "trail status": "trail",
            // The gates
            "terrain status": "trail",
          }[head.toLowerCase()];
          if (!kind) return [];
          return [...table.querySelectorAll("tr")].flatMap((tr) => {
            const [name, status] = [...tr.querySelectorAll("td")].map((td) =>
              tidy(td.textContent),
            );
            return name && status ? [{ kind, name, ...told(status) }] : [];
          });
        }),
      );
    },
    snow: { base: "Snowpack", max: "Snowpack[\\s|]*\\d+" },
  },
  {
    slug: "telluride",
    name: "Telluride Ski Resort",
    url: "https://tellurideskiresort.com/snow-report/",
    aliases: {
      "Free Gondola – Town to MV": "Free Gondola",
      "Humboldt Draw": "Humbolt Draw",
      "O’Riley’s": "O'Reilly's",
      "Double Cabin (Upper)": "Upper Double Cabins",
      "Double Cabin (Lower)": "Lower Double Cabins",
      "Telluride Trail – Lower (below Easy Out)": "Lower Telluride Trail",
      "Telluride Trail – Upper (above Easy Out)": "Upper Telluride Trail",
    },
    updated: /Last Updated:?\s*(.{0,60})/i,
    snow: { base: "Snow depth", fresh: "Last 24 hours" },
    groups: [
      table("#tsr-report-app-lift-table tbody tr", "lift", 2, 1, {
        hours: cell(4),
      }),
      {
        kind: "trail",
        rows: ".tsr-report-app-trail-list-trail",
        name: "span:nth-child(2)",
        // Terrain that takes a hike has an icon for that beside its status.
        status: suffix(
          "tsr-report-app-icon-",
          '[class*="tsr-report-app-icon-"]:not(.tsr-report-app-icon-hike)',
        ),
        groomed: ".tsr-report-app-icon-groomed",
      },
    ],
  },
  {
    slug: "snow-summit",
    ...bigBear("Snow Summit"),
    aliases: {
      "Chair 1": "Chair 1 East-Mountain Xpress",
      "Chair 2": "Chair 2 All-Mountain Xpress",
    },
  },
  {
    slug: "bear-mountain",
    ...bigBear("Bear Mountain"),
    aliases: {
      "Chair 5": "Midway Chair 5",
      "Chair 6": "Access Xpress",
      "Chair 9": "Bear Mountain Xpress",
    },
  },
  {
    slug: "snow-valley-mountain-resort",
    ...bigBear("Snow Valley"),
  },
  {
    slug: "willamette-pass",
    name: "Willamette Pass",
    aliases: {
      "The Magic Carpet (Conveyor)": "The Magic Carpet",
      Perseverance: "Perseverence",
    },
    url: "https://www.willamettepass.ski/weather-conditions-webcams/lifts-trails/",
    groups: mountainCapitalGroups,
  },
  {
    slug: "mount-ashland",
    name: "Mt. Ashland Ski Area",
    url: "https://www.mtashland.com/mountain-report/",
    updated: /Updated\s+(\w+ \d{1,2}, 20\d\d)/i,
    read: ashlandStatus,
    aliases: {
      "First Act Learning Carpet": "First Act",
      "2nd Bowl": "Second Bowl",
    },
  },
  {
    slug: "steamboat",
    name: "Steamboat Ski Resort",
    page: "https://www.steamboat.com/the-mountain/mountain-report",
    ...sharedPowder("Steamboat"),
    aliases: {
      "Wild Blue Gondola Lower": "Wild Blue Gondola I",
      "Wild Blue Gondola Upper": "Wild Blue Gondola II",
    },
  },
  {
    slug: "winter-park",
    name: "Winter Park Resort",
    page: "https://www.winterparkresort.com/the-mountain/mountain-report",
    ...sharedPowder("Winter Park"),
    aliases: {
      Cabriolet: "Village Cabriolet",
      "Hi-Lonesome Express": "High Lonesome Express",
    },
  },
  {
    slug: "deer-valley",
    provider: "alterra",
    name: "Deer Valley Resort",
    url: "https://www.mtnpowder.com/feed?resortId=49",
    page: "https://www.deervalley.com/explore-the-mountain/mountain-report",
    updated: /"LastUpdate":"(\d{4}-\d\d-\d\d)/,
    ...mountainPowder,
  },
  {
    slug: "sun-valley",
    name: "Sun Valley - Bald Mountain",
    url: "https://www.sunvalley.com/the-mountain/mountain-report/",
    snow: (text) =>
      onPage(text, (page) =>
        readSnow(
          page.querySelector('div[data-tab="weather-bald"]')?.innerHTML,
          { snow: { base: "Base", fresh: "24 hours" } },
        ),
      ),
    ...mountainReport(
      '[data-tab="lifts-bald"] tbody tr',
      '[data-tab="trails-bald"] tbody tr',
    ),
  },
  {
    slug: "snowbasin",
    name: "Snowbasin Resort",
    url: "https://www.snowbasin.com/the-mountain/mountain-report",
    ...mountainReport(".mc-lifts__table tr", ".mc-trails__table tr"),
    snow: { base: "Base", fresh: "24 hours", before: true },
  },
  {
    slug: "powder-mountain",
    name: "Powder Mountain Ski Resort",
    url: "https://powdermountain.com/conditions",
    updated: /Mountain Report\s*\w+,\s*(\w+ \d{1,2})\s*Updated/i,
    groups: [
      {
        kind: "lift",
        rows: 'button[class*="status_lift__"]:not([aria-controls^="terrain-"])',
        name: '[class*="status_liftName__"]',
        status: '[class*="status_tag__"]',
        hours: '[class*="status_hours__"]',
      },
      {
        kind: "trail",
        rows: 'div[class*="status_trail__"]',
        name: '[class*="status_trailName__"]',
        status: '[class*="status_tag__"]',
        groomed: /(?:morning|evening) groomed/i,
      },
    ],
    snow: { base: "Base Depth", fresh: "24h Snowfall" },
  },
  {
    slug: "mammoth-mountain",
    provider: "alterra",
    name: "Mammoth Mountain",
    // The report page names this feed. It needs no key.
    url: "https://www.mtnpowder.com/feed?resortId=60",
    page: "https://www.mammothmountain.com/on-the-mountain/mountain-report",
    // The outer timestamp also changes when the ski report is dormant.
    updated: (text) => JSON.parse(text).SnowReport.LastUpdate,
    ...mountainPowder,
  },
  forAgents("mt-bachelor", "powdr", "Mt. Bachelor", "mtbachelor.com"),
  forAgents("snowbird", "snowbird", "Snowbird", "snowbird.com"),
  forAgents(
    "copper-mountain",
    "copper-mountain",
    "Copper Mountain",
    "coppercolorado.com",
    {
      page: "https://www.coppercolorado.com/the-mountain/conditions-weather/snow-report/",
      parks: "Woodward Mountain Park",
      exclude: (row) =>
        [
          "Uphill Trails",
          "Mountain Biking",
          "Cross Country Skiing",
          "Hiking",
        ].includes(row.Sector),
      spell: (name) =>
        name.replace(/\(U\)$/, "(Upper)").replace(/\(L\)$/, "(Lower)"),
      aliases: {
        "Carefree (Upper)": "Carefree",
        "Easy Road": "EZ Road",
        "Marvin Garden": "Marvin Gardens",
        "Slip Not": "Slip Knot",
        "Stinger/Tubing Hill": "Stinger",
        "Superpipe on Main Vein": "Main Vein Superpipe",
        "The Taco": "The Taco / Curecanti",
        "Rocky Mountain Coaster": null,
        "Summer Hike Park": null,
      },
      // The tables have no date. The daily report has one.
      updated: (_, { snow = "" }) =>
        snow.match(/Published Date: (\d{4}-\d\d-\d\d)/)?.[1],
    },
  ),
  aspen("aspen-snowmass", "Aspen Snowmass", "snowmass", "Snowmass", {
    aliases: {
      "Elk Camp Chairlift": "Elk Camp",
      "Meadows Chairlift": "Meadows",
      "Meadows Carpet": null,
      "Bear Bottom Carpet": null,
      "Treehouse Carpet": null,
      "A.M.F.": "AMF",
      "Hanging Vly Glades": "Hanging Valley Glades",
      "Hanging Vly Headwall": "Headwall",
    },
  }),
  aspen("aspen-mountain", "Aspen Mountain", "aspen-mountain", "AspenMountain", {
    aliases: {
      "5th Avenue (West)": "West 5th Ave",
      "Gentleman's Ridge": "Gent's Ridge",
      "One And Two Leaf": "1 & 2 Leaf",
    },
  }),
  aspen(
    "aspen-highlands",
    "Aspen Highlands",
    "aspen-highlands",
    "AspenHighlands",
    {
      aliases: {
        "Ace's & 8\"s": "Aces & Eights",
        "Face of Oly": "Face of Olly",
        "Filip's Leap": "Flip's Leap",
        "G-Zero": "G-0",
        "Hot Y's": "Hot Y's (Y-3 to Y-8)",
        "Riverside Drive": "Riverside Dr.",
        Sepperator: "Separator",
        "Sherwood Forrest": "Sherwood Forest",
        "Steep & Deep": "Steep 'N Deep",
        "T-Lazy-7 Catwalk": "T-Lazy Catwalk",
        "Why Not": "Why Knot",
      },
    },
  ),
  aspen("buttermilk", "Buttermilk", "buttermilk", "Buttermilk", {
    aliases: {
      "Alex's Alley (formerly Jacob's ladder)": "Jacob's Ladder",
      "Midway Avenue": "Midway Ave",
      "Oregon Trail": "Oregon Trail (To Tiehack)",
      "Savio (Upper)": "Savio",
      "Super Pipe": "Superpipe",
      "Timberdoodle Glad": "Timber Doodle Glade",
    },
  }),
  {
    slug: "jackson-hole",
    name: "Jackson Hole Mountain Resort",
    url: "https://www.jacksonhole.com/api/all.json",
    page: "https://www.jacksonhole.com/mountain-report",
    read(text) {
      const { lifts, trails } = JSON.parse(text);
      return [
        ["lift", lifts],
        ["trail", trails],
      ].flatMap(([kind, features]) =>
        Object.values(features).map((f) => ({
          kind,
          name: f.name,
          ...told(f.openingStatus),
          ...(kind === "trail" && {
            groomed: /^groomed/i.test(f.groomingStatus ?? ""),
          }),
        })),
      );
    },
    snow(text) {
      const { totalSnowDepth: depth, newSnowLast24H: fresh } =
        JSON.parse(text).snow.midMountain;
      return snowfall({
        base: centimetres(depth?.value, depth?.unit),
        fresh: centimetres(fresh?.value, fresh?.unit),
      });
    },
    notes: (text) => [plainText(JSON.parse(text).snow.detail ?? "")],
  },
  // Western Canada
  {
    slug: "banff-sunshine",
    name: "Banff Sunshine Village",
    url: "https://www.skibanff.com/the-mountain/mountain-report/lifts-trails-report",
    also: {
      snow: "https://www.skibanff.com/the-mountain/mountain-report/current-conditions",
    },
    read: (text) =>
      readStatus(text, { groups: sunshine }).map((row) => ({
        ...row,
        ...(/ Terrain Park$/.test(row.name) && { park: true }),
      })),
    snow: { page: "snow", base: "Settled Base", max: "Base" },
  },
  {
    slug: "sun-peaks",
    name: "Sun Peaks Resort",
    url: "https://www.sunpeaksresort.com/ski-ride/weather-conditions-cams/lifts-trail-status",
    also: {
      snow: "https://www.sunpeaksresort.com/ski-ride/weather-conditions-cams/weather-snow-report",
    },
    // The page has one mark for each run, and a groomed run is an open one.
    groups: ["lift", "trail"].map((kind) => ({
      kind,
      rows: ".node-type-" + kind,
      name: ".field--name-title",
      open: ".icon-open, .icon-tick",
      closed: ".icon-close",
      mark: attribute('[class^="icon-"]', "class"),
      groomed: kind === "trail" ? ".icon-tick" : undefined,
      hours: kind === "lift" ? ".notes" : undefined,
    })),
    snow: {
      page: "snow",
      base: "Mid Mountain",
      max: "Alpine",
      fresh: "24 Hr Snow",
      unit: "cm",
    },
  },
  {
    slug: "red-mountain",
    name: "RED Mountain Resort",
    url: "https://www.redresort.com/snow-report/report-data",
    also: { snow: "https://www.redresort.com/snow-report/station-data" },
    page: "https://www.redresort.com/report/",
    // Each lift and run has its own time, in UTC.
    updated: (text) => {
      const [latest] = JSON.parse(text)
        .lifts.flatMap((lift) => [lift, ...lift.runs.map(({ run }) => run)])
        .map((row) => row.updated_at ?? "")
        .sort()
        .reverse();
      return latest && localDate(new Date(latest), "America/Vancouver");
    },
    read(text) {
      const { lifts, park } = JSON.parse(text),
        // Several lifts can list the same run.
        runs = new Map(
          lifts.flatMap((lift) => lift.runs.map(({ run }) => [run.id, run])),
        ),
        trail = (run, more) => ({
          kind: "trail",
          name: run.name,
          ...more,
          ...told(run.status),
          groomed: run.grooming === "GROOMED",
        });
      return [
        ...lifts.map((lift) => ({
          kind: "lift",
          name: lift.name.replace(/\s*\(.*\)$/, ""),
          ...told(lift.status),
          ...between(lift.operatingHours?.open, lift.operatingHours?.close),
        })),
        ...[...runs.values()].map((run) => trail(run)),
        ...(park?.name ? [trail(park, { park: true })] : []),
      ];
    },
    snow(_, { snow }) {
      const report = snow && JSON.parse(snow).MountainReport;
      return report
        ? snowfall({
            base: centimetres(report.MetricAlpineSnowDepth ?? null, "cm"),
            fresh: centimetres(report.Metric24hours ?? null, "cm"),
          })
        : null;
    },
  },
  {
    slug: "whitewater",
    name: "Whitewater Ski Resort",
    // The page has the names, and its script adds the status from this file.
    url: "https://whitewatermountainresort.com/lift-grooming-status/",
    also: { status: "https://whitewatermountainresort.com/lifts-json/" },
    updated: (_, { status }) => status && JSON.parse(status).update_date,
    read(text, { status }) {
      const { lifts } = JSON.parse(status);
      return onPage(text, (page) =>
        [...page.querySelectorAll("[data-update-run]")].flatMap((mark) => {
          const { updateLift: group, updateRun: run } = mark.dataset,
            name =
              mark.closest("tr")?.querySelector(cell(2)) ??
              mark
                .closest(".status__item")
                ?.querySelector(".status__item__heading");
          if (!name || group === "nordic_trails") return [];
          const isLift = group === "terrain",
            status = told(lifts[group]?.runs[run]?.key);
          return {
            kind: isLift ? "lift" : "trail",
            name: tidy(name.textContent),
            // Other rows give grooming or avalanche closures. The end of a closure
            // does not say that the run is open.
            ...(isLift || status.open === false || status.said
              ? status
              : { open: null }),
          };
        }),
      );
    },
    snow: {
      base: "Base[\\s|]*Snow",
      fresh: "24 hr[\\s|]*Snow",
      unit: "cm",
    },
  },
  {
    slug: "mount-washington-bc",
    name: "Mount Washington Alpine Resort",
    url: "https://www.mountwashington.ca/the-mountain/snow-report/",
    updated: /Updated (\w+ \d+, 20\d\d)/,
    groups: ["lift", "trail"].map((kind) => ({
      kind,
      rows: `.pgri-clist--${kind}s .pgri-clist__row`,
      name: ".pgri-clist__name",
      clean: / Snowmaking$/,
      park: /\bterrain park$/i,
      status: suffix("pgri-clist__pill--"),
    })),
    snow: {
      before: true,
      base: "Base · \\d+m",
      max: "Mid · \\d+m",
      fresh: "24 Hours",
      unit: "cm",
    },
  },
  {
    slug: "grouse-mountain",
    name: "Grouse Mountain",
    url: "https://www.grousemountain.com/current_conditions",
    aliases: {
      "Paradise Jib Park": "Jib Park",
      // The map has one run where the report has two, so both must agree.
      "Upper Blazes": "Blazes",
      "Lower Side Cut": "Side Cut",
    },
    read(text) {
      return onPage(text, (page) =>
        [
          ["lifts", "lift"],
          ["runs", "trail"],
          ["parks", "trail"],
        ].flatMap(([tab, kind]) =>
          [...page.querySelectorAll(`#${tab} .data-table li`)].map((row) => ({
            kind,
            name: ownText(row.firstElementChild),
            ...grouseStatus(
              ownText(row.lastElementChild),
              tidy(row.querySelector(".note")?.textContent ?? ""),
            ),
            ...(tab === "parks" && { park: true }),
          })),
        ),
      );
    },
    snow: { base: "Depth Plateau", max: "Depth Peak", fresh: "24hrs" },
  },
  {
    slug: "mt-seymour",
    name: "Mt Seymour",
    url: "https://mtseymour.ca/the-mountain/todays-conditions-hours",
    updated: /Last Updated:\s*(\w+ \w+ \d+)/,
    aliases: {
      // The map has one run where the report has two parts.
      "Upper Trapper John": "Trapper John's",
      "Lower Trapper John": "Trapper John's",
    },
    read(text) {
      return onPage(text, (page) =>
        [...page.querySelectorAll("table")].flatMap((table) => {
          const caption = tidy(
            table.querySelector("caption")?.textContent ?? "",
          );
          const park = caption === "Terrain Parks";
          if (!park && caption !== "Lifts") return [];
          return [
            // Hours are a plan, so only "Closed" is a status here.
            ...[...table.querySelectorAll("tr:has(> th)")].map((row) => ({
              kind: park ? "trail" : "lift",
              name: ownText(row.querySelector("th")),
              ...told(tidy(row.querySelector("td").textContent)),
              ...(park && { park: true }),
            })),
            ...[...table.querySelectorAll(".node--type-trail")].map((row) => ({
              kind: "trail",
              name: ownText(row.querySelector(".title")),
              // The first of two columns is the day.
              ...told(
                row
                  .querySelector(".cell.status")
                  ?.querySelector("[title]")
                  ?.getAttribute("title"),
              ),
            })),
          ];
        }),
      );
    },
    snow: {
      base: "At The Base",
      max: "At The Summit",
      fresh: "24hr Snowfall",
      before: true,
    },
  },
  {
    slug: "manning-park",
    name: "Manning Park Resort",
    // The conditions page embeds this report. It prints today's date, and gives
    // only times for its updates.
    url: "https://manningpark.mtnmanager.net/_mtn/snow-report?sections=snow,lifts,runs",
    page: "https://manningpark.com/weather-webcams-trail-stats/",
    aliases: {
      "Polar Coaster": null,
      "Tower Six": "Tower 6",
      "Out Apple Bowl": "Outer Apple Bowl",
    },
    groups: ["lift", "trail"].map((kind) => ({
      kind,
      rows: kind === "lift" ? "#lifts li" : "#runs li",
      name: ".mtn-list__name",
      status: attribute("[data-status]", "data-status"),
      groomed: kind === "trail" ? '[data-groomed="true"]' : undefined,
      hours: kind === "lift" ? '[data-note="hours"]' : undefined,
    })),
    // Each depth stands in inches and then in centimetres.
    snow: {
      base: 'Base[\\s|]*\\d+["”]',
      max: 'Top of Bear Chair.*?Base[\\s|]*\\d+["”]',
      fresh: '24 hours[\\s|]*\\d+["”]',
    },
  },
  // More of the East
  {
    slug: "bromley",
    name: "Bromley",
    url: "https://bromley.com/snow-report",
    // The page lists lifts only. The colors are those of its own legend, and the
    // hours are in the data for its scripts.
    read(text) {
      const hours = new Map(
        Array.from(
          text.matchAll(
            /\{"name":"([^"\\]*)"[^{}]*"scheduledOpen":"([^"]*)","scheduledClose":"([^"]*)"/g,
          ),
          ([, name, open, close]) => [name, stamped(open, close)],
        ),
      );
      return readStatus(text, {
        groups: [
          {
            kind: "lift",
            rows: ".basis-full:has(> .flex svg)",
            open: 'path[fill="#6A9769"]',
            closed: 'path[fill="#A6002D"]',
            mark: attribute("path[fill]", "fill"),
          },
        ],
      }).map((row) => ({ ...row, ...hours.get(row.name) }));
    },
  },
  {
    slug: "ski-sundown",
    name: "Ski Sundown",
    url: "https://skisundown.com/the-mountain/mountain-information/conditions-report/",
    groups: [
      {
        kind: "any",
        rows: ".row:has(> .col-trail-name)",
        name: ".col-trail-name",
        open: '.col-open-closed img[alt="yes"]',
        closed: '.col-open-closed img[alt="no"]',
        mark: attribute(".col-open-closed img", "alt"),
      },
    ],
  },
  {
    slug: "bryce",
    name: "Bryce Resort",
    url: "https://bryceresort.com/mountain-info/conditions",
    groups: ["lift", "trail"].map((kind) => ({
      kind,
      rows:
        kind === "lift"
          ? "#lift-status .table-data:not(#ski-trails *)"
          : "#ski-trails .table-data",
      name: "h6",
      open: '[id="OpenIcon"]',
      closed: '[id="ClosedIcon"]',
      mark: attribute('[id$="Icon"]', "id"),
    })),
  },
  {
    slug: "bretton-woods",
    name: "Bretton Woods",
    url: "https://www.brettonwoods.com/snow-trail-report/",
    groups: [
      {
        kind: "any",
        rows: ".trail-reports__table-item",
        name: ".trail-reports__table-item--name",
        clean: /\s*\((?:[A-Z ]{2,}|Ski School Only)\)$/,
        status: attribute("[data-status]", "data-status"),
        hours: ".trail-reports__table-item--hours",
      },
    ],
    snow: { base: "Base Depth", fresh: "24 Hour Snowfall", before: ["fresh"] },
    acres: { label: "Total Acreage", both: true },
  },
  {
    slug: "cranmore",
    name: "Cranmore Mountain Resort",
    url: "https://cranmore.com/snow-report",
    groups: [
      {
        kind: "any",
        rows: ".row[id]",
        name: ".col:first-child",
        status: ".status",
        groomed: /\bgroomed/i,
        hours: ".col:nth-child(3)",
      },
    ],
  },
  {
    slug: "mount-abram",
    name: "Mt. Abram",
    url: "https://www.mtabram.com/winter/mountain-report/",
    groups: [
      {
        kind: "any",
        rows: ".g-cols:has(> .trail-title)",
        name: ".trail-title",
        status: ".w-post-elm-value",
        groomed: /\bYes\s*$/i,
        hours: "p",
      },
    ],
  },
  {
    slug: "berkshire-east",
    name: "Berkshire East",
    url: "https://berkshireeast.com/winter/mountain-conditions",
    groups: [
      {
        kind: "any",
        rows: '[class^="col-"]:has(.fa-check, .fa-remove)',
        open: ".fa-check",
        closed: ".fa-remove",
        mark: attribute(".fa", "class"),
        groomed: 'img[src*="snowcat"]',
      },
    ],
  },
  {
    slug: "ski-butternut",
    name: "Ski Butternut",
    url: "https://skibutternut.com/the-mountain/trails-conditions/condition-report",
    updated: /Last Updated:?\s*(.{0,60})/i,
    groups: [
      table(".ski-report-table tr", "any", 1, 2, { groomed: /Yes\s*$/ }),
    ],
    snow: { base: "Base Depth" },
  },
  {
    slug: "nashoba-valley",
    name: "Nashoba Valley",
    url: "https://skinashoba.com/snow_report/",
    // Each popup of the map stands in a template, whose content is a page of its own.
    read: (text) =>
      onPage(text.replace(/<(\/?)template\b/g, "<$1div"), (page) =>
        [...page.querySelectorAll("div[data-info]")].map((popup) => ({
          kind: /Difficulty:/.test(popup.textContent) ? "trail" : "lift",
          name: tidy(popup.querySelector("h3")?.textContent ?? ""),
          ...told(popup.querySelector("strong")?.textContent ?? ""),
        })),
      ),
    snow: { base: "Base depth", fresh: "New snow \\(24 hours\\)" },
  },
  {
    slug: "windham-mountain",
    name: "Windham Mountain Club",
    url: "https://www.windhammountainclub.com/mountain-report/",
    groups: ["lift", "trail"].map((kind) => ({
      kind,
      rows: `#${kind}s_tab .snow-dashboard__status`,
      name: ".snow-dashboard__status-name",
      status: suffix("", ".circle-status"),
      clean: /\s*\([A-Z]-Lift\)$/,
      groomed: kind === "trail" ? /\bGroomed/ : undefined,
    })),
    snow: { base: "Base Depth" },
    acres: "Open Acres",
  },
  {
    slug: "greek-peak",
    name: "Greek Peak",
    url: "https://www.greekpeak.net/ski-ride/current-conditions/",
    updated: /Trails Updated:\s*\w+, (\d+\/\d+)/,
    groups: [
      {
        kind: "trail",
        rows: "#gp-trail-table tr",
        name: ".trail-col-name",
        status: ".trail-col-day",
        clean: /^[^\p{L}\p{N}]+|[^\p{L}\p{N})'’.]+$/gu,
        groomed: /🧹/u,
      },
      {
        kind: "lift",
        rows: "#gp-lift-table tr",
        name: ".lift-col-name",
        open: ".lift-col-day.lift-open",
        closed: ".lift-col-day.lift-closed",
        mark: (row) => row.querySelector(".lift-col-day")?.textContent,
        hours: ({ dataset }) =>
          between(clockOf(dataset.liftOpen), clockOf(dataset.liftClose))?.hours,
      },
    ],
    snow: { base: "Snowmaking Depth:", fresh: "New Snow \\(24 Hrs\\)" },
  },
  {
    slug: "kissing-bridge",
    name: "Kissing Bridge",
    url: "https://www.kissingbridge.com/on-the-slopes/slope-conditions",
    // Every mark is in every run, and a class hides those that are not true. Lifts
    // stand in the same list, with their status after their name.
    read: (text) =>
      onPage(text, (page) =>
        [...page.querySelectorAll(".trail_cms_item")].map((row) => {
          const title = tidy(row.querySelector(".trail-name").textContent),
            [, lift, status] = title.match(/^(.+?) - (open|closed)$/i) ?? [],
            shown = (mark) =>
              !!row.querySelector(
                `.trail_icon.${mark}:not(.w-condition-invisible)`,
              );
          if (lift) return { kind: "lift", name: lift, ...told(status) };
          return {
            kind: "trail",
            name: title.replace(/[\s-]*\(?(?:closes at|top only).*$/i, ""),
            ...ticked(shown("open"), shown("closed")),
            groomed: shown("groomed"),
          };
        }),
      ),
    snow: { base: "Base Depth", fresh: "(?:Last )?24 Hours?" },
  },
  {
    slug: "holiday-mountain",
    name: "Holiday Mountain",
    url: "https://skiholidaymtn.com/trail-conditions-map/",
    groups: [
      {
        kind: "any",
        rows: "tr:has(img)",
        name: "td:first-child",
        status: picture('img[src*="status-"]'),
      },
    ],
  },
  {
    slug: "plattekill",
    name: "Plattekill Mountain",
    url: "https://plattekill.com/on-the-trail/",
    updated: /Report for \w+day, (\d+\/\d+\/\d+)/,
    groups: [table("tr", "any", 1, 2, { groomed: /\bMG/ })],
    snow: {
      base: "Base Depth, MINIMUM",
      max: "Base Depth, MAXIMUM",
    },
  },
  {
    slug: "elk-mountain",
    name: "Elk Mountain",
    url: "https://www.elkskier.com/conditions/",
    updated: /Updated (\w+ \d+, 20\d\d)/,
    groups: [
      {
        kind: "any",
        rows: ".elk-snow-list tbody tr",
        name: "th",
        status: '[data-label="Status"]',
        groomed: '[data-label="Groomed"] .elk-snow-yes',
        clean: /\s*(?:Snowmaking|Yes|No)\b.*$|(?<=\p{Ll})(?:Yes|No)\b.*$/u,
      },
    ],
    snow: { base: "Base depth", fresh: "New snow, 24 hours", before: true },
  },
  {
    slug: "winterplace",
    name: "Winterplace",
    url: "https://winterplace.com/mountain/snow-report",
    updated: /(\w+ \d+, 20\d\d), \d+:\d+ [ap]m/,
    groups: [table("tr", "any", 1, 2)],
    snow: { base: "Snow Base", before: true },
  },
  // More of Québec and Ontario
  {
    slug: "station-touristique-stoneham",
    provider: "resorts-of-the-canadian-rockies",
    name: "Stoneham",
    url: "https://ski-stoneham.com/conditions-affichage/",
    page: "https://ski-stoneham.com/en/snow-conditions/",
    // The first panel is the day and the second is the evening.
    groups: ["lift", "trail"].map((kind) => ({
      kind,
      rows: `[data-cjs="jour"] .${kind}-column-row${kind === "lift" ? "-element" : ""}`,
      name: kind === "lift" ? ".lift-name-element" : ".trail-name",
      status: picture(
        (kind === "lift" ? ".lift-open-element" : ".trail-open") + " img",
      ),
      clean: /^\d*[A-Z]*\s*-\s*/,
      groomed: kind === "trail" ? ".trail-groom .gcircle" : undefined,
    })),
  },
  {
    slug: "mont-sutton",
    name: "Mont Sutton",
    url: "https://montsutton.com/conditions/",
    groups: [
      {
        kind: "lift",
        rows: ".flexible_statuts_list_row",
        name: ".-name",
        status: suffix("-", ".flexible_statuts_dot"),
      },
      {
        kind: "trail",
        rows: ".flexible_liste_des_pistes_list_row",
        name: ".-name",
        status: ".-status",
        groomed: /(?<!non-)damée/i,
      },
    ],
    snow: { fresh: "24 H", unit: "cm" },
  },
  {
    slug: "bromont",
    name: "Bromont",
    url: "https://www.bromontmontagne.com/conditions-detaillees/",
    groups: [{ kind: "any", rows: ".liste", name: ".nom", status: ".jour" }],
    snow: { fresh: "24 ?h(?:eures)?", unit: "cm" },
  },
  {
    slug: "owls-head",
    name: "Owl’s Head",
    url: "https://owlshead.com/conditions-de-ski/",
    groups: [
      {
        kind: "trail",
        rows: ".table-row",
        name: ".name",
        status: suffix("slope-", '[class*="slope-"]:not(.slope-state)'),
        groomed: ".icon-damee",
      },
    ],
  },
  {
    slug: "station-touristique-du-massif-du-sud",
    name: "Massif du Sud",
    url: "https://massifdusud.net/fr/ouvertures",
    groups: [
      {
        kind: "any",
        rows: ".m_TableInfoLiveElement_item",
        name: ".m_TableInfoLiveElement_title",
        status: suffix(
          "a_LiveStatusIcon-",
          ".m_TableInfoLiveElement_header .a_LiveStatusIcon",
        ),
        clean: /\s*\(\w+\)$/,
        groomed: '.a_LiveStatusIcon-groom[title="Damée"]',
      },
    ],
  },
  {
    slug: "station-du-mont-gleason",
    name: "Mont Gleason",
    url: "https://www.montgleason.ca/montagne/montagne/conditions/",
    // The rows stand outside of their table, where a parser drops them.
    read: (text) =>
      readStatus(
        `<table>${(text.match(/<tr>(?:(?!<\/tr>)[\s\S])*<\/tr>/g) ?? []).join("")}</table>`,
        {
          groups: [
            {
              kind: "trail",
              rows: "tr",
              name: "td.titre",
              open: '.ouverture img[alt="Oui"]',
              closed: '.ouverture img[alt="Non"]',
              mark: attribute(".ouverture img", "alt"),
              groomed: '.travaillee img[alt="Oui"]',
            },
          ],
        },
      ),
    snow: { fresh: "Dernières 24 h", unit: "cm" },
  },
  {
    slug: "ski-garceau",
    name: "Ski Garceau",
    url: "https://skigarceau.com/conditions-de-ski-et-carte-des-pistes/",
    groups: [
      {
        kind: "trail",
        rows: "tr:has(.pistes-etat)",
        name: "td:nth-child(2)",
        status: suffix("pistes-etat--"),
      },
    ],
    snow: { fresh: "Accumulation 24 h", unit: "cm", before: true },
  },
  {
    slug: "ski-la-reserve",
    name: "Ski La Réserve",
    url: "https://skilareserve.com/conditions-de-ski/",
    groups: [table("tr", "any", 1, 3, { clean: /^\w+\s*-\s*/ })],
    snow: { fresh: "Dernière 24h", unit: "cm" },
  },
  {
    slug: "horseshoe-valley",
    name: "Horseshoe Resort",
    url: "https://horseshoeresort.com/ski-report-trails/",
    groups: [
      {
        kind: "any",
        rows: "tr",
        name: cell(1),
        status: suffix("", cell(2)),
      },
    ],
    snow: { base: "Base Depth", unit: "cm" },
  },
  {
    slug: "snow-valley",
    name: "Snow Valley",
    url: "https://www.skisnowvalley.com/plan/weather-webcams/",
    groups: [
      {
        kind: "any",
        rows: ".run-row",
        name: ".run-name",
        open: 'img[alt="Open Day"]',
        closed: 'img[alt="Closed Day"]',
        mark: attribute("img", "alt"),
      },
    ],
    snow: { base: "Base Depth", unit: "cm" },
  },
  {
    slug: "hockley-valley",
    name: "Hockley Valley Resort",
    url: "https://hockley.com/snow-conditions/",
    // The table holds three lists side by side.
    groups: [1, 3, 5].map((n) => table("tr", "any", n, n + 1)),
  },
  {
    slug: "antoine-mountain",
    name: "Antoine Mountain",
    url: "https://antoinemountain.ca/pages/trail-conditions",
    groups: [table("tr", "any", 1, 2)],
  },
  // California, Nevada and Oregon
  {
    slug: "dodge-ridge",
    name: "Dodge Ridge",
    url: "https://app.calipassresorts.com/embed/DR/status",
    page: "https://dodgeridge.com/lift-status/",
    updated: /Updated (\w+ \d+)/,
    groups: ["Lifts", "Trails"].map((list) => ({
      kind: list === "Lifts" ? "lift" : "trail",
      rows: `table[aria-label="${list}"] tbody tr`,
      name: cell(1),
      // Amber stands for a lift or run that opens later.
      status: suffix("s-"),
      groomed: list === "Trails" ? ".rg" : undefined,
    })),
    aliases: {
      // Its line in OpenStreetMap is a guess, so the map leaves it out.
      "Coyote Trail": null,
    },
  },
  {
    slug: "homewood",
    name: "Homewood",
    url: "https://skihomewood.com/snowreport/",
    // The page prints the time of the visit as its update, so it has no date.
    read: (text) =>
      onPage(text, (page) => [
        ...[...page.querySelectorAll(".elementor-toggle-title")].map((row) => {
          const [name, , hours = "", status = ""] = row.textContent.split("|");
          return {
            kind: "lift",
            name: tidy(name),
            ...told(tidy(status)),
            hours: tidy(hours),
          };
        }),
        ...[...page.querySelectorAll("[data-level][data-status]")].map(
          (row) => {
            const [name, detail] = row.querySelectorAll("span > span");
            return {
              kind: "trail",
              name: tidy(name.textContent),
              ...told(row.dataset.status),
              groomed: /· Groomed$/.test(tidy(detail.textContent)),
            };
          },
        ),
      ]),
    snow: { base: "Base depth", fresh: "New snow 24h" },
    aliases: {
      // It opened in December 2026 and OpenStreetMap does not have it yet.
      "Homewood Gondola": null,
      // OpenStreetMap shortens one name and misspells the other.
      "Kolby's Escape": "Kolby's",
      "Gilbert's Gulch": "Gilbert's Gluch",
    },
  },
  {
    slug: "mt-hood-skibowl",
    name: "Mt. Hood Skibowl",
    url: "https://skibowl.com/winter-condition-and-lift-status/",
    updated: /report updated (\w+ \d+)/,
    // Lifts have a status. Runs are only listed as groomed, beside their lift.
    read: (text) =>
      onPage(text, (page) => [
        ...[...page.querySelectorAll(".sbc-lifts tbody tr")].map((row) => {
          const [name, status, note = ""] = [...row.children].map((part) =>
              tidy(part.textContent),
            ),
            { open, ...more } = told(status);
          // A note beside an open lift limits it, such as to an hour or to racers.
          return {
            kind: "lift",
            name,
            ...(open && note ? told(null) : { open, ...more }),
          };
        }),
        ...[...page.querySelectorAll(".sbc-groom tbody tr")]
          .filter((row) =>
            /^groomed$/i.test(tidy(row.querySelector(cell(2)).textContent)),
          )
          .flatMap((row) => row.querySelector(cell(3)).textContent.split(","))
          .map((name) => ({
            kind: "trail",
            name: tidy(name),
            open: null,
            groomed: true,
          })),
      ]),
    snow: { base: "Snow Depth", fresh: "New Snow \\(Last 24 Hours\\)" },
    aliases: {
      // A tow named after the park that it serves.
      "West Rope Tow Terrain Park": "West Rope Tow",
      // OpenStreetMap lacks the first, and the second is for tubing.
      "West Learning Conveyor Lift": null,
      "Snow Tube Conveyor Lift": null,
    },
  },
  {
    slug: "diamond-peak",
    name: "Diamond Peak",
    url: "https://www.diamondpeak.com/the-mountain/mountain-report/",
    updated: /UPDATED (\d+\/\d+)/,
    // The page says that "groomed" means open and groomed overnight.
    read: (text) =>
      onPage(text, (page) =>
        [...page.querySelectorAll(".conditions__row")].map((row) => {
          const name = tidy(row.querySelector(".conditions__name").textContent),
            status = tidy(row.querySelector(".conditions__status").textContent);
          if (row.matches(".conditions__row--header"))
            return {
              kind: "lift",
              name: name.replace(/ - .*$/, ""),
              ...told(status),
            };
          const groomed = status === "groomed";
          return {
            kind: "trail",
            name,
            // The parks are "The Village" and the run that they stand on.
            ...(name.startsWith("The Village - ") && { park: true }),
            ...told(groomed ? "open" : status),
            groomed,
          };
        }),
      ),
    // Each row of labels stands above the row of its values.
    snow: (text) =>
      onPage(text, (page) => {
        const under = (label) => {
          const heads = [...page.querySelectorAll("td")].filter(
            (td) => tidy(td.textContent) === label,
          );
          const values =
            heads[0]?.parentElement.nextElementSibling?.querySelector(
              cell(heads[0].cellIndex + 1),
            );
          return centimetres(
            values?.textContent.match(/^\s*([\d.]+)\s*"/)?.[1] ?? null,
            "in",
          );
        };
        return snowfall({
          base: under("Base Depth"),
          max: under("Peak Depth"),
          fresh: under("New Snow 24H Total"),
        });
      }),
    aliases: {
      // The heading above the parks.
      "Terrain Parks": null,
      // OpenStreetMap writes one name apart and misspells the other.
      "Schoolhouse Lift": "School House",
      Corkscrew: "Corkshrew",
    },
  },
  // Utah
  {
    slug: "alta",
    name: "Alta Ski Area",
    url: "https://www.alta.com/lift-terrain-status",
    // The newest change of a lift or run. The other dates belong to the weather.
    updated: (text) =>
      altaStatus(text)
        .liftStatus.lifts.flatMap((lift) => [lift, ...lift.runs])
        .map((row) => row.updated_at)
        .sort()
        .at(-1),
    // A run under two lifts is listed twice. `status` can say "Groomed" for a
    // run that has not opened, so only `open` counts.
    read: (text) =>
      altaStatus(text).liftStatus.lifts.flatMap(({ runs, ...lift }) => [
        {
          kind: "lift",
          name: lift.name,
          ...told(lift.open),
          ...between(lift.opening_at, lift.closing_at),
        },
        ...runs.map(({ name, open, groomed }) => ({
          kind: "trail",
          name,
          ...told(open),
          groomed,
        })),
      ]),
    snow(text) {
      const { base_depth, last24 } = altaStatus(text).conditions;
      return snowfall({
        base: centimetres(base_depth, "in"),
        fresh: centimetres(last24, "in"),
      });
    },
    // OpenStreetMap spells these names differently.
    aliases: {
      "Patsey Marley": "Patsy Marley",
      "3 Bears": "Three Bears",
      "Santa Claus": "Santa Clause",
      "East Baldy Traverse (EBT)": "East Baldy Traverse",
      "Spiney Chutes": "Spiney Chutes Area",
    },
  },
  boyne("brighton", "Brighton Resort", "brightonresort.com", "br", {
    page: "https://www.brightonresort.com/conditions",
    aliases: {
      "My-O-My": "My oh My",
      "Rockin's R": "Rockin' R",
    },
  }),
  {
    slug: "sundance",
    name: "Sundance Mountain Resort",
    url: "https://www.sundanceresort.com/mountain-report/",
    // The time stands beside the weather.
    updated: /Updated (\w{3} \d{1,2}) \d/,
    undated: true,
    groups: [
      ["lift-status", "lift"],
      ["trails-winter", "trail"],
      ["terrain-parks", "trail", true],
    ].map(([id, kind, park]) => ({
      kind,
      park,
      rows: `#${id} tbody tr:not(.operation-status__group)`,
      name: "td:first-child .hdr-three",
      status: ".status-indicator",
      hours: kind === "lift" ? cell(3) : undefined,
    })),
    snow: { base: "Base", fresh: "24hr", before: true },
    aliases: {
      "Center Isle": "Center Aisle",
      "Warren Miller's Beyond The Edge": "Beyond the Edge",
    },
  },
  {
    slug: "beaver-mountain",
    name: "Beaver Mountain",
    url: "https://www.skithebeav.com/mountain/conditions/",
    updated: /Today['’]s Mountain Conditions\s*(\d{1,2}\/\d{1,2}\/20\d\d)/,
    // Each run has one mark, and the page counts the groomed runs as open.
    read: (text) =>
      onPage(text, (page) =>
        [
          ...page.querySelectorAll(
            ".lifts .accordion-item > a, .list_trails li",
          ),
        ].map((row) => {
          const status = tidy(row.querySelector("span").textContent),
            groomed = /^groomed$/i.test(status);
          return {
            kind: row.matches("a") ? "lift" : "trail",
            name: ownText(row),
            // The parks have a rating of their own.
            ...(row.matches(".terrain") && { park: true }),
            ...told(groomed ? "open" : status),
            groomed,
          };
        }),
      ),
    snow: { base: "Current Depth", fresh: "24 Hours" },
    aliases: { "Rodeo Grounds": "Rodeo Grounds Terrain Park" },
  },
  ...community,
  ...midwest,
  {
    slug: "montana-snowbowl",
    aliases: {
      "LaVALLE Double Chair": "LaVelle Creek Chair",
      'Il Cesso"Outhouse"': "Il Cesso",
      "Come On Down": "Come One Down",
    },
    name: "Montana Snowbowl",
    url: "https://www.montanasnowbowl.com/trails-report/index.php",
    updated: (text) =>
      onPage(text, (page) => page.querySelector(".updated")?.textContent),
    read: (text) =>
      onPage(text, (page) =>
        [...page.querySelectorAll("table tbody tr")].flatMap((row) => {
          const cells = [...row.querySelectorAll("td")].map((td) =>
            tidy(td.textContent),
          );
          const [name, status, condition] = cells;
          if (!name) return [];
          if (cells.length === 2)
            return [{ kind: "lift", name, ...told(status) }];
          if (cells.length !== 4) return [];
          return [
            {
              kind: "trail",
              name,
              ...told(status),
              groomed: /^groomed$/i.test(condition),
            },
          ];
        }),
      ),
  },
  {
    slug: "red-lodge-mountain",
    name: "Red Lodge Mountain",
    url: "https://www.redlodgemountain.com/mountain/snow-report/",
    updated: (text) =>
      onPage(
        text,
        (page) => page.querySelector("#sr-page-title .left")?.textContent,
      ),
    groups: [
      {
        kind: "lift",
        rows: ".chair-header",
        name: "h2",
        status: attribute(".chair-status img", "alt"),
        // The schedule of the day stands beside the status.
        hours: (row) =>
          tidy(row.querySelector(".chair-schd")?.textContent ?? "").match(
            /^open\s*hrs:\s*(.+)$/i,
          )?.[1],
      },
      {
        kind: "trail",
        rows: ".run",
        name: ".run-name",
        status: attribute(".run-status img", "alt"),
        groomed:
          '.run-groomed img[alt="groomed_am"], .run-groomed img[alt="groomed"]',
        park: /terrain park/i,
      },
    ],
  },
  {
    slug: "blacktail-mountain",
    aliases: { "Independance Park": "Independence Park" },
    name: "Blacktail Mountain Ski Area",
    url: "https://adventure.blacktailmountain.com/wp-json/blacktail/v1/mountain-report",
    page: "https://adventure.blacktailmountain.com/mountain-report/",
    selectReport(text) {
      const report = JSON.parse(text);
      if (report.success !== true) throw new Error("No report from Blacktail");
      return report;
    },
    updated: ({ conditions }) => conditions.reportDate,
    read: ({ lifts, grooming = [] }) => [
      ...lifts.map(({ name, status }) => ({
        kind: "lift",
        name,
        ...told(status),
      })),
      ...grooming.map(({ name, groomed }) => ({
        kind: "trail",
        name,
        open: null,
        groomed: groomed === true,
      })),
    ],
    snow: ({ conditions }) =>
      snowfall({
        base: centimetres(conditions.baseDepth, "in"),
        fresh: centimetres(conditions.snow24, "in"),
      }),
  },
  {
    slug: "schweitzer",
    name: "Schweitzer",
    page: "https://www.schweitzer.com/mountain-info/mountain-report",
    // The other areas hold cross-country trails and activities.
    ...sharedPowder("Schweitzer", ["Schweitzer Bowl", "Outback Bowl"]),
    aliases: {
      "Sunnyside Double": "Sunny Side",
      // The map names one section and keeps the rest under the plain name.
      "G-3 (lower)": "G-3",
      "Kaniksu (lower)": "Kaniksu",
      "Sam's Alley (upper)": "Sam's Alley",
      "Stiles (upper)": "Stiles",
      // Spelling, and the letter of a chute
      "Jimmy's Run (lower)": "Jimmie's Run (J.R.)",
      "Jimmy's Run (upper)": "Jimmie's Run (J.R.)",
      "Bud's Chute (B)": "Bud's Chute",
      "K-MAC's (D)": "K-Mac's",
    },
  },
  ...idaho,
  ...southwest,
].map((source) => ({
  provider: source.slug,
  ...source,
  aliases: { ...spellings[source.slug], ...source.aliases },
}));

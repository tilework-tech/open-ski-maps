// Where each mountain's status comes from, and how to read it. A source works
// only while its provider in providers.json has the status "wired".
//
// - `groups`: the rows of the page. See readStatus in read.mjs.
// - `read`: for pages that rows cannot describe. Returns { kind, name, open }.
// - `updated`: finds the date of the report in the text of the page. A report that
//   is a few days old is not used.
// - `page`: where to send people, when `url` is a widget or data file.
// - `aliases`: names in the report that differ from the map, or null for
//   something that the map does not show. Never guess one.
import { nextData, onPage, tidy, verdict, wording } from "./read.mjs";

// Cell of a table row, counted from one.
const cell = (n) => `td:nth-child(${n})`;
const table = (rows, kind, name, status, more) => ({
  kind,
  rows,
  name: cell(name),
  status: cell(status),
  ...more,
});

// Report widgets that several resorts embed.
const widget = {
  updated: /Updated:?\s*(.{0,40})/,
  groups: ["lift", "trail"].map((kind) => ({
    kind,
    rows: `.SnowReport-section--${kind}s .SnowReport-feature`,
    name: ".SnowReport-feature-title",
    status: ".SnowReport-item-status",
  })),
};
const pgri = {
  groups: [
    { kind: "lift", name: '[data-title="Lift Name"]' },
    { kind: "trail", name: '[data-title="Run Name"]' },
  ].map((group) => ({
    ...group,
    rows: "tr",
    // The icon beside a closed run is a tick too, so only the class counts.
    open: 'td[data-title="Status"].open',
    closed: 'td[data-title="Status"].closed',
  })),
};
const slopeAccess = {
  groups: ["slope", "trail"].map((name) => ({
    kind: name === "slope" ? "lift" : "trail",
    rows: `.${name}-access-name`,
    name: "strong",
    open: '.status-icon[src*="green-check"]',
    closed: '.status-icon[src*="red-x"]',
    clean: /:$/,
  })),
};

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
        return name ? [{ kind: "any", name, open: wording(status) }] : [];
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
              open: wording(block),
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
        const row = { kind: "any", name, open: part.matches(open) };
        name = undefined;
        return row.name ? [row] : [];
      },
    );
  });
/** The word of a status field. Words such as "scheduled" are no answer. */
const word = (status) => ({ open: true, closed: false })[status] ?? null;

/** Names that the report and the map spell differently. A person checked each one. */
const spellings = {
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
};

export const sources = [
  // Vermont
  {
    slug: "smugglers-notch",
    name: "Smugglers’ Notch Resort",
    url: "https://www.smuggs.com/conditions/winter-report/",
    groups: [
      {
        kind: "any",
        rows: ".facility-report_item",
        name: ".facility-report_title",
        status: ".facility-report_status",
        clean: /\s+open \d.*$/i,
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
    url: "https://snow.boltonvalley.com/snow-report/snow/snow-report/",
    page: "https://www.boltonvalley.com/winter/trail-maps-snow-reports/snow-reports/",
    ...widget,
  },
  {
    slug: "burke",
    name: "Burke Mountain",
    url: "https://www.skiburke.com/the-mountain/weather-conditions",
    groups: [
      {
        kind: "lift",
        rows: "tr.el-item",
        name: "td:first-child",
        open: '[uk-icon*="circle-check"]',
        closed: '[uk-icon*="x-square"]',
      },
      {
        kind: "trail",
        rows: "tr.el-item",
        name: cell(2),
        clean: /\(Race Training\)$/,
        open: '[uk-icon*="circle-check"]',
        closed: '[uk-icon*="x-square"]',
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
    updated: /\w+day, (\w+ \d+)\w*, \d+:\d+\s*[AP]M/,
    groups: [
      {
        kind: "any",
        rows: ".node--type-lift-trail",
        name: ".title",
        status: ".status",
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
        ...lifts.map(({ title, liftStatus }) => ({
          kind: "lift",
          name: title,
          open: word(liftStatus),
        })),
        // A run lists what is true of it. The site shows one without "open" as
        // closed, unless it waits for an inspection.
        ...trails.map(({ title, trailStatus }) => ({
          kind: "trail",
          name: title,
          open: trailStatus.includes("open")
            ? true
            : trailStatus.includes("pendingInspection")
              ? null
              : false,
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
      open: ".gg-condition-pill.is-open",
      closed: ".gg-condition-pill.is-closed",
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
    // Every status is for this minute. After hours most turn into "out of
    // period" or "forecast", which say nothing about the day.
    read: (text) => {
      const { lifts, trailsByName } = JSON.parse(text).data;
      return [
        ["lift", lifts],
        ["trail", trailsByName],
      ].flatMap(([kind, features]) =>
        Object.values(features).map(({ name, openingStatus }) => ({
          kind,
          name,
          open: { OPEN: true, CLOSED: false }[openingStatus] ?? null,
        })),
      );
    },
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
          open: Status.Open,
        })),
      );
    },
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
            const open = { Yes: true, No: false }[cells[2]] ?? null;
            return { kind, name: cells[0], open };
          }),
        ),
      ),
  },
  {
    slug: "powder-ridge",
    name: "Powder Ridge Mountain Park & Resort",
    url: "https://powderridgepark.com/trail-report/",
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
    groups: [{ kind: "any", rows: ".grid-item", status: ".status-icon" }],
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
    groups: [table("tr", "any", 1, 2)],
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
        open: ".trailStatus.Open",
        closed: ".trailStatus.Closed",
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
              open: verdict(/\d[AP]M/i.test(title), /closed$/i.test(title)),
            };
          return {
            kind: "trail",
            name: title,
            open: verdict(
              !!day?.querySelector(".fa-check-square"),
              !!day?.querySelector(".fa-times, .fa-window-close"),
            ),
          };
        }),
      ),
  },
  {
    slug: "cataloochee",
    name: "Cataloochee Ski Area",
    url: "https://cataloochee.com/the-mountain/snow-report/",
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
        open: ".cf26-chip--open",
        closed: ".cf26-chip--closed",
      },
    ],
  },
  {
    slug: "centre-de-ski-le-relais",
    name: "Le Relais",
    url: "https://www.skirelais.com/hiver/pistes-conditions-de-neige/",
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
      clean: /\s*\(sous-bois\)$/i,
    })),
  },
  {
    slug: "petit-chamonix",
    name: "Petit Chamonix",
    url: "https://petitchamonix.com/2026/conditions-des-pentes/",
    updated: /MISE À JOUR LE : (\S+)/,
    groups: [
      {
        kind: "trail",
        rows: "tr",
        name: ".nom",
        open: ".jour.ok",
        closed: ".jour.not-ok",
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
      },
    ],
  },
  {
    slug: "mont-grand-fonds",
    name: "Mont Grand-Fonds",
    url: "https://montgrandfonds.com/fr/live",
    updated: /Conditions pour le (.{0,40})/,
    groups: [
      {
        kind: "any",
        rows: ".mgf_liveInfo_item:has(.mgf_opening)",
        name: ".mgf_liveInfo_name",
        open: ".mgf_opening-open",
        closed: ".mgf_opening-close",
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
        rows: "li.item",
        name: ".title .name",
        open: '.status[data-tippy^="Ouvert"]',
        closed: '.status[data-tippy^="Fermé"]',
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
            open: verdict(
              !!row.querySelector(".services_status_icon_available"),
              !!row.querySelector(".services_status_icon_unavailable"),
            ),
          }))
          .filter((row) => /^(télé|tapis)/i.test(row.name));
      }),
  },
  {
    slug: "ski-montcalm",
    name: "Ski Montcalm",
    url: "https://skimontcalm.com/conditions-en-montagne/",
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
              open: IsDay ? IsDayOpen : null,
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
    groups: [table("tr", "trail", 1, 3)],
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
        open: ".status-open:not(.w-condition-invisible)",
        closed: ".status-closed:not(.w-condition-invisible)",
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
    updated: /Last Updated:?\s*(.{0,60})/i,
    groups: [
      {
        kind: "any",
        rows: "tr",
        name: ".conditions__table__title > span",
        status: ".conditions__table__status_inline",
        clean: /^\d+[A-Z]?\./,
      },
    ],
    aliases: {
      Beginner: "Débutant",
    },
  },
].map((source) => ({
  provider: source.slug,
  ...source,
  aliases: { ...spellings[source.slug], ...source.aliases },
}));

# Live lift and trail status

A map opens with an illustrative sample of lift and trail status. When the site has live status for that mountain, the map shows it instead, with a link to the source and the time it was checked.

[Refresh](#refresh) · [Publish](#publish) · [Rules for sources](#rules-for-sources) · [Add a source](#add-a-source) · [Coverage](#coverage)

## Refresh

```sh
npm run live:ops                                   # every approved source, into .cache/live/ops
npm run live:ops -- --only burke,cannon --names    # some mountains, with the names that did not match
npm run live:ops -- --out dist/live/ops            # into a build, to try it with npm run preview
```

A run reads each page once and writes `<slug>.json` for each mountain, and `index.json` with the mountains that have a file. It takes under a minute.

A source that fails keeps its last file and does not stop the others. A run refuses a report when:

- robots.txt disallows the page, or the server refuses robots.txt
- the page redirects to another website
- the report has a date and is more than two days old
- the page has no status, or too few of its names match the map

## Publish

**Nothing publishes live status yet.** Until something does, every map keeps its sample. This is the proposed job, which needs approval because it is a recurring schedule and a change to the workflows:

| Part | Proposal |
| --- | --- |
| Command | `npm ci`, `npm run live:ops`, then `aws s3 sync .cache/live/ops "s3://$BUCKET/live/ops" --cache-control "public,max-age=300"` |
| Cadence | Every 2 hours from 6:00 to 20:00 Eastern, December to April |
| Where | A GitHub Actions workflow on `main` with the deploy role. Never from a computer. |
| Before the sync | Copy the published `live/ops` folder into `.cache/live/ops`, so that a failed source keeps its last file |

The `deploy` workflow removes files that are not in the build, so it would remove published status until the next refresh. Add `--exclude "live/ops/*"` to its last sync at the same time.

Do not poll more often. Most resorts update once or twice a day. The website drops status that is more than 12 hours old or from the day before, so a map shows its sample from midnight until the first refresh of the day.

## What a file holds

```json
{
  "illustrative": false,
  "fetchedAt": "2026-12-27T17:00:00.000Z",
  "reportedOn": "2026-12-27",
  "source": "Example Mountain",
  "sourceUrl": "https://example.com/report",
  "today": {
    "lifts": { "204726132": { "open": true } },
    "closedTrails": ["255900833"],
    "unreportedTrails": ["255901786"]
  }
}
```

The keys are feature IDs from the map. A lift that is missing, or a trail in `unreportedTrails`, has no status. Its card says "Status not reported". The map still draws it as open, because there is no third line style. Words such as "on hold", "scheduled" and "open Friday" are not a status either. For a report with day and night columns, the file holds the day.

`reportedOn` is the date that the report gives. About half of the sources give none, and the map then says "undated report". A page left over from last season would look the same, so compare undated sources with the resort's home page before the season starts.

Live files are the resorts' reports, so they stay out of this repository and out of its licenses. Only the facts are kept: a name, matched to a map ID, and whether it is open.

## Rules for sources

1. Read robots.txt and the website terms before writing any code. Look for terms in the footer, on the policy pages and inside embedded documents. Several resorts here publish theirs only in a Termly frame, and others only two pages deep.
2. Leave out a provider whose terms prohibit automated access, limit use to personal or noncommercial use, or prohibit reuse. Leave out one whose terms cannot be read.
3. Never work around a firewall, a key or a robots.txt rule. A refusal is an answer.
4. Record the verdict in [providers.json](../pipeline/live/ops/providers.json). The fetcher contacts only providers with the status `wired`.

The absence of terms is not a permission. For those sources the basis is that robots.txt allows the page and that the file keeps only facts. If a provider objects, set its status to `blocked`, remove its source and delete its published file.

Terms change. Check them again before each season.

## Add a source

1. Add the verdict to [providers.json](../pipeline/live/ops/providers.json).
2. Add the page to [sources.mjs](../pipeline/live/ops/sources.mjs). Most need only selectors.
3. Run it with `--only <slug> --names`. Read every match and compare the counts with the page.
4. Add an alias only when the page or the map proves that two names are one feature. Without proof, leave the name unmatched.
5. Run `node pipeline/live/ops/coverage.mjs` to update the tables below.

## Coverage

These tables come from [providers.json](../pipeline/live/ops/providers.json). A mountain that is missing here has not been surveyed. "None found" means that the survey found no website terms.

<!-- coverage: start -->

Checked 2026-12-27.

### Allowed and wired

82 mapped mountains.

| Provider | Mountains | Basis | Terms | Ask |
| --- | --- | --- | --- | --- |
| Smugglers’ Notch Resort | smugglers-notch | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.smuggs.com/resort-policies/) | [Contact](https://www.smuggs.com/contact-us/) |
| Bolton Valley Resort | bolton-valley | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.boltonvalley.com/the-resort/contact-us/) |
| Burke Mountain | burke | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.skiburke.com/privacy-policies) | [Contact](https://www.skiburke.com/plan-your-trip/contact-us) |
| Jay Peak Resort | jay-peak | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://jaypeakresort.com/resort/policies) | [Contact](https://jaypeakresort.com/resort/contact) |
| Saskadena Six | saskadena-six | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.saskadenasix.com/contact-us) |
| Cannon Mountain | cannon | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.cannonmt.com/policies) | [Contact](https://www.cannonmt.com/contact-us) |
| Gunstock Mountain Resort | gunstock | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.gunstock.com/policies/policies/terms-conditions) | [Contact](https://www.gunstock.com/contact) |
| King Pine Ski Area | king-pine | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.kingpine.com/) |
| Ragged Mountain Resort | ragged-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.raggedmountainresort.com/about/) |
| Tenney Mountain Resort | tenney | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://skitenney.com/contact) |
| Waterville Valley Resort | waterville-valley | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.waterville.com/contact-ski-patrol) |
| Granite Gorge Mountain Park | granite-gorge | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://granitegorge.com/contact/) |
| Saddleback Mountain | saddleback | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.saddlebackmaine.com/terms-of-use/) | [Contact](https://www.saddlebackmaine.com/contact/) |
| Titcomb Mountain | titcomb-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.titcombmountain.com/) |
| Big Rock Mountain | big-rock-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://bigrockmaine.com/about-big-rock/contact-us/) |
| Big Moose Mountain | big-moose-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://skibigmoose.com/contact-us) |
| Otis Ridge | otis-ridge | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://otisridge.com/contact-us/) |
| Wachusett Mountain | wachusett-mountain | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.wachusett.com/termsandconditions/) | [Contact](https://www.wachusett.com/contact-us/) |
| Mohawk Mountain | mohawk-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.mohawkmtn.com/contact/) |
| Powder Ridge Mountain Park & Resort | powder-ridge | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://powderridgepark.com/terms-conditions/) | [Contact](https://powderridgepark.com/about-us/contact-us/) |
| Mount Peter | mount-peter | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://mtpeter.com/policies) | [Contact](https://mtpeter.com/contact/) |
| Bristol Mountain | bristol-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.bristolmountain.com/) |
| Buffalo Ski Center | buffalo-ski-club | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.buffaloskicenter.com/contact-us/) |
| Holiday Valley | holiday-valley | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.holidayvalley.com/policies/) | [Contact](https://www.holidayvalley.com/contact-us/) |
| Labrador and Song Mountains | labrador-mountain, song | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.skicny.com/contact-us/) |
| Royal Mountain Ski Area | royal-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.royalmountain.com/contact-1) |
| Swain Resort | swain-ski-snowboard | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://swain.com/contact/) |
| West Mountain | west-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://westmountain.com/contact-us/) |
| Camelback Mountain | camelback | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.camelbackresort.com/contact) |
| Montage Mountain Resorts | montage-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.montagemountainresorts.com/contact/) |
| Ski Sawmill | ski-sawmill-family | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://skisawmill.com/) |
| Spring Mountain Adventures | spring-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://springmountainadventures.com/contact/) |
| Tussey Mountain | tussey-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://tusseymountain.com/contact) |
| Wisp Resort | wisp | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.wispresort.com/about-wisp/) |
| Canaan Valley Resort | canaan-valley | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.canaanresort.com/contact-directions) |
| Timberline Mountain | timberline-mountain | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://timberlinemountain.com/terms-conditions/) | [Contact](https://timberlinemountain.com/contact/) |
| Wintergreen Resort | wintergreen | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.wintergreenresort.com/) |
| Appalachian Ski Mountain | appalachian-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://appskimtn.com/contact-us) |
| Beech Mountain Resort | beech | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.beechmountainresort.com/contact/) |
| Cataloochee Ski Area | cataloochee | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://cataloochee.com/) |
| Hatley Pointe | hatley-pointe | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://hatleypointe.com/contact/) |
| Belle Neige | belle-neige | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://belleneige.com/nous-joindre/) |
| Camp Fortune | camp-fortune | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://campfortune.com/fr/contact/) |
| Le Relais | centre-de-ski-le-relais | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.skirelais.com/nous-joindre/) |
| Le Massif de Charlevoix | le-massif | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.lemassif.com/fr/conditions_generales) | [Contact](https://www.lemassif.com/fr/contactez-nous) |
| Petit Chamonix | petit-chamonix | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://petitchamonix.com/2026/contact/) |
| Mont Adstock | mont-adstock | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://montadstock.ca/termes-politiques-conditions/) | [Contact](https://montadstock.ca/) |
| Mont Cascades | mont-cascades-ski | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://montcascades.ca/ski/contact-us/) |
| Mont Grand-Fonds | mont-grand-fonds | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://montgrandfonds.com/) |
| Mont Lac-Vert | mont-lac-vert | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.montlacvert.com/) |
| Mont-Orford | mont-orford | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://montorford.com/fr-ca/politique-de-confidentialit%C3%A9) | [Contact](https://montorford.com/fr-ca/nous-joindre-golf/) |
| Mont Rigaud | mont-rigaud | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://montrigaud.com/politiques-termes-et-conditions/) | [Contact](https://montrigaud.com/contact/) |
| Mont Ste-Marie | mont-ste-marie | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://montstemarie.com/policies/terms-of-service) | [Contact](https://montstemarie.com/pages/contact) |
| Parc du Mont-Saint-Mathieu | parc-du-mont-saint-mathieu | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://montstmathieu.com/termes-et-conditions/) | [Contact](https://montstmathieu.com/nous-joindre/) |
| Ski Montcalm | ski-montcalm | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://skimontcalm.com/contact/) |
| Les Sommets | sommet-saint-sauveur, ski-mont-gabriel, ski-morin-heights, sommet-olympia, sommet-edelweiss | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.sommets.com/fr/planifier-sa-visite/politiques-et-conditions/) | [Contact](https://www.sommets.com/fr/nous-joindre/) |
| Ski Saint-Bruno | ski-saint-bruno | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://skisaintbruno.ca/termes-conditions/) | [Contact](https://skisaintbruno.ca/nous-joindre/) |
| Val Saint-Côme | station-touristique-val-saint-come | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.valsaintcome.com/nous-joindre) |
| Pin Rouge | pin-rouge | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.pinrouge.com/nousjoindre) |
| Brimacombe | brimacombe | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://brimacombe.ca/terms-conditions/) | [Contact](https://brimacombe.ca/contact-us/) |
| Calabogie Peaks | calabogie-peaks | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://calabogie.com/lift-ticket-terms-conditions/) | [Contact](https://calabogie.com/contact/) |
| Craigleith Ski Club | craigleith-ski-club | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://craigleith.com/) |
| Glen Eden | glen-eden | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://gleneden.on.ca/terms-conditions/) | [Contact](https://gleneden.on.ca/) |
| Loch Lomond | loch-lomond | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.lochlomond.ca/privacy-policy/) | [Contact](https://www.lochlomond.ca/contact/) |
| Mount Dufour | mount-dufour | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.mountdufour.com/index.php/contact-us) |
| Mount Evergreen | mount-evergreen | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.skikenora.ca/contact-us/) |
| Ski Lakeridge | ski-lakeridge | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://ski-lakeridge.com/contact/) |
| Mansfield Ski Club | mansfield-ski-club | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.mansfieldskiclub.com/contact/) |
| Searchmont Resort | searchmont-resort | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://searchmont.com/contact/) |
| The Heights Ski & Country Club | the-heights-ski-country-club | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://theheights.ski/terms-of-use/) | [Contact](https://theheights.ski/contact-us/) |
| Crabbe Mountain | crabbe-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.crabbemountain.com/contact-us/) |
| Marble Mountain | marble-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://skimarble.com/contact/) |
| White Hills Resort | white-hills | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.whitehillsresort.com/contact) |
| Mont Farlagne | mont-farlagne | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://republiknature.com/nous-joindre/) |
| Poley Mountain | poley-mountain | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.poleymountain.com/contact-us/) |
| Ski Wentworth | ski-wentworth | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://www.skiwentworth.ca/contact-us-group) |
| Sugarloaf Provincial Park | sugarloaf-provincial-park | robots.txt allows the page. The site publishes no website terms. | None found | [Contact](https://parcsugarloafpark.ca/contact/) |

### Allowed only with a key or an agreement

1 mapped mountain.

| Provider | Mountains | Basis | Terms | Ask |
| --- | --- | --- | --- | --- |
| SnoCountry | – | The feed needs a key and an agreement. Ski Maine and others take their reports from it. | [Terms](https://snocountry.com/privacy-policy-terms) | [Contact](https://snocountry.com/) |
| OpenSnow | – | Terms prohibit automated access. A data licence is available. | [Terms](https://support.opensnow.com/legal/terms) | [Contact](https://support.opensnow.com/legal/partnerships) |
| Lumiplan (Skiplan) | – | Runs the status systems of many resorts. Its terms allow personal use only. | [Terms](https://www.lumiplan.com/mentions-legales) | [Contact](https://www.lumiplan.com/) |
| Snowbird | snowbird | Invites AI agents to read its lift and trail tables, but does not say that they may be published. The terms of its owner, POWDR, prohibit automated access and reuse without permission. Ask first. Checked 2026-12-29. | [Terms](https://www.powdr.com/terms/) | [Contact](https://www.snowbird.com/contact/) |

### Blocked by terms, robots.txt or a firewall

102 mapped mountains.

| Provider | Mountains | Basis | Terms | Ask |
| --- | --- | --- | --- | --- |
| Vail Resorts (Epic) | attitash, big-boulder-ski-resort-area, boston-mills, brandywine, breckenridge, crotched-mountain, hidden-valley, hunter-mountain, jack-frost, laurel-mountain, liberty, mount-snow, mount-sunapee, okemo, roundtop, seven-springs, stowe, whitetail, wildcat | Terms allow one copy for personal, noncommercial use only. | [Terms](https://www.epicpass.com/policies) | [Contact](https://www.vailresorts.com/) |
| Alterra Mountain Company (Ikon) | blue-mountain, crystal-mountain, mammoth-mountain, mont-tremblant, snowshoe-mountain, stratton, sugarbush | Terms prohibit bots, scraping and aggregation. The status feed requires a key. On 2026-12-29 Mammoth allowed the report in robots.txt and Crystal returned a challenge. | [Terms](https://www.alterramtn.co/en/terms-of-use) | [Contact](https://www.alterramtnco.com/) |
| POWDR (Mt. Bachelor) | mt-bachelor | On 2026-12-29 robots.txt allowed the report. Section 5 of the terms prohibits automated collection and restricts use to personal, noncommercial purposes. | [Terms](https://www.powdr.com/terms/) | [Contact](https://www.mtbachelor.com/culture/community/contact-us/) |
| Boyne Resorts | loon, pleasant-mountain, sugarloaf, sunday-river | Terms prohibit scraping, crawling and automated data extraction. | [Terms](https://www.boyneresorts.com/terms-and-conditions) | [Contact](https://www.boyneresorts.com/) |
| Killington and Pico | killington, pico | Terms prohibit automated access. This survey did not contact Killington. | [Terms](https://picomountain.com/terms-of-use) | [Contact](https://picomountain.com/media-contact) |
| Olympic Regional Development Authority | belleayre, gore, whiteface | The firewall refuses an identified program, even for robots.txt. | None found | [Contact](https://orda.org/) |
| Resorts of the Canadian Rockies | mont-sainte-anne, station-touristique-stoneham | Terms prohibit reproduction and redistribution without written permission. | [Terms](https://skircr.com/legal/privacy-policy/) | [Contact](https://mont-sainte-anne.com/nous-joindre/) |
| Elk Mountain Ski Resort | elk-mountain | Terms prohibit automated access or scraping. | [Terms](https://www.elkskier.com/terms-and-conditions/) | [Contact](https://www.elkskier.com/contact-us/) |
| Mountain Creek | mountain-creek | Terms prohibit automated access or scraping. | [Terms](https://mountaincreek.com/terms) | [Contact](https://mountaincreek.com/contact/) |
| Ski Sundown | ski-sundown | Terms prohibit automated access or scraping. | [Terms](https://skisundown.com/terms-conditions/) | [Contact](https://skisundown.com/contact-us/) |
| Thunder Ridge Ski Area | thunder-ridge | Terms prohibit automated access or scraping. | [Terms](https://thunderridgeski.com/terms-conditions/) | [Contact](https://thunderridgeski.com/the-mountain/contact/) |
| Winterplace Ski Resort | winterplace | Terms prohibit automated access or scraping. | [Terms](https://winterplace.com/terms-conditions) | [Contact](https://winterplace.com/contact-us) |
| Ski Bradford | ski-bradford | Terms prohibit automated access or scraping. | [Terms](https://skibradford.com/terms-and-conditions/) | [Contact](https://skibradford.com/contact-us/) |
| Snow Trails | snow-trails | Terms prohibit automated access or scraping. | [Terms](https://www.snowtrails.com/footer/terms-of-use) | [Contact](https://www.snowtrails.com/contact-us) |
| Bryce Resort | bryce | Terms prohibit automated access or scraping. | [Terms](https://bryceresort.com/terms-and-conditions) | [Contact](https://bryceresort.com/contact) |
| Cape Smokey | cape-smokey | Terms prohibit automated access or scraping. | [Terms](https://www.capesmokey.ca/terms-conditions/) | [Contact](https://www.capesmokey.ca/contacts/) |
| Cranmore Mountain Resort | cranmore | Terms prohibit automated access or scraping. | [Terms](https://cranmore.com/terms-and-conditions) | [Contact](https://www.cranmore.com/) |
| Greek Peak | greek-peak | Terms prohibit automated access or scraping. | [Terms](https://www.greekpeak.net/about-greek-peak/terms-conditions/) | [Contact](https://www.greekpeak.net/about-greek-peak/contact-us/) |
| Massanutten Resort | massanutten | Terms prohibit automated access or scraping. | [Terms](https://www.massresort.com/about/terms-of-use/) | [Contact](https://www.massresort.com/contact/) |
| Mount Abram | mount-abram | Terms prohibit automated access or scraping. | [Terms](https://www.mtabram.com/terms-conditions/) | [Contact](https://www.mtabram.com/about/contact-us/) |
| Ober Mountain | ober-mountain | Terms prohibit automated access or scraping. | [Terms](https://www.obergatlinburg.com/terms-of-use) | [Contact](https://www.obergatlinburg.com/contact-us) |
| Plattekill Mountain | plattekill | Terms prohibit automated access or scraping. | [Terms](https://plattekill.com/terms-and-conditions/) | [Contact](https://plattekill.com/contact/) |
| Ski La Réserve | ski-la-reserve | Terms prohibit automated access or scraping. | [Terms](https://skilareserve.com/conditions/) | [Contact](https://skilareserve.com/nous-joindre) |
| Windham Mountain | windham-mountain | Terms prohibit automated access or scraping. | [Terms](https://www.windhammountainclub.com/privacy-policy/) | [Contact](https://www.windhammountainclub.com/membership-contact-us/) |
| Antoine Mountain | antoine-mountain | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://antoinemountain.ca/pages/terms-conditions) | [Contact](https://antoinemountain.ca/pages/contact-us) |
| Bear Creek Mountain Resort | bear-creek-mountain-resort-ski-slopes | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://www.bcmountainresort.com/policies/) | [Contact](https://www.bcmountainresort.com/contact-us/) |
| Berkshire East | berkshire-east | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://berkshireeast.com/?view=article&id=54:privacy-policy/) | [Contact](https://berkshireeast.com/the-resort/contact-us) |
| Bousquet Mountain | bousquet-mountain | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://bousquetmountain.com/terms-and-conditions/) | [Contact](https://bousquetmountain.com/contact/) |
| Bretton Woods | bretton-woods | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://www.brettonwoods.com/copyright/) | [Contact](https://www.brettonwoods.com/contact-us/) |
| Bromley Mountain | bromley | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://bromley.com/terms--conditions) | [Contact](https://bromley.com/contact-us) |
| Bromont | bromont | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://www.bromontmontagne.com/conditions-dutilisations/) | [Contact](https://www.bromontmontagne.com/nous-joindre/) |
| Catamount Mountain | catamount | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://catamountski.com/?view=article&id=86:privacy-policy) | [Contact](https://catamountski.com/contact-us) |
| Horseshoe Valley Resort | horseshoe-valley | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://freed.com/disclaimer/) | [Contact](https://horseshoeresort.com/contact-us/) |
| Mont Sutton | mont-sutton | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://montsutton.com/politique-de-confidentialite/) | [Contact](https://montsutton.com/nous-joindre/) |
| Nashoba Valley Ski Area | nashoba-valley | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://skinashoba.com/terms/) | [Contact](https://skinashoba.com/) |
| Owl's Head | owls-head | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://owlshead.com/conditions-dutilisation/) | [Contact](https://owlshead.com/coordonnees/) |
| Ski Butternut | ski-butternut | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://skibutternut.com/legal-safety/terms-conditions) | [Contact](https://skibutternut.com/contact) |
| Ski Garceau | ski-garceau | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://skigarceau.com/mentions-legales/) | [Contact](https://skigarceau.com/contact/) |
| Snow Valley Ski Resort | snow-valley | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://www.skisnowvalley.com/website/terms/) | [Contact](https://www.skisnowvalley.com/about/contact/) |
| Station du Mont Gleason | station-du-mont-gleason | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://www.montgleason.ca/confidentialite/conditions-utilisation/) | [Contact](https://www.montgleason.ca/contact/) |
| Station touristique du Massif du Sud | station-touristique-du-massif-du-sud | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://massifdusud.net/fr/page/mentions-legales) | [Contact](https://massifdusud.net/fr/contact) |
| Boyce Park Ski Area | boyce-park | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://www.alleghenycounty.us/Site-Footer/Disclaimers-and-Privacy-Policy) | [Contact](https://www.alleghenycounty.us/Services/Human-Services-DHS/Contact-DHS) |
| Hockley Valley Resort | hockley-valley | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://hockley.com/privacy-policy/) | [Contact](https://hockley.com/contact/) |
| Mont Fortin | mont-fortin | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://montfortin.saguenay.ca/avis-juridiques) | [Contact](https://montfortin.saguenay.ca/nous-joindre) |
| Saw Creek Estates Ski Area | saw-creek-estates | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://sawcreek.org/terms-of-service/) | [Contact](https://sawcreek.org/community-contacts/) |
| Titus Mountain | titus-mountain | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://www.titusmountain.com/termsandconditions) | [Contact](https://www.titusmountain.com/contact) |
| Woods Valley | woods-valley | Terms limit the content to personal use or prohibit reuse without written permission. | [Terms](https://woodsvalleyskiarea.com/policies-and-faqs/) | [Contact](https://woodsvalleyskiarea.com/contact-us/) |
| Proctor Ski Area | proctor | The website refuses an identified program. (403) | None found | [Contact](https://www.proctoracademy.org/) |
| Ascutney Outdoors | ascutney-outdoors | The website refuses an identified program. (403) | None found | [Contact](https://www.ascutneyoutdoors.org/) |
| Blue Knob All Seasons Resort | blue-knob | The website refuses an identified program. (403) | None found | [Contact](https://blueknob.com/) |
| Jiminy Peak | jiminy-peak | The website refuses an identified program. (403) | None found | [Contact](https://www.jiminypeak.com/) |
| Mad River Glen | mad-river-glen | The website refuses an identified program. (403) | None found | [Contact](https://www.madriverglen.com/) |
| Mount Pleasant of Edinboro | mount-pleasant-of-edinboro | The website refuses an identified program. (403) | None found | [Contact](https://www.skimountpleasant.com/) |
| Oak Mountain Ski Center | oak-mountain | The website refuses an identified program. (403) | None found | [Contact](https://oakmountainski.com/) |
| Pats Peak | pats-peak | The website refuses an identified program. (403) | None found | [Contact](https://www.patspeak.com/) |
| Peek'n Peak Ski Area | peekn-peak | The website refuses an identified program. (403) | None found | [Contact](https://pknpk.com/) |
| Shawnee Mountain | shawnee-mountain | The website refuses an identified program. (403) | None found | [Contact](https://shawneemt.com/) |
| Sugar Mountain Resort | sugar | The website refuses an identified program. (403) | None found | [Contact](https://skisugar.com/) |
| The Homestead Ski Area | the-homestead | The website refuses an identified program. (403) | None found | [Contact](https://www.omnihotels.com/) |
| The Hideout | the-hideout | The website refuses an identified program. (403 for robots.txt) | None found | [Contact](https://hideoutassoc.com/) |
| Devil's Glen Country Club | devils-glen-country-club | The website refuses an identified program. (403 for robots.txt) | None found | [Contact](https://www.devilsglen.com/) |
| Georgian Peaks Club | georgian-peaks-club | The website refuses an identified program. (403 for robots.txt) | None found | [Contact](https://www.georgianpeaks.com/) |
| Osler Bluff Ski Club | osler-bluff-ski-club | The website refuses an identified program. (403 for robots.txt) | None found | [Contact](https://www.oslerbluff.com/) |
| Mount Southington Ski Area | mount-southington | robots.txt answers with an error, so its rules are unknown. | None found | [Contact](https://mountsouthington.com/) |
| Station touristique Baie-des-Sables | station-touristique-baie-des-sables | The website certificate has expired, so robots.txt cannot be read. | None found | [Contact](https://www.baiedessables.com/) |
| Mount Jefferson Ski Area | mount-jefferson | Only a Facebook page, and its robots.txt disallows programs. | None found | [Contact](https://www.facebook.com/profile.php?id=100063549221774) |
| Red Hill Outing Club | red-hill-outing-club | Only a Facebook page, and its robots.txt disallows programs. | None found | [Contact](https://www.facebook.com/p/Red-Hill-Ski-Club-100064893004127/) |
| Smokey Mountain Ski Club | smokey-mountain-ski-club | The website has an invalid certificate, so robots.txt cannot be read. | None found | [Contact](https://skismokey.ca/) |
| Holiday Mountain | holiday-mountain | The link to the website terms is broken, so they cannot be checked. | None found | [Contact](https://skiholidaymtn.com/contact/) |
| Kissing Bridge | kissing-bridge | The link to the website terms is broken, so they cannot be checked. | None found | [Contact](https://www.kissingbridge.com/contact) |
| I Ski NY | – | Terms prohibit automated access or scraping. | [Terms](https://www.iskiny.com/terms-and-conditions/) | [Contact](https://www.iskiny.com/) |
| Pennsylvania Ski Areas Association | – | The website refuses an identified program. (403) | None found | [Contact](https://www.skipa.com/) |
| Association des stations de ski du Québec (Maneige) | – | The website refuses an identified program. (403) | None found | [Contact](https://maneige.ski/) |
| Indy Pass | – | Terms prohibit automated access, scraping and data extraction. | [Terms](https://www.indyskipass.com/website-terms-of-use) | [Contact](https://www.indyskipass.com/) |
| Liftie | – | The website refuses an identified program. Its data comes from the resorts’ own pages, so their terms apply to it. | None found | [Contact](https://github.com/pirxpilot/liftie) |
| OnTheSnow | – | Terms prohibit any automated access and any use that is not personal. | [Terms](https://www.onthesnow.com/news/onthesnow-terms-conditions/) | [Contact](https://www.onthesnow.com/) |
| Snow-Forecast.com | – | Terms allow personal use only. Commercial use needs a licence. | [Terms](https://www.snow-forecast.com/pages/terms) | [Contact](https://www.snow-forecast.com/) |
| Jackson Hole Mountain Resort | jackson-hole | Terms prohibit copying or publishing the content without written permission. Checked 2026-12-29. | [Terms](https://www.jacksonhole.com/terms-and-conditions) | [Contact](https://www.jacksonhole.com/contact) |

### No feed that a program can read

111 mapped mountains.

| Provider | Mountains | Basis | Terms | Ask |
| --- | --- | --- | --- | --- |
| Abenaki Ski Area | abenaki | No status for each lift or run that a program can read. | None found | [Contact](https://www.wolfeboronh.us/FormCenter/General-Forms-4/Contact-Us-79) |
| Adanac Ski Hill | adanac-ski-hill | No status for each lift or run that a program can read. | None found | [Contact](https://www.greatersudbury.ca/city-hall/contact-the-city/) |
| Alpine Ski Club | alpine-ski-club | No status for each lift or run that a program can read. | None found | [Contact](https://alpineskiclub.com/contact/) |
| Arrowhead Recreation Area | arrowhead-recreation-area | No status for each lift or run that a program can read. | None found | [Contact](https://arrowheadnh.com/contact/) |
| Baker Mountain Ski Area | baker-mountain | No status for each lift or run that a program can read. | None found | [Contact](https://skimaine.com/) |
| Beartown Ski Area | beartown | No status for each lift or run that a program can read. | None found | [Contact](https://www.beartownskiarea.com/) |
| Beaver Valley Ski Club | beaver-valley | No status for each lift or run that a program can read. | None found | [Contact](https://beavervalley.ca/get-in-touch/) |
| Ski Ben Eoin | ben-eoin | No status for each lift or run that a program can read. | None found | [Contact](https://skibeneoin.com/volunteering/) |
| Big Bear Ski Resort | big-bear | No status for each lift or run that a program can read. | None found | [Contact](https://www.ski-bigbear.com/contact) |
| Black Mountain | black-mountain | Names and statuses stand in separate columns that a program cannot pair reliably. | None found | [Contact](https://www.blackmt.com/) |
| Black Mountain of Maine | black-mountain-of-maine | The table is blank. | None found | [Contact](https://www.skiblackmountain.org/) |
| Blue Mountain Resort | blue | No status for each lift or run that a program can read. | None found | [Contact](https://www.skibluemt.com/) |
| Blue Hills Ski Area | blue-hills | The report is from the end of last season. | None found | [Contact](https://bluehillsboston.com/contact/) |
| Boler Mountain (London Ski Club) | boler-mountain-london-ski-club | No status for each lift or run that a program can read. | None found | [Contact](https://www.bolermountain.com/index.php/contact/) |
| Boogie Mountain | boogie-mountain | No status for each lift or run that a program can read. | None found | [Contact](https://boogiemountain.com/contact) |
| Brantling Ski Slopes | brantling-ski-slopes | No status for each lift or run that a program can read. | None found | [Contact](https://www.brantling.com/) |
| Brattleboro Ski Hill | brattleboro-ski-hill | No status for each lift or run that a program can read. | None found | [Contact](https://www.brattski.org/contact) |
| Caledon Ski Club | caledon-ski-club | No status for each lift or run that a program can read. | None found | [Contact](https://www.caledonskiclub.com/contact-us) |
| Camden Snow Bowl | camden-snow-bowl | No status for each lift or run that a program can read. | None found | [Contact](https://camdensnowbowl.com/contact/) |
| Campgaw Mountain Ski Area | campgaw-mountain | No status for each lift or run that a program can read. | None found | [Contact](https://www.skicampgaw.com/contact) |
| Campton Mountain | campton-mountain | No status for each lift or run that a program can read. | None found | [Contact](https://camptonmountain.com/) |
| Cazenovia Ski Club | cazenovia-ski-club | No status for each lift or run that a program can read. | None found | [Contact](https://skicaz.com/contact-us/) |
| Centre de plein air de la Haute-Gaspésie | centre-de-plein-air-de-la-haute-gaspesie | No status for each lift or run that a program can read. | None found | [Contact](https://sadm-loisirs-culture-sports.ca/) |
| Centre de plein air de Lévis | centre-de-plein-air-de-levis | No status for each lift or run that a program can read. | None found | [Contact](https://www.centredepleinairdelevis.com/) |
| Centre de ski Mont Béchervaise | centre-de-ski-mont-bechervaise | No status for each lift or run that a program can read. | None found | [Contact](https://montbechervaise.ca/contact/) |
| Centre de ski Mont-Bélu | centre-de-ski-mont-belu | No status for each lift or run that a program can read. | None found | [Contact](https://www.montbelu.com/contact) |
| Centre de ski Saint-Georges | centre-de-ski-saint-georges | No status for each lift or run that a program can read. | None found | [Contact](https://ski.saint-georges.ca/nous-joindre/) |
| Centre Vorlage | centre-vorlage | No status for each lift or run that a program can read. | None found | [Contact](https://centrevorlage.ca/winter/contact/) |
| Chicopee | chicopee | No status for each lift or run that a program can read. | None found | [Contact](https://www.discoverchicopee.com/contact) |
| Club ski Beauce | club-ski-beauce | No status for each lift or run that a program can read. | None found | [Contact](https://www.clubskibeauce.com/contactez-nous/) |
| Cochran's Ski Area | cochrans | No status for each lift or run that a program can read. | None found | [Contact](https://cochranskiarea.com/) |
| Dartmouth Skiway | dartmouth-skiway | No status for each lift or run that a program can read. | None found | [Contact](https://skiway.dartmouth.edu/) |
| Do-Mi-Ski Ski Area | do-mi-ski | No status for each lift or run that a program can read. | None found | [Contact](https://www.domiski.com/nous-joindre/) |
| Dry Hill Ski Area | dry-hill | No status for each lift or run that a program can read. | None found | [Contact](https://www.skidryhill.com/contact) |
| Earl Bales Park Ski and Snowboard Centre | earl-bales-park-ski-and-snowboard-centre | No status for each lift or run that a program can read. | None found | [Contact](https://www.toronto.ca/) |
| Gallix | gallix | No status for each lift or run that a program can read. | None found | [Contact](https://www.skigallix.com/nous-joindre) |
| Hermon Mountain | hermon-mountain | No status for each lift or run that a program can read. | None found | [Contact](https://skihermonmountain.com/contact/) |
| Hidden Valley Highlands Ski Area | hidden-valley-highlands | No status for each lift or run that a program can read. | None found | [Contact](https://skihiddenvalley.ca/explore/contact/) |
| HoliMont | holimont | Names and statuses stand in separate columns that a program cannot pair reliably. | None found | [Contact](https://holimont.com/contact/) |
| Hunt Hollow Ski Club | hunt-hollow-ski-club | No status for each lift or run that a program can read. | None found | [Contact](https://www.hunthollow.com/contact) |
| Mount Jamieson Resort | kamiskotia | No status for each lift or run that a program can read. | None found | [Contact](https://www.mountjamieson.ca/contact-us) |
| Kanc Recreation Area | kanc-recreation-area | No status for each lift or run that a program can read. | None found | [Contact](https://www.lincolnnh.gov/Directory.aspx) |
| Kiwissa Ski Hill | kiwissa-ski-hill | No status for each lift or run that a program can read. | None found | [Contact](https://www.manitouwadge.ca/town-hall/contact-us/staff-directory/) |
| Laurentian Ski Hill | laurentian-ski-hill | No status for each lift or run that a program can read. | None found | [Contact](https://laurentianskihill.com/about/contact/) |
| Le Valinouët | le-valinouet | No status for each lift or run that a program can read. | None found | [Contact](https://valinouet.qc.ca/contact/) |
| Lively Ski Hill | lively-ski-hill | No status for each lift or run that a program can read. | None found | [Contact](https://www.greatersudbury.ca/city-hall/contact-the-city/) |
| Lonesome Pine Trails | lonesome-pine-trails | No status for each lift or run that a program can read. | None found | [Contact](https://www.lonesomepines.org/contact-us) |
| Lost Valley Ski Area | lost-valley | No status for each lift or run that a program can read. | None found | [Contact](https://www.lostvalleyski.com/contact-us/) |
| Lyndon Outing Club | lyndon-outing-club | The page gives usual hours, not the status of the day. | None found | [Contact](https://www.skilyndon.com/) |
| Magic Mountain | magic-mountain | The table marks some open runs and leaves the rest blank. | None found | [Contact](https://magicmtn.com/) |
| Maple Ski Ridge | maple-ski-ridge | No status for each lift or run that a program can read. | None found | [Contact](https://www.mapleskiridge.com/) |
| Mark Arendz Provincial Ski Park at Brookvale | mark-arendz-provincial-ski-park-at-brookvale | No status for each lift or run that a program can read. | None found | [Contact](https://www.tourismpei.com/contact-us) |
| Martock | martock | The page lists runs as open before the season began. | None found | [Contact](https://www.martock.com/contact/) |
| McCauley Mountain Ski Area | mccauley-mountain | No status for each lift or run that a program can read. | None found | [Contact](https://mccauleyny.com/contactus.php) |
| McIntyre Ski Area | mcintyre | No status for each lift or run that a program can read. | None found | [Contact](https://www.mcintyreskiarea.com/contact/) |
| Middlebury Snow Bowl | middlebury-snow-bowl | An Alpine Media widget shows the status and needs that company’s agreement. | None found | [Contact](https://middleburysnowbowl.com/) |
| Mont Apic | mont-apic | No status for each lift or run that a program can read. | None found | [Contact](https://www.montapic.com/) |
| Mont Biencourt | mont-biencourt | No status for each lift or run that a program can read. | None found | [Contact](https://montbiencourt.com/nous-joindre/) |
| Ski Mont Blanc | mont-blanc | No status for each lift or run that a program can read. | None found | [Contact](https://skimontblanc.com/nous-joindre/) |
| Mont Castor | mont-castor | No status for each lift or run that a program can read. | None found | [Contact](https://www.montcastor.ca/) |
| Mont Chalco | mont-chalco | No status for each lift or run that a program can read. | None found | [Contact](https://montchalco.ca/contact/) |
| Mont Chilly | mont-chilly | The address on record now holds gambling articles, not the ski hill. | None found | – |
| Mont Habitant | mont-habitant | No status for each lift or run that a program can read. | None found | [Contact](https://www.monthabitant.com/nous-joindre) |
| Mont Kanasuta | mont-kanasuta | No status for each lift or run that a program can read. | None found | [Contact](https://kanasuta.com/nous-joindre/) |
| Mont Orignal | mont-orignal | No status for each lift or run that a program can read. | None found | [Contact](https://www.montorignal.com/nous-joindre/) |
| Mont Sauvage | mont-sauvage | No status for each lift or run that a program can read. | None found | [Contact](https://www.journalacces.ca/nous-joindre/) |
| Mont Ti-Basse | mont-ti-basse | No status for each lift or run that a program can read. | None found | [Contact](https://www.monttibasse.com/nous-joindre) |
| Mont Vidéo | mont-video | No status for each lift or run that a program can read. | None found | [Contact](https://montvideo.ca/contact/) |
| Mont Villa Saguenay | mont-villa-saguenay | No status for each lift or run that a program can read. | None found | [Contact](https://parcdunerivealautre.ca/) |
| Mount Baldy | mount-baldy | No status for each lift or run that a program can read. | None found | [Contact](https://www.skimountbaldy.ca/%22/contact/%22) |
| Mount Greylock Ski Club | mount-greylock-ski-club | No status for each lift or run that a program can read. | None found | [Contact](http://www.mtgreylockskiclub.com/) |
| Mount Pakenham Ski Hill | mount-pakenham-ski-hill | No status for each lift or run that a program can read. | None found | [Contact](https://shop.mountpakenham.com/pages/contact-us) |
| Mount Pisgah Ski Center | mount-pisgah | No status for each lift or run that a program can read. | None found | [Contact](https://www.saranaclakeny.gov/) |
| Mount St. Louis Moonstone | mount-st-louis-moonstone | No status for each lift or run that a program can read. | None found | [Contact](https://mountstlouis.com/) |
| Mystic Mountain Ski Area | mystic-mountain | No status for each lift or run that a program can read. | None found | [Contact](https://www.nemacolin.com/) |
| Newcomb Ski Slope | newcomb-ski-slope | No status for each lift or run that a program can read. | None found | [Contact](https://newcombny.gov/) |
| Northeast Slopes | northeast-slopes | No status for each lift or run that a program can read. | None found | [Contact](https://northeastslopes.org/contact/) |
| Northern Lights Ski Club | northern-lights-ski-club | No status for each lift or run that a program can read. | None found | [Contact](https://churchillfalls.ca/about/contact/) |
| Parc du Mont-Comi | parc-du-mont-comi | An Intermaps widget shows the status, and its robots.txt disallows the data. | None found | [Contact](https://mont-comi.ca/nous-joindre/) |
| Pinnacle Ski Club | pinnacle-ski-club | No status for each lift or run that a program can read. | None found | [Contact](https://www.pinnacleskiclub.com/) |
| Powderhouse Hill Ski Area | powderhouse-hill | No status for each lift or run that a program can read. | None found | [Contact](https://www.sobocentral.org/contact.html) |
| Quarry Road Trails | quarry-road-trails | No status for each lift or run that a program can read. | None found | [Contact](https://quarryroad.org/contact) |
| Sir Sam's | sir-sams | No status for each lift or run that a program can read. | None found | [Contact](https://www.sirsams.ca/contact) |
| Skaneateles Ski Club | skaneateles-ski-club | No status for each lift or run that a program can read. | None found | [Contact](https://www.skiskan.com/contact) |
| Ski Chantecler | ski-chantecler | No status for each lift or run that a program can read. | None found | [Contact](https://www.skichantecler.com/) |
| Ski La Tuque | ski-la-tuque | No status for each lift or run that a program can read. | None found | [Contact](https://www.ville.latuque.qc.ca/fr/nous-joindre) |
| Ski Mont Avalanche | ski-mont-avalanche | No status for each lift or run that a program can read. | None found | [Contact](https://www.avalancheculturepleinair.com/contact-5) |
| Ski Quechee | ski-quechee | No status for each lift or run that a program can read. | None found | [Contact](https://quecheeskiandsportsschool.com/contact/) |
| Ski Ward | ski-ward | No status for each lift or run that a program can read. | None found | [Contact](https://skiward.com/mountain-info/contact-us/) |
| Snow Ridge | snow-ridge | The table is blank. | None found | [Contact](https://snowridge.com/contact/) |
| Spruce Mountain Ski Slope | spruce-mountain-ski-slope | No status for each lift or run that a program can read. | None found | [Contact](https://sprucemountainmaine.wordpress.com/contact-us/) |
| Station de ski du Mont-Bellevue | station-de-ski-du-mont-bellevue | No status for each lift or run that a program can read. | None found | [Contact](https://www.parcmontbellevue.com/contact/) |
| Station de ski Mont-Édouard | station-de-ski-mont-edouard | No status for each lift or run that a program can read. | None found | [Contact](https://www.montedouard.com/contact-urgence) |
| Station de ski Mont Miller | station-de-ski-mont-miller | No status for each lift or run that a program can read. | None found | [Contact](https://chic-chac.com/nous-joindre/) |
| Station Petit Chic-Chocs | station-petit-chic-chocs | No status for each lift or run that a program can read. | None found | [Contact](https://www.centrepleinaircap-chat.com/) |
| Storrs Hill Ski Area | storrs-hill | No status for each lift or run that a program can read. | None found | [Contact](https://skistorrshill.com/) |
| The Hermitage Club at Haystack Mountain | the-hermitage-club-at-haystack-mountain | No status for each lift or run that a program can read. | None found | [Contact](https://www.hermitageclub.com/contact-us) |
| Tobo-Ski | tobo-ski | No status for each lift or run that a program can read. | None found | [Contact](https://www.toboski.ca/) |
| Tri Town Ski and Snowboard Village | tri-town-ski-and-snowboard-village | No status for each lift or run that a program can read. | None found | [Contact](https://tritownskivillage.ca/) |
| Uplands Ski Centre | uplands-ski-centre | No status for each lift or run that a program can read. | None found | [Contact](https://golfnorth.ca/) |
| Val Bialas Ski Center | val-bialas | No status for each lift or run that a program can read. | None found | [Contact](https://www.cityofutica.com/how-do-i/animal-control/contact/index) |
| Val-d'Irène | val-direne | No status for each lift or run that a program can read. | None found | [Contact](https://valdi.ski/) |
| Val Neigette | val-neigette | No status for each lift or run that a program can read. | None found | [Contact](https://monbasdufleuve.com/nous-joindre/) |
| Vallée Bleue | vallee-bleue | No status for each lift or run that a program can read. | None found | [Contact](https://www.valleebleue.com/contactez-nous/) |
| Vallée du Parc | vallee-du-parc | No status for each lift or run that a program can read. | None found | [Contact](https://www.valleeduparc.com/contact) |
| Veterans Memorial Ski Area | veterans-memorial | No status for each lift or run that a program can read. | None found | [Contact](https://www.skithevets.org/contact) |
| Victor Constant Ski Area | victor-constant | No status for each lift or run that a program can read. | None found | [Contact](https://westpoint.armymwr.com/contact-us) |
| Villa Roma Ski Area | villa-roma | No status for each lift or run that a program can read. | None found | [Contact](https://villaroma.com/contact-us) |
| Whaleback Mountain | whaleback-mountain | An embedded spreadsheet holds the report without clear status words. | None found | [Contact](https://www.whaleback.com/contact-us) |
| Willard Mountain | willard-mountain | No status for each lift or run that a program can read. | None found | [Contact](https://www.willardmountain.com/contact) |
| Yawgoo Valley Ski Area | yawgoo-valley | No status for each lift or run that a program can read. | None found | [Contact](https://yawgoo.com/winter/about/contact/) |
| Ski Vermont | – | Counts of open lifts and trails for each member, but no names. | None found | [Contact](https://skivermont.com/contact) |
| Ski New Hampshire | – | Counts of open lifts and trails for each member, but no names. | None found | [Contact](https://www.skinh.com/) |
| Ski Maine | – | Shows SnoCountry reports. | None found | [Contact](https://skimaine.com/) |
| West Virginia Ski Areas Association | – | No status for each lift or run. | None found | [Contact](https://www.skiwv.com/) |
| Ontario Snow Resorts Association | – | Base depth and whether each resort is open, but no lifts or runs. | None found | [Contact](https://skiontario.ca/) |
| Atlantic Canada associations | – | No working website with reports was found. | None found | [Contact](https://www.skicanada.org/) |
| Snow Operating | – | Mountain Creek, its Ice Coast resort, is listed above. | None found | [Contact](https://www.snowoperating.com/) |

<!-- coverage: end -->

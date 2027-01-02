# Live lift and trail status

The status service reports open and closed lifts, trails and terrain parks, park feature counts, lift waits, lift closing times, grooming, open acres and snow depth when the resort supplies them. The answer for a mountain links to the report and gives the time it was checked. A [summary](#summary) counts what is open at every resort, for the explorer's table. The map and the table work without the service. [web/docs.md](../web/docs.md) explains what the website reads.

[On demand](#on-demand) · [Daily visit](#daily-visit) · [Response](#response) · [Closing times](#closing-times) · [Time of day](#time-of-day) · [Try sources on a computer](#try-sources-on-a-computer) · [Rules for sources](#rules-for-sources) · [Stop reading a resort](#stop-reading-a-resort) · [Add a source](#add-a-source) · [Coverage](#coverage)

## On demand

`GET /api/ops/<slug>` goes through CloudFront to a [function](../infra/live-ops-lambda/handler.mjs), which uses the same sources as the command below.

- **A resort is read about once in ten minutes at most**, however many people look. CloudFront keeps an answer for ten minutes, and may show it for another hour while it asks again. All its locations ask through one shield, and the function looks at the history before it reads a resort.
- **A visit ends after 18 seconds**, whatever the resort's website does. The `url` of a source must therefore be the final address, because each redirect is another request that waits for the site's `Crawl-delay`. With a delay of 10 seconds, two redirects already take longer than the visit. Where robots.txt asks for 30 seconds, as at Discovery, a visit can read only one page.
- **History:** the bucket keeps `ops-history/<slug>/<date>.json` with one snapshot for each hour in which the report was read, by the date at the resort. The [summary](#summary) is beside them. Files expire after 30 days. They are private, and the function can reach nothing else in the bucket.
- **Failures:** a resort that does not answer keeps its last status of the day, and is asked again after ten minutes.

The deploy workflow updates the function along with the website. See [Hosting](../infra/README.md#live-status).

## Daily visit

At 17:00 UTC every day, a schedule starts the same function to read every wired resort that has not opted out. This fills the summary, and gives resorts without visitors a snapshot for the day. The project's owner approved the schedule. It changes only with a [stack update](../infra/README.md#live-status).

- It reads 8 resorts at a time, but sends one request at a time to each website and keeps to its `Crawl-delay`. A page that several resorts share is read once.
- It skips a resort that was read in the last ten minutes.
- It starts no request after 240 seconds. Resorts that it did not reach keep what they had.
- A row of the [summary](#summary) lasts six hours at most. After it ends, the table shows dashes for that resort until somebody opens its map or the next daily visit runs.

## Response

```json
{
  "slug": "example-mountain",
  "illustrative": false,
  "fetchedAt": "2026-12-27T17:00:00.000Z",
  "reportedOn": "2026-12-27",
  "source": "Example Mountain",
  "sourceUrl": "https://example.com/report",
  "today": {
    "lifts": { "204726132": { "open": true, "wait_min": 10, "closes": "16:00" } },
    "closedTrails": ["255900833"],
    "unreportedTrails": ["255901786", "255901787"],
    "states": { "204726133": "scheduled", "255901787": "partial" },
    "groomedTrails": ["255900834"],
    "openParks": ["255900835"],
    "parkCounts": { "255900835": { "jumps": 3, "jibs": 7 } },
    "resortNotes": ["Fresh corduroy on the lower mountain."],
    "openAcres": 229,
    "totalAcres": 1360,
    "snow": { "baseDepth_cm": 30.5, "baseMax_cm": 61, "snowfall24h_cm": 5.1 }
  },
  "previousDay": {
    "date": "2026-12-26",
    "snapshots": [{ "at": "2026-12-26T13:40:00.000Z", "moment": "opening", "lifts": {} }]
  },
  "snow": { "baseDepth_cm": 30.5, "baseMax_cm": 61, "snowfall24h_cm": 5.1 }
}
```

| Answer | Meaning |
| --- | --- |
| 200 with `null` | No live status: the mountain has no source, the resort opted out, or its report has no status or is [refused](#try-sources-on-a-computer) |
| 503 with an `error` | The resort did not answer, and there is no status from earlier today |
| 400 or 405 | The address names no mountain, or the request is not a read |

The function never answers 403 or 404, because the distribution replaces those with a page of the site.

- **IDs:** the keys are feature IDs from the map. A lift that is missing, or a trail in `unreportedTrails`, is not known to be open or closed. The map draws it as closed. Unless it is in `states`, its card says that the status is not reported. A source that lists only lifts therefore hides every run. For a report with day and night columns, the answer holds the day.
- **`states`** is there only when the report calls a lift, trail or park `scheduled` (expected to open), `hold` (on hold, on standby or delayed) or `partial` (partly open). Such a lift is not in `lifts`, and such a trail stays in `unreportedTrails`, so saved maps and older clients still work. The map draws both as closed and never counts them as open. The card and the search say "Scheduled to open", "On hold" or "Partly open". Snapshots of the previous day can have the field too.
- **`open` is strict.** It means open now, for everybody and in full, and every word beside it must be understood, or there is no status. A plan for another day, a start time or a limit gives no status, as in "Open Friday", "Open Weekends", "Open at 10:30", "Limited Open" and "experts only". "Delayed Open" and "Open on standby" are `hold`. [status.mjs](../pipeline/live/ops/status.mjs) alone decides what the words mean, for every source.
- **`openParks`** lists mapped trail IDs with an explicit open park or pipe report. A park needs a matching name or reviewed alias in a park row. An open alpine trail with the same name cannot open the park. Closed and unreported parks use the usual trail lists. Older snapshots without this field cannot establish an opening.
- **`parkCounts`** gives optional counts by park ID. Mountain Powder supplies a `total` per park. Its default zero also appears on runs without a report, so only positive totals are shown. Boyne reports open `jumps` and `jibs`, including explicit zeroes. The map can also read `rails`, `halfpipes` and `superpipes` when supplied. A missing field is unknown. Resort-wide totals, park size labels, illustrative models and community pins never supply a count.
- **Runs in sections:** where the map keeps a run whole and the report splits it, the run takes the status that all its sections share. It is `partial` when one section is open, or partly open, and another is known not to be. Any other mix gives no status. This applies only if the map has none of those sections by itself. The elevation bands at Revelstoke and rows that aliases join to one run, as at Tamarack, follow the same rule. All parts must be groomed for the run to count as groomed. Elsewhere, rows with the same name that contradict each other give no status. Rows with different names that aliases join to one lift must all agree.
- **`reportedOn`** is the date that the report gives. If it is one or two days before today at the resort, the map keeps the source, the date, the snow, the notes and the groomed runs, but takes no status, waits, closing times or acres from the report. All lifts, trails and parks are then drawn as closed and labelled as not reported. The answer itself still holds what the report says, so other readers must compare the date too. Many sources give none, and the map then says "undated report" and uses the status. So does Eaglecrest, whose only date is that of the weather table. Sundance also dates only its weather. Killington and Pico date only their snow report, which can stay unchanged for days, so their snow counts only when that date is today. Alta dates its weather and its lifts separately, so the newest `updated_at` of a lift or run is the date. A page left over from last season would look the same, so compare undated sources with the resort's home page before the season starts.
- **An "Updated" time can be the time of the visit.** Homewood's page prints the current time there, so an old report would always look fresh. Before you use such a time as the report date, fetch the page twice, some minutes apart. If the time follows the clock, leave the source undated.
- **`groomedTrails`** is missing when the report marks no run as groomed, because many reports leave grooming out. Grooming is separate from opening. Skibowl lists its groomed runs but never says which runs are open, so those runs are in both `groomedTrails` and `unreportedTrails`. The map shows such runs only with Highlight groomed runs or All trail lines on. Alta's `status` can say "Groomed" for a run that has not opened, so only its `open` field counts. Revelstoke and Mt. Ashland can write "Groomed" in place of a status. That does not open a run, because neither resort publishes a count of open runs that could show it does (checked 31 December 2026). Beaver Mountain gives each run one mark and counts groomed runs as open.
- **`wait_min`** is the wait in minutes that the resort reports. It is there only for an open lift, and only from 0 to 240. Only the pages of Vail Resorts give one. The map never estimates a wait.
- **`closes`** is the time today when the resort closes the lift, such as `16:00`, in 24-hour time at the resort. It is there only for an open lift, and only when the report gives the hours of that lift. `00:00` to `02:00` are after midnight. History that was saved before this field existed does not have it. [Closing times](#closing-times) lists what counts.
- **`openAcres` and `totalAcres`** are the resort's own numbers. Many reports give none, and the map and the [summary](#summary) then use an estimate, marked ≈ on the site. Zero open acres beside an open run count as not filled in.
- **`snow`** is in centimetres. `baseMax_cm` is the upper end of a range. A reported base of zero counts as not reported. The 3D map also uses these numbers to decide [how much bare rock shows](../engine/docs.md#core-implementation).
- **`resortNotes`** quotes at most two short parts of the resort's own words. Always show them with the link to the report.
- **`previousDay.snapshots`** are the oldest first. The one nearest to 8:30, 12:30, 15:30 and 19:30 at the resort has a `moment`: `opening`, `midday`, `endOfDay` or `night`. A snapshot is left out if its report was already of an earlier day when it was read. If none is left, `previousDay` is `null`.

[Fernie, Kicking Horse and Kimberley](../pipeline/live/ops/rockies.mjs) share one system with separate lift, bowl and grooming updates. Kimberley reports only its lifts there. The parser reads literal values from the snow report iframe without executing its scripts. It uses bowl status and grooming only when each update matches the lift report date. A grooming checkmark alone never establishes that a run is open. Nakiska uses the same system, but lists its runs on two more pages. Its dated report gives the lifts. Its list of open runs has no date, so it counts only while the dated report, updated on the same day as the lifts, gives the same number of open runs. A run that is not on the list has no status. The grooming page counts only when its date is that same day. [Big White](../pipeline/live/ops/sources.mjs) also requires matching dates, but its grooming page gives explicit opening status for each run.

[Four small resorts in British Columbia](../pipeline/live/ops/community.mjs) write their pages by hand, so each has its own reader:

- **Baldy Mountain:** icons give the status of each run. The chairs count as open only when the headline of the home page is "All chairs open" or "All chairs, all runs open" and both pages have the same day. That day is the older of the written date and the last edit.
- **Murray Ridge:** the report is the latest news post with lines such as "LIFTS OPEN: both". It does not count if its title or a newer post speaks of a closure. "All runs open" covers the runs named on the trail map. With an exception in that line, only the runs named as closed get a status.
- **Mount Timothy:** the lift list and the snow report have separate dates. Snow that is older than the lift list is left out.
- **Purden:** "CLOSED" counts even though the day of the next opening stands below it. "OPEN" beside a day or a condition is a plan, not a status.

[Four resorts of the Midwest](../pipeline/live/ops/midwest.mjs) have a reader in one file:

- **Lutsen Mountains and Granite Peak** share a system with one icon for each lift and run. "Projected" means scheduled. An icon with only a number is not a status. Granite Peak lists some runs under two lifts, and both rows must agree. Only the words on their pages have a date, and the time beside the snow follows the clock, so both reports are undated.
- **Terry Peak:** lifts and runs can share a name, so each comes from its own section of the page.
- **Welch Village:** the report lists runs and parks, but no lifts. The day beside the list counts, not the one above the words.

[Three ski areas in Idaho](../pipeline/live/ops/idaho.mjs) also have their own readers:

- **Bogus Basin:** the page holds the status of every lift and run as data for its own scripts. Runs groomed that morning or the evening before count as groomed. A mark for the last 48 hours does not.
- **Tamarack:** lifts, runs and snow each have a date, and each lift has its hours. The report is as old as the older of its lift and run lists, and snow that is older than them is left out, as at Bogus Basin and Silver Mountain. Nordic trails share names with runs, so only the downhill list counts.
- **Silver Mountain:** the report splits runs that the map keeps whole. They follow the rule for [runs in sections](#response).

Schweitzer comes from the public directory of Mountain Powder. Its cross-country trails are an area of their own there and are left out.

[Six resorts in New Mexico and Arizona](../pipeline/live/ops/southwest.mjs) each have their own page. These points need care:

- **Taos:** robots.txt disallows `/api/`. The reader takes the report from the data that the weather page streams to its own scripts. Both morning and night grooming count.
- **Ski Santa Fe:** lifts, trails and the state of the mountain come from three lists. If the mountain is closed, every lift and run counts as closed. Without that state there is no status, because a lift can keep “Open” from last season. “Groomed Today” stays for weeks, so grooming is left out.
- **Sections:** Arizona Snowbowl, Sunrise and others split some runs that the map draws whole, such as Casino and Upper Casino. `sections` in the source joins them. The run is partly open when only some of its sections are.
- **Ski Apache:** the page shows the last report until the next one is posted, with its day in words, such as "3:21 pm today" or "yesterday", or as a date. The usual rules apply: a report of an earlier day gives no status, and one that is more than two days old is refused.
- **Angel Fire:** the time on the page belongs to the snow report and has no date, so the report counts as undated.

Planned lift hours without an opening status, as at Arctic Valley, are not a status. Read the legend of the page too, because “Open” can mean open for the season, as at Snowy Range.

A [saved mountain](offline-maps.md) keeps its last report on the visitor's device, for times without a connection or an answer. The map marks it "Saved" with the time of `fetchedAt`, and refuses it by the same rules as any other report: 12 hours after it was read, or on another day at the resort. A report that was read today but has an [earlier date](#response) gives no status here either.

Reports stay out of this repository and out of its licenses.

### Summary

`GET /api/ops/summary` counts what is open today at every resort, by slug:

```json
{
  "updatedAt": "2026-12-27T17:04:00.000Z",
  "resorts": {
    "example-mountain": {
      "trailsOpen": 84,
      "trailsTotal": 144,
      "liftsOpen": 9,
      "liftsTotal": 16,
      "acresOpen": 530,
      "acresTotal": 1000,
      "acresEstimated": true,
      "reportedOn": "2026-12-27",
      "fetchedAt": "2026-12-27T17:00:00.000Z",
      "validUntil": "2026-12-27T23:00:00.000Z"
    }
  }
}
```

- **A missing field was not reported.** The totals count the mapped trails and lifts that the report covers, not all that are mapped. They include those that are scheduled, on hold or partly open, which never count as open.
- **Rows follow the [rules of the map](#time-of-day), but end earlier.** `validUntil` is the earliest of six hours after the reading, midnight at the resort, and the moment when the map closes all trails by these rules, such as the last closing time. While no lift runs by day and some wait to open, a row lasts an hour. After that moment the resort is missing, and a page that stays open drops the row. A report of an earlier day gives no row.
- **`overnight: true`** says that the lifts have closed for the night. `trailsOpen` and `acresOpen` are then 0, and the table says "Closed overnight". Such a row ends at 08:30 at the latest, because the morning may open what the night has closed.
- **The limit is shorter than the 12 hours of the map,** because most resorts are read once a day. A map reads the resort again when somebody opens it. The function also applies the limits of six hours and midnight to each saved row when it answers.
- **Acres** are the resort's own, or an estimate with `acresEstimated`. The estimate adds up the ground under the runs that are reported open. Without an open run there is none, unless all trails are closed because no lift runs. Then it is 0.
- **A request never reads a resort.** The function updates `ops-history/summary.json` whenever it reads one, and rebuilds a missing file from today's snapshots. If the daily visit cannot save the summary, it fails and Lambda repeats it, without reading the resorts again.
- CloudFront keeps the answer as long as that of a mountain. If the summary cannot be read, the answer is 503.

### Closing times

[hours.mjs](../pipeline/live/ops/hours.mjs) reads the hours that a report gives beside a lift. It must understand every word, or the lift has no closing time. A closing time never opens a lift.

| Hours in the report | Closing time |
| --- | --- |
| `9:00 AM - 4:00 PM`, `9a-4p`, `08:30 - 15:45`, `8 h 30 à 16 h` | The end of the range |
| `9a-4p M–F / 8:30a–3p S, Su`, or hours for each weekday | That of the weekday at the resort. None on a day without hours |
| `9:00am - 4:00pm, 4:00pm - 8:30pm` | The last one, because the lift does not stop in between |
| `9:30am to 4:00pm`, then `9:00am to 4:00pm, starting February 1` | `16:00`, because both agree |
| `9:00 - 4:00`, `9:00 AM - 3:30 AM`, `9am -` | None. The hours are unclear, wrong or incomplete |
| `9:00am - 4:00pm daily, 4:00pm - 8:30pm for night skiing`, `8:30 AM - 10 PM for winter`, `Dec 18 - Jan 2: …`, `Select Days Only` | None. Nobody says that they apply today |

- **Only the hours of the lift itself count.** Hours of the resort, of the ticket window or of "all lifts", and sentences about the day, give no closing time. White Pass counts only for the chairs that it names.
- **Two sources that disagree give none.** Some Boyne lifts have a comment such as "8AM-3:30PM" beside another `closeTime`.
- **Planned hours are not a status.** Hoodoo, Mt Seymour, Mt. Spokane and Mt. Ashland write hours in place of "Open", so their lifts have neither. Hours alone do not make a lift `scheduled` either. Jackson Hole gives only opening times.
- **A closing time ends the day of a lift.** A report can still say "Open" after it, because some resorts change the status later or not at all. The map then shows the lift as [closed](#time-of-day).

The shared systems of Vail Resorts, Boyne, Mountain Powder (Alterra), Killington, Mountain Capital, Sun Valley and Snowbasin, the PGRI and SnowReport widgets, and the tables for programs all have hours. So do about twenty reports of single resorts. To add them to a source, give `hours` in a group or return it from `read`. [Tests](../test/closing-times.test.mjs) hold an example of each.

### Time of day

Most resorts leave their trails "open" all night, and about half of the wired ones also leave lifts "open". The map and the [summary](#summary) therefore also look at the clock at the resort. [operations.js](../engine/operations.js) alone holds these rules. `/api/ops/<slug>` still gives what the resort wrote, so other readers must look at the clock themselves.

| Lift that the report calls open | Counts as closed |
| --- | --- |
| `closes` is later than 02:00 | From that minute on, and before 07:00 |
| `closes` is from `00:00` to `02:00` | From that minute until 07:00 |
| No `closes`, read before the typical evening end | From the typical evening end on, and before 07:00 |
| No `closes`, read later | From 22:00 on, and before 07:00 |

The typical evening end is 17:00, or 21:00 where people ski at night.

- **Without a lift, no trail is open.** When no lift in the report runs, all trails count as closed and the open acres are 0. The panel says "Closed overnight", or "No lifts open" by day. A partly open lift counts as running from 07:00 until the typical evening end.
- **By day, one closed lift is not enough.** From 08:30 to 16:00, or to 21:00 where people ski at night, the report must cover more than half of the mapped lifts. Burke, Mt. Spokane, Mt Seymour and Montana Snowbowl sometimes report only one closed lift while others run.
- **A report that names no lift** never closes its trails this way.
- **Other times:** the map can also show a [picked time or the previous day](../engine/docs.md#things-to-know).

Some reports look wrong at night, but their readers are right (checked 2 January 2027):

- **Park City** leaves its gondolas open overnight, with their hours.
- **The four Aspen mountains** publish the report of the coming day during the night, with its date and hours.
- **Camelback** also posts the coming day in advance, even with a time that is later than now. It gives only the hours of the resort, so its lifts have no closing time.
- **Burke** gives no date and no hours.

## Try sources on a computer

```sh
npm run live:ops                                   # every wired source, into .cache/live/ops
npm run live:ops -- --only burke,cannon --names    # some mountains, with unmatched names and unknown status words
npm run live:ops -- --out dist/live/ops            # into a build, to try it with npm run preview
```

A run reads each page once and writes `<slug>.json` for each mountain, and `index.json` with the mountains that have a file. It takes a few minutes. A source that fails keeps its last file and does not stop the others. A report is refused when:

- robots.txt disallows the page, or the server refuses robots.txt
- the page redirects to another website, or is a bot challenge
- the report has a date and is more than two days old. A source can set a stricter limit with `oldest`. Hoodoo’s report counts only on its own day, because the resort closes on some weekdays. A report that is one or two days old passes, but the map takes [no status](#response) from it
- the page has no status, or too few of its names match the map. A strange name does not count in this check when its row only says that a run is groomed. The error "No status on the page" names the most frequent words that [status.mjs](../pipeline/live/ops/status.mjs) does not know

## Rules for sources

1. Read only public pages and the files that they load, with a request that names this project. Read robots.txt first.
2. Never get past a login, a paywall, a key, a CAPTCHA, a firewall or a bot challenge, and never look for another way to the data of a resort that refuses. A refusal is an answer.
3. Keep the name matched to a map ID, opening and grooming status, lift waits and closing times, open and total acres, reported park counts and snow depth. Quote notes only in part, with a link.
4. Website terms do not decide whether a source is wired. This is a decision of the project's owner from 29 December 2026. Record what the terms say in the basis, and honor every request to stop.
5. Record the verdict in [providers.json](../pipeline/live/ops/providers.json). Only providers with the status `wired` are contacted.

The [reader](../pipeline/live/ops/polite.mjs) skips the robots.txt check for addresses marked `invited`. Snowbird, Mt. Bachelor and Eldora offer [Markdown tables](../pipeline/live/ops/platforms.mjs) to programs. Eldora's reader skips the Nordic and Uphill sectors. Silver Star’s lift and trail page loads a public JSON API. Each API host redirects robots.txt to a home page. The exception covers only the listed addresses and never follows redirects.

## Stop reading a resort

Add its slug to [opt-out.mjs](../pipeline/live/ops/opt-out.mjs), with the date. Then run `node pipeline/live/ops/coverage.mjs`, which marks the mountain "Map only" in the explorer's table. The tests, and so the deploy, fail without it. After the function is deployed again, nothing contacts the resort, its map has no live status and the summary leaves it out. Do this first, and answer the resort afterwards.

## Add a source

1. Add the verdict to [providers.json](../pipeline/live/ops/providers.json).
2. Add the page to [sources.mjs](../pipeline/live/ops/sources.mjs). Most need only selectors. [platforms.mjs](../pipeline/live/ops/platforms.mjs) has the systems that several resorts share, such as those of Vail Resorts and Boyne. For shared Boyne reports, `area` selects a single area and its base snow by exact name. Summit uses `without` to exclude Alpental and all its snow stations. Both maps omit resort-wide acres.
   - Hand the raw words of a status to [status.mjs](../pipeline/live/ops/status.mjs), and never interpret them in the source. In a group, `status` is a selector, or a function when the words are in a class, an attribute or the name of a picture: `suffix`, `attribute` and `picture` in [read.mjs](../pipeline/live/ops/read.mjs). For signs that are no words, such as a tick and a cross, give `open` and `closed` selectors, and `mark` to name any other sign. A `read` function uses `told`, `ticked` for signs, and `joined` for sections.
   - If the page with the status has no date, use a dated report as the `url` and read the status page through `also`. An old report then stops both, as for White Pass.
   - If the only date on the page belongs to the snow report, give its pattern as `updated` inside `snow`, and none for the source. The snow then counts only when that date is today, and the status is undated, as for Killington.
   - If you join two dated pages, use the second only when both have the same date, as for 49° North.
3. Run it with `--only <slug> --names`. Check the lift and trail counts separately against the report. Review unmatched names and conflicting rows. Check the unknown status words too. Add a word to [status.mjs](../pipeline/live/ops/status.mjs) only when its meaning is clear, with a case in the [tests](../test/live-status.test.mjs). When checking several resorts, read the final refresh count. The command can succeed with only one resort refreshed, and a failed source can leave an older file in place.
4. Add an alias only when the page or the map proves that two names are one feature. Without proof, leave the name unmatched.
5. Run `node pipeline/live/ops/coverage.mjs` to update the tables below and `liveOps` in [mountains/index.json](../mountains/index.json), which marks the mountain "Live data" in the explorer's table. A test fails when either is out of date.
6. After merge, verify the [deploy workflow](../.github/workflows/deploy.yml) publishes both the site and the live status function. Check the response at `/api/ops/<slug>`. A website can answer your computer and still refuse the function, as Lost Trail does. If the function keeps getting a refusal, set the provider to `blocked`.

[top-250-na.json](../pipeline/top-250-na.json) lists the 250 largest resorts of the United States and Canada, and which of them still need a map. Run `node tools/rank-resorts.mjs` after you add a mountain.

## Coverage

These tables come from [providers.json](../pipeline/live/ops/providers.json). A mountain that is missing here has not been surveyed. "None found" means that the survey found no website terms.

<!-- coverage: start -->

Checked 2026-12-30.

### Allowed and wired

259 mapped mountains.

| Provider | Mountains | Basis | Terms | Ask |
| --- | --- | --- | --- | --- |
| Brian Head Resort | brian-head | robots.txt allows the public lift and trail report. Website terms prohibit automated access and restrict reuse. | [Terms](https://www.brianhead.com/website-terms-of-use/) | [Contact](https://www.brianhead.com/contact-us/) |
| Nordic Valley Resort | nordic-valley | robots.txt allows the public lift and trail report. Website terms prohibit automated access and restrict reuse. | [Terms](https://www.nordicvalley.ski/website-terms-of-use/) | [Contact](https://www.nordicvalley.ski/contact-us-at-nordic-valley/) |
| Eagle Point | eagle-point | robots.txt allows the public lift and trail report. The terms restrict use to personal access and prohibit downloads without consent. | [Terms](https://www.eaglepointresort.com/terms-and-conditions/) | [Contact](https://www.eaglepointresort.com/contact-us/) |
| Cherry Peak Ski Area | cherry-peak | robots.txt allows the public lift and trail report. The reciprocal pass terms cover tickets. No site terms found. | None found | [Contact](https://www.skicpr.com/contact) |
| Castle Mountain Resort | castle-mountain | robots.txt allows the public lift and trail report. The published policy covers privacy. | [Terms](https://www.skicastle.ca/privacy-policy/) | [Contact](https://www.skicastle.ca/contact-us/) |
| Marmot Basin | marmot-basin | robots.txt allows the public lift and trail report. The published policy covers privacy. | [Terms](https://www.skimarmot.com/privacy-policy/) | [Contact](https://www.skimarmot.com/contact-us/) |
| Red River Ski Area | red-river | robots.txt allows the public lift and trail report. No website terms governing the report were found. | None found | [Contact](https://www.redriverskiarea.com/explore/about/contact-us/) |
| Pajarito Mountain | pajarito-mountain | robots.txt allows the public lift and trail report. Website terms prohibit automated access and restrict reuse. | [Terms](https://www.pajarito.ski/website-terms-of-use/) | [Contact](https://www.pajarito.ski/) |
| Sandia Peak Ski Area | sandia-peak | robots.txt allows the public lift and trail report. Website terms prohibit automated access and restrict reuse. | [Terms](https://sandia.ski/website-terms-of-use/) | [Contact](https://sandia.ski/contact-us/) |
| Sipapu Ski and Summer Resort | sipapu | robots.txt allows the public lift and trail report. Website terms prohibit automated access and restrict reuse. | [Terms](https://www.sipapu.ski/website-terms-of-use/) | [Contact](https://www.sipapu.ski/) |
| Sunlight Mountain Resort | sunlight-mountain | robots.txt allows the public lift and trail report. No website terms governing the report were found. | None found | [Contact](https://sunlightmtn.com/contact/) |
| Powderhorn | powderhorn | robots.txt allows the public lift and trail report. No website terms governing the report were found. | None found | [Contact](https://www.powderhorn.com/contact/) |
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
| Vail Resorts (Epic) | afton-alps, attitash, beaver-creek, big-boulder-ski-resort-area, boston-mills, brandywine, breckenridge, crested-butte, crotched-mountain, heavenly, hidden-valley, hunter-mountain, jack-frost, keystone, kirkwood, laurel-mountain, liberty, mount-snow, mount-sunapee, northstar, okemo, park-city, roundtop, seven-springs, stevens-pass, stowe, vail, whistler-blackcomb, whitetail, wildcat | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://www.epicpass.com/policies) | [Contact](https://www.vailresorts.com/) |
| Alterra Mountain Company (Ikon) | arapahoe-basin, bear-mountain, deer-valley, mammoth-mountain, schweitzer, snow-summit, snow-valley-mountain-resort, steamboat, winter-park | These resorts publish public reports through Mountain Powder. The feeds require no key and robots.txt allows them. The website terms restrict automated reading or reuse. | [Terms](https://www.alterramtn.co/en/terms-of-use) | [Contact](https://www.alterramtnco.com/) |
| Willamette Pass | willamette-pass | robots.txt allows the public lift and trail page. Website terms prohibit automated access and restrict reuse. | [Terms](https://www.willamettepass.ski/website-terms-of-use/) | [Contact](https://www.willamettepass.ski/contact-us/) |
| Mt. Ashland Ski Area | mount-ashland | robots.txt allows the public mountain report. No restriction on automated reading was found in the published terms. | [Terms](https://www.mtashland.com/terms-privacy/) | [Contact](https://www.mtashland.com/contact-us/) |
| Mt. Bachelor (POWDR) | mt-bachelor | The report page offers these addresses to programs. The website terms restrict automated reading. Only facts are kept. | [Terms](https://www.powdr.com/terms/) | [Contact](https://www.mtbachelor.com/culture/community/contact-us/) |
| Boyne Resorts | alpental, big-sky, boyne-mountain, brighton, cypress-mountain, loon, pleasant-mountain, sugarloaf, summit-at-snoqualmie, sunday-river, the-highlands | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://www.boyneresorts.com/terms-and-conditions) | [Contact](https://www.boyneresorts.com/) |
| Killington and Pico | killington, pico | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://picomountain.com/terms-of-use) | [Contact](https://picomountain.com/media-contact) |
| Resorts of the Canadian Rockies | station-touristique-stoneham, fernie, kicking-horse, kimberley, nakiska | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://skircr.com/tac/privacy-policy/) | [Contact](https://mont-sainte-anne.com/nous-joindre/) |
| Elk Mountain Ski Resort | elk-mountain | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://www.elkskier.com/terms-and-conditions/) | [Contact](https://www.elkskier.com/contact-us/) |
| Ski Sundown | ski-sundown | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://skisundown.com/terms-conditions/) | [Contact](https://skisundown.com/contact-us/) |
| Winterplace Ski Resort | winterplace | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://winterplace.com/terms-conditions) | [Contact](https://winterplace.com/contact-us) |
| Bryce Resort | bryce | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://bryceresort.com/terms-and-conditions) | [Contact](https://bryceresort.com/contact) |
| Cranmore Mountain Resort | cranmore | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://cranmore.com/terms-and-conditions) | [Contact](https://www.cranmore.com/) |
| Greek Peak | greek-peak | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://www.greekpeak.net/about-greek-peak/terms-conditions/) | [Contact](https://www.greekpeak.net/about-greek-peak/contact-us/) |
| Mount Abram | mount-abram | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://www.mtabram.com/terms-conditions/) | [Contact](https://www.mtabram.com/about/contact-us/) |
| Plattekill Mountain | plattekill | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://plattekill.com/terms-and-conditions/) | [Contact](https://plattekill.com/contact/) |
| Ski La Réserve | ski-la-reserve | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://skilareserve.com/conditions/) | [Contact](https://skilareserve.com/nous-joindre) |
| Windham Mountain | windham-mountain | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://www.windhammountainclub.com/privacy-policy/) | [Contact](https://www.windhammountainclub.com/membership-contact-us/) |
| Antoine Mountain | antoine-mountain | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://antoinemountain.ca/pages/terms-conditions) | [Contact](https://antoinemountain.ca/pages/contact-us) |
| Berkshire East | berkshire-east | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://berkshireeast.com/?view=article&id=54:privacy-policy/) | [Contact](https://berkshireeast.com/the-resort/contact-us) |
| Bretton Woods | bretton-woods | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://www.brettonwoods.com/copyright/) | [Contact](https://www.brettonwoods.com/contact-us/) |
| Bromley Mountain | bromley | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://bromley.com/terms--conditions) | [Contact](https://bromley.com/contact-us) |
| Bromont | bromont | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://www.bromontmontagne.com/conditions-dutilisations/) | [Contact](https://www.bromontmontagne.com/nous-joindre/) |
| Horseshoe Valley Resort | horseshoe-valley | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://freed.com/disclaimer/) | [Contact](https://horseshoeresort.com/contact-us/) |
| Mont Sutton | mont-sutton | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://montsutton.com/politique-de-confidentialite/) | [Contact](https://montsutton.com/nous-joindre/) |
| Nashoba Valley Ski Area | nashoba-valley | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://skinashoba.com/terms/) | [Contact](https://skinashoba.com/) |
| Owl's Head | owls-head | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://owlshead.com/conditions-dutilisation/) | [Contact](https://owlshead.com/coordonnees/) |
| Ski Butternut | ski-butternut | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://skibutternut.com/legal-safety/terms-conditions) | [Contact](https://skibutternut.com/contact) |
| Ski Garceau | ski-garceau | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://skigarceau.com/mentions-legales/) | [Contact](https://skigarceau.com/contact/) |
| Snow Valley Ski Resort | snow-valley | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://www.skisnowvalley.com/website/terms/) | [Contact](https://www.skisnowvalley.com/about/contact/) |
| Station du Mont Gleason | station-du-mont-gleason | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://www.montgleason.ca/confidentialite/conditions-utilisation/) | [Contact](https://www.montgleason.ca/contact/) |
| Station touristique du Massif du Sud | station-touristique-du-massif-du-sud | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://massifdusud.net/fr/page/mentions-legales) | [Contact](https://massifdusud.net/fr/contact) |
| Hockley Valley Resort | hockley-valley | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://hockley.com/privacy-policy/) | [Contact](https://hockley.com/contact/) |
| Holiday Mountain | holiday-mountain | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | None found | [Contact](https://skiholidaymtn.com/contact/) |
| Kissing Bridge | kissing-bridge | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | None found | [Contact](https://www.kissingbridge.com/contact) |
| Jackson Hole Mountain Resort | jackson-hole | The report page is public and robots.txt allows it. The website terms restrict automated reading or reuse. Only facts and a short, credited excerpt are kept. | [Terms](https://www.jacksonhole.com/terms-and-conditions) | [Contact](https://www.jacksonhole.com/contact) |
| Telluride Ski Resort | telluride | The public snow report lists lift and trail status. Robots.txt allows the page. No separate website terms were linked. | None found | [Contact](https://tellurideskiresort.com/contact/) |
| Banff Sunshine Village | banff-sunshine | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.skibanff.com/safety-policies/resort-policies) | [Contact](https://www.skibanff.com/the-mountain/about/contact-us) |
| Sun Peaks Resort | sun-peaks | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.sunpeaksresort.com/terms-of-use) | [Contact](https://www.sunpeaksresort.com/contact-us) |
| Snowbird | snowbird | The report page offers these addresses to programs. The website terms restrict automated reading. Only facts are kept. | [Terms](https://www.powdr.com/terms/) | [Contact](https://www.snowbird.com/contact/) |
| Powder Mountain Ski Resort | powder-mountain | The public mountain report displays lift and trail status without a login. Only facts are kept. The website terms restrict reuse. | [Terms](https://powdermountain.com/termsofuse) | [Contact](https://powdermountain.com/contact) |
| Snowbasin Resort | snowbasin | The public mountain report displays lift and trail status without a login. Only facts are kept. | None found | [Contact](https://www.snowbasin.com/about/contact-us/) |
| Sun Valley - Bald Mountain | sun-valley | The public mountain report displays lift and trail status without a login. Only facts are kept. | None found | [Contact](https://www.sunvalley.com/) |
| Panorama Mountain Resort | panorama | The daily snow report lists lift and trail status separately. | None found | [Contact](https://www.panoramaresort.com/) |
| Silver Star Mountain Resort | silver-star | The resort publishes a public JSON lift and trail report for its website. | None found | [Contact](https://www.skisilverstar.com/) |
| Big White Ski Resort | big-white | Public lift icons and run status labels on the grooming report. | None found | [Contact](https://www.bigwhite.com/) |
| Revelstoke Mountain Resort | revelstoke | The public lifts and grooming report lists chairs, trail sections and grooming. | None found | [Contact](https://www.revelstokemountainresort.com/) |
| Mount Rose Ski Tahoe | mount-rose | Robots.txt allows the public snow report. Grooming alone gives no opening status. No website terms were linked. | None found | [Contact](https://skirose.com/snow-report/) |
| Mt. Spokane | mt-spokane | Robots.txt allows the public trail tables. Lift hours alone give no opening status. No website terms were linked. | None found | [Contact](https://www.mtspokane.com/contact-us) |
| Mt. Hood Meadows | mt-hood-meadows | The resort publishes lift and trail reports without a login. Only status and grooming facts are kept. | None found | [Contact](https://www.skihood.com/explore/contact-us) |
| Timberline Lodge | timberline-lodge | The resort publishes lift and trail reports without a login. Only status and grooming facts are kept. | None found | [Contact](https://timberlinelodge.com/contact-us/) |
| Sugar Bowl Resort | sugar-bowl | The resort publishes lift and trail reports without a login. Only status and grooming facts are kept. | None found | [Contact](https://www.sugarbowl.com/) |
| Sierra-at-Tahoe | sierra-at-tahoe | The resort publishes lift and trail reports without a login. Only status and grooming facts are kept. Website terms restrict commercial reuse. | [Terms](https://sierraattahoe.com/terms-and-conditions/) | [Contact](https://sierraattahoe.com/contact-us/) |
| RED Mountain Resort | red-mountain | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.redresort.com/terms-and-conditions/) | [Contact](https://www.redresort.com/contact-us/) |
| Whitewater Ski Resort | whitewater | The report page is public and robots.txt allows it. The website terms restrict copying and reuse. Only facts are kept. Runs have only a grooming mark, so just the lifts and the avalanche closures have a status. | [Terms](https://whitewatermountainresort.com/terms-of-use/) | [Contact](https://whitewatermountainresort.com/contact-us/) |
| Mount Washington Alpine Resort | mount-washington-bc | robots.txt allows the page. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.mountwashington.ca/policies-terms-and-conditions/) | [Contact](https://www.mountwashington.ca/the-mountain/contact/) |
| 49° North Mountain Resort | 49-degrees-north | The public trail status and conditions pages need no login and robots.txt allows them. Only facts are kept. | [Terms](https://www.ski49n.com/terms) | [Contact](https://www.ski49n.com/mountain-news/details/contact-us) |
| White Pass Ski Area | white-pass | The daily report and the lift page need no login. Robots.txt allows both. No website terms were found. The resort publishes no status for its runs. | None found | [Contact](https://skiwhitepass.com/the-mountain/contact-us) |
| Mission Ridge Ski & Board Resort | mission-ridge | The public mountain report lists lift, trail and park status. Robots.txt allows the page. Only facts are kept. | [Terms](https://www.missionridge.com/terms-and-conditions/) | [Contact](https://www.missionridge.com/contact/) |
| Hudson Bay Mountain | hudson-bay-mountain | Robots.txt allows the snow report. Each lift and trail has its own update date. Grooming alone does not establish an opening. No website terms were linked. | None found | [Contact](https://www.hudsonbaymountain.com/connect) |
| Powder King Mountain Resort | powder-king | Robots.txt allows the ski report. The policy covers privacy and liability. Only explicit lift and run statuses count. | [Terms](https://www.powderking.com/mountain/policy-liability) | [Contact](https://www.powderking.com/contact/contact) |
| Troll Resort | troll-resort | Robots.txt allows the morning report. It names lifts and a terrain park but gives no individual alpine trail status. No website terms were linked. | None found | [Contact](https://www.trollresort.com/contact) |
| Sasquatch Mountain Resort | sasquatch | Robots.txt allows the public lift and run report loaded by the snow page. The terms restrict reproduction and require written consent for linking. The report has a separate update date. | [Terms](https://sasquatchmountain.ca/terms-conditions/) | [Contact](https://sasquatchmountain.ca/contact-sasquatch-mountain-resort/) |
| Dodge Ridge Mountain Resort | dodge-ridge | The public lift status page embeds this report from the resort’s pass system. It answers without a login or a key, and that host has no robots.txt. | [Terms](https://dodgeridge.com/terms-and-conditions/) | [Contact](https://dodgeridge.com/contact-us/) |
| Homewood Mountain Resort | homewood | robots.txt allows the page and asks for ten seconds between requests. The page prints the time of the visit instead of the time of the report. | [Terms](https://skihomewood.com/terms/) | [Contact](https://skihomewood.com/contact-us/) |
| Mt. Hood Skibowl | mt-hood-skibowl | robots.txt allows the page. It gives a status for each lift and lists the groomed runs, but it never says which runs are open. | None found | [Contact](https://skibowl.com/contact/) |
| Diamond Peak Ski Resort | diamond-peak | robots.txt allows the page. The website terms allow personal use only. Only facts are kept. | [Terms](https://www.diamondpeak.com/terms-of-use/) | [Contact](https://www.diamondpeak.com/contact-us/) |
| Baldy Mountain Resort | baldy-mountain-bc | robots.txt allows both pages. The published terms cover tickets and passes and do not limit automated reading or reuse of the report. The report marks each run. Only the headline of the home page says whether the chairs run. | [Terms](https://baldyresort.com/terms/) | [Contact](https://baldyresort.com/contact-us/) |
| Murray Ridge Ski Area | murray-ridge | robots.txt allows the page. The site publishes no website terms. The daily report is a news post in the resort's own words, so many days give a status only for the lifts. | None found | [Contact](https://www.murrayridge.com/contact-us) |
| Mount Timothy Recreation Resort | mount-timothy | robots.txt allows both pages. The site publishes no terms for the use of its website. The report covers the lifts and names the runs without a status. | [Terms](https://skitimothy.com/website-policies/) | [Contact](https://skitimothy.com/ski-resort/plan-your-visit/contact/) |
| Purden Ski Village | purden-ski-village | The site has no robots.txt and publishes no website terms. The report covers the two chairs and no runs. | None found | [Contact](https://www.purden.com/skicontact.html) |
| Grouse Mountain | grouse-mountain | Robots.txt allows the public conditions page. It gives no date. Lifts on standby have no status. | [Terms](https://www.grousemountain.com/privacy) | [Contact](https://www.grousemountain.com/contact) |
| Mt Seymour | mt-seymour | Robots.txt allows the public conditions page. Hours alone give no opening status. | [Terms](https://mtseymour.ca/terms-conditions) | [Contact](https://mtseymour.ca/contact-us) |
| Manning Park Resort | manning-park | The conditions page embeds this report, and robots.txt allows it. It gives no date. The website terms restrict reuse. Only facts are kept. | [Terms](https://manningpark.com/terms-conditions/) | [Contact](https://manningpark.com/contact-us/) |
| Hoodoo Ski Area | hoodoo | Robots.txt allows the public status page. The lift table is a schedule, so only its closures count. | None found | [Contact](https://hoodoo.com/contact/) |
| Eaglecrest Ski Area | eaglecrest | Robots.txt allows the public conditions page. It lists chairs, runs and gates, and dates only its weather. | None found | [Contact](https://skieaglecrest.com/info/#contact) |
| Eldora | eldora | The page explicitly offers three Markdown reports to automated readers. The API redirects robots.txt to the resort home page. Use only the offered addresses. General terms restrict automated access. | [Terms](https://www.powdr.com/terms) | [Contact](https://www.eldora.com/the-mountain/about-contact-sustainability/contact-us/) |
| Purgatory Resort | purgatory | robots.txt allows the lift, trail and park report. Website terms restrict automated access. | [Terms](https://www.purgatory.ski/website-terms-of-use/) | [Contact](https://www.purgatory.ski/contact-us/) |
| Monarch Mountain | monarch-mountain | robots.txt allows the dated lift and trail tables. No website terms found. | None found | [Contact](https://skimonarch.com/contact-us/) |
| Lookout Pass | lookout-pass | Robots.txt allows the dated snow report. It lists each chair, run and park separately and marks groomed trails. No website terms were found. | None found | [Contact](https://skilookout.com/contact/) |
| Grand Targhee Resort | grand-targhee | Robots.txt allows the public winter lift and trail report. Its status rows have no report date. The terms limit copying to personal, noncommercial use. Only opening and grooming facts are extracted. | [Terms](https://www.grandtarghee.com/policies/terms-conditions) | [Contact](https://www.grandtarghee.com/about/contact) |
| Alta Ski Area | alta | Robots.txt allows the public status page, which carries its lifts and runs. The website terms prohibit automated access without written permission. Only facts are kept. | [Terms](https://www.alta.com/privacy-policy) | [Contact](https://www.alta.com/contact) |
| Sundance Mountain Resort | sundance | Robots.txt allows the public mountain report. The site publishes no website terms. It dates only its weather. | None found | [Contact](https://www.sundanceresort.com/contact/) |
| Beaver Mountain | beaver-mountain | Robots.txt allows the public conditions page. The website terms limit use to personal use. Only facts are kept. | [Terms](https://www.skithebeav.com/terms-conditions/) | [Contact](https://www.skithebeav.com/contact-us/) |
| Granby Ranch | granby-ranch | robots.txt allows the dated report of lifts, runs, parks and snow. The website terms grant personal use and restrict copying and deep links, but do not mention automated reading. Only facts are kept. | [Terms](https://granbyranch.com/terms-conditions/) | [Contact](https://granbyranch.com/contact-us/) |
| Montana Snowbowl | montana-snowbowl | Robots.txt allows the dated report. Only explicit lift and trail status counts. Hours and past grooming do not count. | None found | [Contact](https://montanasnowbowl.com/sbblog/contact-us/) |
| Red Lodge Mountain | red-lodge-mountain | Robots.txt allows the dated snow report. Terms restrict copying and limit use to personal, noncommercial purposes. Only chair, trail and grooming facts are read. | [Terms](https://www.redlodgemountain.com/terms-conditions/) | [Contact](https://www.redlodgemountain.com/contact-us/) |
| Blacktail Mountain Ski Area | blacktail-mountain | Robots.txt allows the JSON report used by the public mountain page. The dated report lists lift status and grooming. Grooming alone gives no trail status. | None found | [Contact](https://adventure.blacktailmountain.com/mountain-report/) |
| Mount Bohemia | mount-bohemia | Robots.txt allows the dated conditions page. The terms limit reuse to personal, noncommercial use. Only individual trail status facts are read. | [Terms](https://www.mtbohemia.com/terms-of-use/) | [Contact](https://www.mtbohemia.com/contact/) |
| Big Powderhorn Mountain Resort | big-powderhorn-mountain | Robots.txt allows the public status file loaded by the trail map. No website terms restricting access were found. | None found | [Contact](https://bigpowderhorn.net/contact/) |
| Nub’s Nob | nubs-nob | Robots.txt allows the dated conditions tables. One page lists lifts and trails. No website terms restricting access were found. | None found | [Contact](https://www.nubsnob.com/) |
| Lutsen Mountains | lutsen-mountains | Robots.txt allows the public mountain report. It lists lifts, runs and grooming, and dates only its words. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.lutsen.com/terms-and-responsibilities) | [Contact](https://www.lutsen.com/contact-us) |
| Granite Peak Ski Area | granite-peak | Robots.txt allows the public mountain report. It lists lifts, runs, parks and grooming, and dates only its words. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.skigranitepeak.com/terms-conditions) | [Contact](https://www.skigranitepeak.com/contact-us) |
| Terry Peak Ski Area | terry-peak | Robots.txt allows the public trails and lifts page. It has a time and lists lifts, runs and grooming. | None found | [Contact](https://terrypeak.com/contact) |
| Welch Village | welch-village | Robots.txt allows the public snow report. It dates its list of open and closed runs. It lists no lifts or grooming. The published terms do not limit automated reading or reuse of the report. | [Terms](https://www.welchvillage.com/terms-and-conditions/) | [Contact](https://www.welchvillage.com/contact/) |
| Bogus Basin | bogus-basin | robots.txt allows both pages. The trail page carries the status of each lift and run. The published policies do not cover use of the website. | None found | [Contact](https://bogusbasin.org/about-bogus/contact/) |
| Tamarack Resort | tamarack | robots.txt allows the page and asks for ten seconds between requests. The published policies do not limit automated reading or reuse of the report. Lifts, runs and snow have separate update dates. | [Terms](https://tamarackidaho.com/resort-policies) | [Contact](https://tamarackidaho.com/about/contact-us) |
| Silver Mountain Resort | silver-mountain | robots.txt allows both pages. The published terms do not limit automated reading or reuse of the report. The status page lists each chair with its runs. | [Terms](https://silvermt.com/terms-of-use/) | [Contact](https://silvermt.com/contact-us/) |
| Aspen Skiing Company | aspen-highlands, aspen-mountain, aspen-snowmass, buttermilk | The public report pages load lift, run and snow files without a key, and robots.txt allows everything. The website terms allow personal use only. Only facts and a short, credited excerpt are kept. | [Terms](https://www.aspensnowmass.com/aspen-snowmass-app/terms-and-conditions) | [Contact](https://www.aspensnowmass.com/) |
| Copper Mountain (POWDR) | copper-mountain | The report page offers these addresses to programs. The website terms restrict automated reading. Only facts are kept. | [Terms](https://www.powdr.com/terms/) | [Contact](https://www.coppercolorado.com/) |
| Mt Norquay | mt-norquay | Robots.txt allows the public conditions page. The website terms prohibit crawling, scraping and copying. Only facts are kept. | [Terms](https://banffnorquay.com/terms-conditions/) | [Contact](https://banffnorquay.com/contact/) |
| Whitefish Mountain Resort | whitefish | The site has an empty robots.txt. The published policies do not limit automated reading or reuse of the report. | [Terms](https://skiwhitefish.com/policies/) | [Contact](https://skiwhitefish.com/contact-us) |
| Bridger Bowl | bridger-bowl | Robots.txt allows the public snow report. It gives a status for each lift and none for the runs. The website terms allow personal use only and prohibit robots and the collection of data. Only facts are kept. | [Terms](https://bridgerbowl.com/terms-of-use) | [Contact](https://bridgerbowl.com/contact) |
| Discovery Ski Area | discovery | Robots.txt allows the public trail report and asks for 30 seconds between requests. The site publishes no website terms. | None found | [Contact](https://www.skidiscovery.com/snow-report/) |
| Taos Ski Valley | taos-ski-valley | Robots.txt allows the public weather page and disallows /api/. The report is read from the data inside the page, never from /api/. It gives no date. | None found | [Contact](https://www.skitaos.com/contact) |
| Angel Fire Resort | angel-fire | Robots.txt allows the public status page. It lists lifts, runs and grooming. Only its snow report gives a time, without a date. | None found | [Contact](https://www.angelfireresort.com/contact-us/) |
| Ski Santa Fe | ski-santa-fe | Robots.txt allows the public JSON lists that the report page loads without a key. The terms allow personal use only and prohibit automated systems. Only facts are kept. Grooming is left out, because old marks stay in the list. | [Terms](https://www.skisantafe.com/terms-of-service) | [Contact](https://www.skisantafe.com/) |
| Ski Apache | ski-apache | Robots.txt allows the dated status page. The terms prohibit systematic or automated data collection. Only facts are kept. | [Terms](https://www.skiapache.com/terms-conditions/) | [Contact](https://www.skiapache.com/contact/) |
| Arizona Snowbowl | arizona-snowbowl | Robots.txt allows the public conditions page. The terms allow personal use only and prohibit robots. Only facts are kept. The page gives no date. | [Terms](https://www.snowbowl.ski/website-terms-of-use/) | [Contact](https://www.snowbowl.ski/contact-us/) |
| Sunrise Park Resort | sunrise-park | Robots.txt allows the dated snow report. It lists lifts, runs and grooming. | None found | [Contact](https://sunrise.ski/contact-us/) |

### Allowed only with a key or an agreement

6 mapped mountains.

| Provider | Mountains | Basis | Terms | Ask |
| --- | --- | --- | --- | --- |
| Alterra Mountain Company, keyed reports | blue-mountain, june-mountain, palisades-tahoe, solitude, sugarbush | The page loads its status by script from a feed service, and names no address there that answers without a key. | [Terms](https://www.alterramtn.co/en/terms-of-use) | [Contact](https://www.alterramtnco.com/) |
| SnoCountry | – | The feed needs a key and an agreement. Ski Maine and others take their reports from it. | [Terms](https://snocountry.com/privacy-policy-terms) | [Contact](https://snocountry.com/) |
| OpenSnow | – | Terms prohibit automated access. A data licence is available. | [Terms](https://support.opensnow.com/legal/terms) | [Contact](https://support.opensnow.com/legal/partnerships) |
| Lumiplan (Skiplan) | – | Runs the status systems of many resorts. Its terms allow personal use only. | [Terms](https://www.lumiplan.com/mentions-legales) | [Contact](https://www.lumiplan.com/) |
| Showdown | showdown | The report requests data with an embedded API key. The terms limit use to personal, noncommercial purposes and restrict bulk copying. | [Terms](https://www.showdownmontana.com/terms-conditions) | [Contact](https://www.showdownmontana.com/contact-us) |

### Blocked by robots.txt, a firewall or a challenge

42 mapped mountains.

| Provider | Mountains | Basis | Terms | Ask |
| --- | --- | --- | --- | --- |
| Mt. Baldy Resort (California) | mt-baldy | The mountain operations host returns a web page for robots.txt. The reader cannot verify access to its status API. | None found | [Contact](https://mtbaldyresort.com/) |
| Alterra Mountain Company, other resorts | crystal-mountain, mont-tremblant, snowshoe-mountain, stratton | The report page answers with a bot challenge. | [Terms](https://www.alterramtn.co/en/terms-of-use) | [Contact](https://www.alterramtnco.com/) |
| Olympic Regional Development Authority | belleayre, gore, whiteface | The firewall refuses an identified program, even for robots.txt. | None found | [Contact](https://orda.org/) |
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
| Lake Louise Ski Area | lake-louise | The status host answers for robots.txt with its own web page, so its rules are unknown. | None found | [Contact](https://www.skilouise.com/contact-us/) |
| Station touristique Baie-des-Sables | station-touristique-baie-des-sables | The website certificate has expired, so robots.txt cannot be read. | None found | [Contact](https://www.baiedessables.com/) |
| Mount Jefferson Ski Area | mount-jefferson | Only a Facebook page, and its robots.txt disallows programs. | None found | [Contact](https://www.facebook.com/profile.php?id=100063549221774) |
| Red Hill Outing Club | red-hill-outing-club | Only a Facebook page, and its robots.txt disallows programs. | None found | [Contact](https://www.facebook.com/p/Red-Hill-Ski-Club-100064893004127/) |
| Smokey Mountain Ski Club | smokey-mountain-ski-club | The website has an invalid certificate, so robots.txt cannot be read. | None found | [Contact](https://skismokey.ca/) |
| I Ski NY | – | Terms prohibit automated access or scraping. | [Terms](https://www.iskiny.com/terms-and-conditions/) | [Contact](https://www.iskiny.com/) |
| Pennsylvania Ski Areas Association | – | The website refuses an identified program. (403) | None found | [Contact](https://www.skipa.com/) |
| Association des stations de ski du Québec (Maneige) | – | The website refuses an identified program. (403) | None found | [Contact](https://maneige.ski/) |
| Indy Pass | – | Terms prohibit automated access, scraping and data extraction. | [Terms](https://www.indyskipass.com/website-terms-of-use) | [Contact](https://www.indyskipass.com/) |
| Liftie | – | The website refuses an identified program. Its data comes from the resorts’ own pages, so their terms apply to it. | None found | [Contact](https://github.com/pirxpilot/liftie) |
| OnTheSnow | – | Terms prohibit any automated access and any use that is not personal. | [Terms](https://www.onthesnow.com/news/onthesnow-terms-conditions/) | [Contact](https://www.onthesnow.com/) |
| Snow-Forecast.com | – | Terms allow personal use only. Commercial use needs a licence. | [Terms](https://www.snow-forecast.com/pages/terms) | [Contact](https://www.snow-forecast.com/) |
| Bear Valley | bear-valley | The embedded report host refused the robots.txt request. | None found | [Contact](https://www.bearvalley.com/contact-us) |
| China Peak Mountain Resort | china-peak | The embedded report host refused the robots.txt request. | None found | [Contact](https://www.skichinapeak.com/) |
| Apex Mountain Resort | apex-mountain | The website refuses an identified program, even for robots.txt. | None found | [Contact](https://apexresort.com/) |
| Alyeska Resort | alyeska | The website answers an identified program with a bot challenge. | None found | [Contact](https://www.alyeskaresort.com/contact/) |
| Mountain High | mountain-high | robots.txt disallows the whole website. | None found | [Contact](https://www.mthigh.com/) |
| Pebble Creek | pebble-creek | Robots.txt disallows /umbraco/, which serves the trail conditions and snow report data. | None found | [Contact](https://pebblecreekskiarea.com/contact-us/) |
| Soldier Mountain Ski Area | soldier-mountain | The site returned HTTP 403 for robots.txt. The reader cannot confirm access. | None found | [Contact](https://soldiermountain.com/) |
| Snow King Mountain | snow-king-mountain | robots.txt allows the website, but it answers an identified program with a bot challenge. No report was read. | None found | [Contact](https://snowkingmountain.com/) |
| Great Divide Ski Area | great-divide | The conditions page needs a script whose host returns 403 for robots.txt. The site terms also prohibit automated collection. | [Terms](https://www.skigd.com/terms-of-use) | [Contact](https://www.skigd.com/contact-us) |
| Cascade Mountain | cascade-mountain | The website answers an identified program with a bot check, even for robots.txt. | None found | [Contact](https://www.cascademountain.com/) |
| Brundage Mountain | brundage | The website refuses an identified program. (403) | None found | [Contact](https://brundage.com/) |
| Lost Trail Ski Area | lost-trail | The website refuses the status service. (403 for robots.txt) Its report counts open lifts and runs without naming them. | [Terms](https://losttrail.com/lost-trail-policies/) | [Contact](https://losttrail.com/contact-us/) |

### No feed that a program can read

146 mapped mountains.

| Provider | Mountains | Basis | Terms | Ask |
| --- | --- | --- | --- | --- |
| Mont-Sainte-Anne | mont-sainte-anne | The page gives no status for each alpine lift or run that a program can read. | [Terms](https://skircr.com/legal/privacy-policy/) | [Contact](https://mont-sainte-anne.com/nous-joindre/) |
| Mountain Creek | mountain-creek | No status for each lift or run that a program can read. | [Terms](https://mountaincreek.com/terms) | [Contact](https://mountaincreek.com/contact/) |
| Thunder Ridge Ski Area | thunder-ridge | No status for each lift or run that a program can read. | [Terms](https://thunderridgeski.com/terms-conditions/) | [Contact](https://thunderridgeski.com/the-mountain/contact/) |
| Ski Bradford | ski-bradford | Names and statuses stand in separate columns that a program cannot pair reliably. | [Terms](https://skibradford.com/terms-and-conditions/) | [Contact](https://skibradford.com/contact-us/) |
| Snow Trails | snow-trails | No status for each lift or run that a program can read. | [Terms](https://www.snowtrails.com/footer/terms-of-use) | [Contact](https://www.snowtrails.com/contact-us) |
| Cape Smokey | cape-smokey | No status for each lift or run that a program can read. | [Terms](https://www.capesmokey.ca/terms-conditions/) | [Contact](https://www.capesmokey.ca/contacts/) |
| Massanutten Resort | massanutten | The page loads its status by script from an address that it does not name. | [Terms](https://www.massresort.com/about/terms-of-use/) | [Contact](https://www.massresort.com/contact/) |
| Ober Mountain | ober-mountain | No status for each lift or run that a program can read. | [Terms](https://www.obergatlinburg.com/terms-of-use) | [Contact](https://www.obergatlinburg.com/contact-us) |
| Bear Creek Mountain Resort | bear-creek-mountain-resort-ski-slopes | The page gives counts and lists of open runs, not a status for each. | [Terms](https://www.bcmountainresort.com/policies/) | [Contact](https://www.bcmountainresort.com/contact-us/) |
| Bousquet Mountain | bousquet-mountain | Both statuses stand in every row, and style rules decide which one shows. | [Terms](https://bousquetmountain.com/terms-and-conditions/) | [Contact](https://bousquetmountain.com/contact/) |
| Catamount Mountain | catamount | The page gives no status for each lift or run that a program can read. | [Terms](https://catamountski.com/?view=article&id=86:privacy-policy) | [Contact](https://catamountski.com/contact-us) |
| Boyce Park Ski Area | boyce-park | No status for each lift or run that a program can read. | [Terms](https://www.alleghenycounty.us/Site-Footer/Disclaimers-and-Privacy-Policy) | [Contact](https://www.alleghenycounty.us/Services/Human-Services-DHS/Contact-DHS) |
| Mont Fortin | mont-fortin | No status for each lift or run that a program can read. | [Terms](https://montfortin.saguenay.ca/avis-juridiques) | [Contact](https://montfortin.saguenay.ca/nous-joindre) |
| Saw Creek Estates Ski Area | saw-creek-estates | A private hill without a public report. | [Terms](https://sawcreek.org/terms-of-service/) | [Contact](https://sawcreek.org/community-contacts/) |
| Titus Mountain | titus-mountain | No status for each lift or run that a program can read. | [Terms](https://www.titusmountain.com/termsandconditions) | [Contact](https://www.titusmountain.com/contact) |
| Woods Valley | woods-valley | No status for each lift or run that a program can read. | [Terms](https://woodsvalleyskiarea.com/policies-and-faqs/) | [Contact](https://woodsvalleyskiarea.com/contact-us/) |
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
| Mt. Baker | mt-baker | The snow report lists anticipated operations, without actual opening status for each chair or run. | None found | [Contact](https://www.mtbaker.us/contact-info/) |
| Shames Mountain | shames-mountain | The snow report lists groomed runs and general operating hours without individual lift or run opening statuses. | None found | [Contact](https://mymountaincoop.ca/contact/get-in-touch/) |
| Bluewood | bluewood | The mountain report gives snow conditions without individual lift or trail opening statuses. The published policy covers privacy. | [Terms](https://bluewood.com/privacy) | [Contact](https://bluewood.com/contact) |
| Mt. Shasta Ski Park | mt-shasta-ski-park | The report is a published Google document. Its address redirects to another website, which the reader does not follow, and it never says that a run is open. | None found | [Contact](https://www.skipark.com/) |
| Ski Land | ski-land | The home page gives opening days in prose. The trail conditions page holds no data, and snow and grooming reports appear only on social media. | None found | [Contact](https://skilandfairbanks.com/contact-us/) |
| Arctic Valley Ski Area | arctic-valley | The conditions page gives planned hours for each lift, without a date of their own or an opening status. They stay on the page on days when the area is closed. Runs have only grooming dates. | None found | [Contact](https://arcticvalley.org/contact/) |
| Donner Ski Ranch | donner-ski-ranch | The lift status page shows the planned schedule for each day, without actual opening status. | None found | [Contact](https://www.donnerskiranch.com/contact) |
| Loveland Basin Ski Area | loveland-basin | The resort says it does not update the lift and trail report for daily weather or mechanical closures and holds. The daily snow report gives totals only. | None found | [Contact](https://skiloveland.com/) |
| Wolf Creek Ski Area | wolf-creek | The report gives a lift count and hike-to area openings. It does not identify individual open lifts or runs. Grooming alone cannot establish openings. | None found | [Contact](https://wolfcreekski.com/) |
| Kelly Canyon Ski Resort | kelly-canyon | The snow report gives snow measurements and grooming without individual opening status. The terms limit use to personal, noncommercial purposes. | [Terms](https://kellycanyonresort.com/terms-and-conditions) | [Contact](https://kellycanyonresort.com/) |
| Pomerelle Mountain Resort | pomerelle | The conditions page gives totals. The lift table lists scheduled hours and has empty status cells. Run icons mark difficulty. | None found | [Contact](https://www.pomerelle.com/contact) |
| Wasatch Peaks Ranch | wasatch-peaks-ranch | Private club. No public status report was found, and its website closed the connection before it answered with robots.txt. | None found | [Contact](https://www.wasatchpeaksranch.com/) |
| Silverton Mountain | silverton-mountain | The snow report page gives a forecast and road news, without an opening status for the lift or any run. | None found | [Contact](https://silvertonmountain.com/) |
| Ski Cooper | ski-cooper | The daily report of lifts and runs exists only as pictures, without text that a program can read. | None found | [Contact](https://www.skicooper.com/contact-us/) |
| Snowy Range Ski Area | snowy-range | The lift report explains “Open” as open for the season and has no date. On 30 December 2026 it listed the Virginian lift as open while the home page listed it as closed. | None found | [Contact](https://snowyrangeski.com/hours-and-directions/) |
| Pine Creek Ski Area | pine-creek | The website gives planned lift hours and public days. Its conditions page still shows the end of last season. | None found | [Contact](https://www.pinecreekskiresort.com/contact-info) |
| Turner Mountain | turner-mountain | The resort publishes operating dates and hours, cameras and a weather station, without individual lift or trail status. | None found | [Contact](https://www.skiturner.com/contact.html) |
| Antelope Butte | antelope-butte | The public report describes planned operations. The map cannot distinguish plans from confirmed openings. | None found | [Contact](https://www.skiantelopebutte.com/weather-reports) |
| Yellowstone Club | yellowstone-club | A private club. Its public site reports only summer trails, and no lift or run in winter. | None found | [Contact](https://yellowstoneclub.com/contact) |

<!-- coverage: end -->

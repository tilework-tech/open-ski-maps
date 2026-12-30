# Live weather

The maps read weather from the national service of each mountain's country. Both allow commercial use without a key or a contract.

| | United States | Canada |
| --- | --- | --- |
| Service | [National Weather Service API](https://www.weather.gov/documentation/services-web-api) | [ECCC MSC GeoMet](https://eccc-msc.github.io/open-data/en/msc-geomet/ogc_api/) |
| Terms | [Public domain](https://www.weather.gov/disclaimer). Do not imply endorsement. | [ECCC Data Services End-use Licence](https://eccc-msc.github.io/open-data/en/licence/), not the Open Government Licence. Credit it as "Data Source: Environment and Climate Change Canada". |
| Now and the rest of today | Forecast grid cells of the summit and the base | Hourly station reports, then the nearest city forecast |
| Yesterday | Nearest station, then up to three others if it is silent or cannot measure snow | The same hourly station reports |
| Requests for each map | 4 or 5, and up to 4 more when the nearest station is silent or cannot measure snow | 2, or 3 where no station nearby reports clouds |
| Browser access | `Access-Control-Allow-Origin: *`, no custom headers | The same |

Open-Meteo is not used. Its free service excludes commercial use. Do not add a provider before its terms allow this site.

## How the numbers are made

[engine/weather.js](../engine/weather.js) turns either service into hourly values for the summit and the base. They are estimates:

- **Temperature** changes by 6.5 °C per 1,000 m between the source and the mountain. On calm, clear nights valleys can be colder than summits, so a summit low can be several degrees too cold.
- **Wind** from a forecast cell is used as it is. Wind from a station follows the 1/7 power law for height. Gusts work the same way, but come only from the source that gave the wind of that hour. Many Canadian stations send a gust only when there is one, and a gust from a distant station on the coast says nothing about a summit. Without a gust from that source, the map shows none.
- **Snow** is the forecast amount where NWS gives one. Elsewhere it is ten times the measured water when the air is at or below 1 °C. Gauges miss light snow, and some US stations cannot detect rain or snow at all, so yesterday can look dry there. Each hour records whether anything reported precipitation, so that no report is not mistaken for no snow.
- **Sky** follows what is falling now, then fog within 300 m of the height of the station that saw it, then clouds. A chance of snow is not snow, and Canadian reports of snow or fog count only within 75 km.
- **Canadian stations** are ranked for each end of the mountain, with 100 m of height counting as much as 10 km of distance. Only stations of ECCC and NAV CANADA are used, because other networks have terms of their own. Values that failed ECCC's quality checks are dropped.

If a service fails, its data is incomplete, a US forecast is a day old, or Canadian stations have been silent for three hours, the map keeps its dated snapshot and says so. An open map reads the weather again every 15 minutes. If that fails, it keeps the last report and shows when it was read.

A [saved mountain](offline-maps.md) keeps its last report on the device. The map shows it, marked "Saved" with the time when it was read, until a newer one arrives. It has no age limit, but a newer snapshot in the pack replaces it.

## Previous Day

The report keeps hourly values for yesterday and today so far, and for the 16 hours before yesterday where a station has them. Those extra hours give yesterday morning its own 24 hours of snow and its own snow cue.

Between two hours, temperature, wind and clouds are interpolated. The 24-hour snow total is left out when hours are missing or nobody measured precipitation. If there is no hourly weather near the chosen time, the map shows the one daily report instead: the temperature range, the wind at noon and the snow of the whole day.

## Snow cue

[engine/cue.js](../engine/cue.js) suggests what the snow surface may be like. It uses only the weather estimates above. It does not know about grooming, snowmaking or skier traffic, and the map says so.

The first rule that fits at the summit or the base wins:

| Cue | Rule |
| --- | --- |
| Likely fresh snow | At least 3 in of new snow in 24 hours, with no rain and no 35 °F since the last of it |
| Likely wet snow | It rains now, above freezing |
| Likely softening / spring snow | 35 °F or more now, between 9:00 and 18:00 |
| Likely to be icy | Rain or 35 °F, then at least 3 hours at 28 °F or less and less than 1 in of new snow. It must still be 30 °F or less |
| Likely wind-scoured | Sustained wind of 25 mph or more in at least 3 of the last 12 hours, all of them below freezing |

There is no cue when no rule fits. There is also none unless at least 22 of the last 24 hours have readings, the last reading is recent, and precipitation is known for all of them.

## Settings

| Build variable | Effect |
| --- | --- |
| `VITE_LIVE_WEATHER=false` | Snapshots only. Live weather is on by default. |
| `VITE_WEATHER_FEED=/live/weather/` | Try a ready report first, then the service. Off by default. |

The sandboxed preview never asks for weather.

## Ready reports

A visitor's browser can do everything alone. Ready reports help when traffic grows, because ECCC asks anyone who sends more than [86,400 requests a day](https://eccc-msc.github.io/open-data/en/usage-policy/) to get in touch, and does not say whether visitors of one site count together. At 2 requests for each map, that is about 43,000 Canadian maps a day.

```sh
npm run live:weather                          # every mountain, into .cache/live/weather
npm run live:weather -- --only stowe,burke    # some mountains
```

This writes one `<slug>.json` for each mountain. All mountains together need about 1,000 requests and take one or two minutes. A mountain that fails is listed and keeps its old file. The site ignores a report that is more than two hours old, so a stopped schedule does no harm.

### Proposed schedule

Nothing below is switched on. It needs approval, and a workflow file that runs on `main` with the deploy role:

1. Run at minutes 12 and 42 of every hour (`12,42 * * * *`). Stations report on the hour and arrive a few minutes later. GitHub can start scheduled runs late, which the two-hour limit allows for.
2. Run `npm ci` and `npm run live:weather`, then upload without `--delete`:

   ```sh
   aws s3 sync .cache/live/weather "s3://$BUCKET/live/weather" --cache-control "public,max-age=300"
   ```

3. First add `--exclude "live/weather/*"` to the last upload in `deploy.yml`. That step uses `--delete`, so without it every deploy removes the reports. The step already protects the [history of lift status](../infra/README.md#live-status) this way.
4. Set `VITE_WEATHER_FEED=/live/weather/` in the build only after the first upload. Until then every map would log a missing file in the browser console.

Two runs an hour send about 12,000 requests a day to ECCC and 34,000 to NWS.

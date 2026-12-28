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
- **Wind** from a forecast cell is used as it is. Wind from a station follows the 1/7 power law for height.
- **Snow** is the forecast amount where NWS gives one. Elsewhere it is ten times the measured water when the air is at or below 1 °C. Gauges miss light snow, and some US stations cannot detect rain or snow at all, so yesterday can look dry there.
- **Sky** follows what is falling now, then fog within 300 m of the height of the station that saw it, then clouds. A chance of snow is not snow, and Canadian reports of snow or fog count only within 75 km.
- **Canadian stations** are ranked for each end of the mountain, with 100 m of height counting as much as 10 km of distance. Only stations of ECCC and NAV CANADA are used, because other networks have terms of their own. Values that failed ECCC's quality checks are dropped.

If a service fails, its data is incomplete, a US forecast is a day old, or Canadian stations have been silent for three hours, the map keeps its dated snapshot and says so. An open map reads the weather again every 15 minutes.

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

3. First add `--exclude "live/weather/*"` to the last upload in `deploy.yml`. That step uses `--delete`, so without it every deploy removes the reports. [Lift status](live-feeds.md#publish) needs a similar line.
4. Set `VITE_WEATHER_FEED=/live/weather/` in the build only after the first upload. Until then every map would log a missing file in the browser console.

Two runs an hour send about 12,000 requests a day to ECCC and 34,000 to NWS.

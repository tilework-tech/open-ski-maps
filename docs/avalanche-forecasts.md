# Avalanche forecasts

Backcountry shows the danger rating of the avalanche center whose zone covers the mountain. The card leads to the center's full forecast. Where no zone covers the mountain, there is no card.

## Sources

| | United States | Canada |
| --- | --- | --- |
| Service | [Avalanche.org public API](https://github.com/NationalAvalancheCenter/Avalanche.org-Public-API-Docs), run for the US avalanche centers | [Avalanche Canada API](https://avalanche.ca/data-sharing-policy) |
| Terms | Written for other sites to use. Do not change the meaning or accuracy of a rating, and let it expire. It states no license, required credit or rate limit | [Terms since December 17, 2026](https://avalanche.ca/developers/terms): free, also for commercial use, but only with a private key |
| Browser access | `Access-Control-Allow-Origin: *`, no key | No. The key must stay out of web code |
| Status | On | **Off** |

### Canada

Some addresses of the Canadian API still answer without a key. Do not use them. The terms replace every earlier permission, and we never get past a key. To turn Canada on:

1. Someone who can sign for the project reads and accepts the terms. They include an indemnity (8.5).
2. Keep the key on a server. A function like [the one for lift status](live-feeds.md) can pass on the forecast for one mountain at a time. The terms forbid passing on the data as a feed (3.2).
3. Show every elevation band, the issue and expiry times, a link to the current forecast of that area, and the credit “Avalanche forecast from Avalanche Canada” on the same view. Credit the agency instead where Parks Canada, Kananaskis or Avalanche Québec issued it.

## How a rating is read

[engine/avalanche.js](../engine/avalanche.js) does all of this:

- **Zone.** The first of the map center, the summit and the base that lies in a zone decides. Zones end at ridges, so a summit can fall just outside the zone that covers its slopes.
- **Rating.** `danger_level` from 1 to 5 on the [North American Public Avalanche Danger Scale](https://avalanche.org/avalanche-encyclopedia/danger-scale/), in its [official colors](https://github.com/NationalAvalancheCenter/north-american-public-avalanche-danger-scale/blob/main/COLORS.md). Any other number is no rating.
- **Expiry.** A rating shows only between the issue and expiry times, which the service gives in UTC without saying so. After that the card says "No current danger rating" and keeps the link. The map layer can hold old ratings, so do not remove this check.
- **Season.** Without a current rating, a zone marked `off_season` has no card. A forecast issued today still counts, because some centers leave the mark on.
- **Elevation bands.** The documented map layer has only the overall rating. The bands come from `/v2/public/products`, which is public but not in the documentation. They show only if the zone, rating and expiry time match and the highest band equals the rating. The newest match counts. Otherwise the overall rating stands alone, as it does for Utah, whose center sends no bands.
- **Dates in that request.** The service filters by the day a forecaster began to write, which can be the day before a forecast was issued.
- **Names of the bands.** The service calls them upper, middle and lower. Each center sets its own heights, so the card does not say "alpine" or "treeline".

## Requests

Nothing is asked until a visitor opens Backcountry on a US map. That takes two requests, about 110 KB compressed for all zones and a few KB for the center. The rating shows before the second answer arrives. An open Backcountry view asks again after 15 minutes, or after 2 if the service failed. The last rating stays until it expires.

A rating is never kept on the device, not even with a [saved mountain](offline-maps.md). A map that opens without a connection has no card, and the Backcountry bar, where the map has computed navigation, says that no forecast is shown.

The map layer also marks zones under an avalanche warning. The card does not show that mark yet.

On an upright phone the card shows the rating, the bands and the link. A tap on Key adds the center and the issue and expiry times.

The card is only for today, so Previous Day hides it. The sandboxed preview never asks.

A rating is for a region. Never color a slope, a run or a computed line with it.

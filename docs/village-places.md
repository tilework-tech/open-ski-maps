# Village places

The Village layer shows parking, buses, ski shops, food and essentials in the town around a mountain. They come from OpenStreetMap when somebody asks for them. The layer is off at first, and an open map makes no request for it.

[On the map](#on-the-map) · [Requests](#requests) · [What is chosen](#what-is-chosen) · [OpenStreetMap](#openstreetmap) · [Before the service exists](#before-the-service-exists) · [Google Maps](#google-maps) · [Where the code is](#where-the-code-is)

## On the map

- **Two ways in.** Switch on Village in Layers, or choose Load village places in Find. The choice in Layers stays for other mountains, and those then load their places once the map is open.
- **Signs in the snow.** Each category has a sign with its own shape and color. They are [stakes](../engine/docs.md) like notes, so a ridge, a building or a tree hides them.
- **Room.** Where signs would cover each other, the more useful one stays. The others appear as the view comes closer. Find lists all of them. Names of lodges and peaks keep their place, and a sign can stand behind one.
- **Search words.** Find also knows the category, so "rental", "shuttle" and "restaurant" work.
- **Out of reach.** The switch goes off and a line below it says why. Switching it on again tries again.
- **Not offline.** A [saved mountain](offline-maps.md) has no village places without a connection.

## Requests

`GET /api/village/<slug>` answers:

```json
{
  "slug": "example",
  "fetchedAt": "2027-01-02T12:00:00.000Z",
  "license": "ODbL-1.0",
  "attribution": "© OpenStreetMap contributors",
  "attributionUrl": "https://www.openstreetmap.org/copyright",
  "places": [
    { "id": "n1", "name": "First Cup", "category": "dining", "kind": "Cafe", "lat": 45.006, "lon": -100, "url": "https://cup.example/", "hours": "Mo-Su 07:00-15:00" }
  ]
}
```

- **`places`** are in the order of their use, with the nearest of each category first. `category` is `parking`, `transit`, `ski`, `dining` or `essentials`. `url`, `hours` and, for parking, `fee` (`yes` or `no`) are there when OpenStreetMap has them. `hours` is its text, unchanged.
- **`{ "slug": "…", "unavailable": true }`** means that OpenStreetMap is out of reach and nothing is kept.
- **`null`** means that there is no such mountain.
- When OpenStreetMap is out of reach, the status is still 200, because browsers log every refused request as an error. The function never answers 403 or 404, which the distribution replaces with a page.

## What is chosen

- At most 120 places, inside the square of the map. Each category gets a share, and the nearest of all others fill the rest. Distance counts from the nearest bottom station of a lift.
- Parking without a name counts only within 250 m of a bottom station. Private parking is left out.
- Lodges, restaurants and patrols that the map already has are left out, and so are lift stations. The function knows them from the packs, which its build reads.
- Two objects of a category with the same name within 150 m are one place, such as the two sides of a bus stop.

## OpenStreetMap

- **Server:** only `overpass.private.coffee`, whose [terms](https://overpass.private.coffee/) allow any project. Never add `overpass-api.de`: its operator [asks apps to stay away](https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances).
- **Pace:** one question for each mountain in 14 days, and only when somebody asks. At most five run at once. The server asks for a notice before more than ten.
- **Busy server:** it often answers 504 at once and asks for a pause of 10 seconds. The function keeps to that, and tries up to three times in 26 seconds. One request lasts 8 seconds at most. Whoever can get an older answer does not wait.
- **Failure:** an older answer still serves, and the next try comes after 10 minutes. Without one, it comes after two minutes.
- **Half an answer** is never kept. Overpass reports a timeout in `remark` inside a normal answer.
- **License:** the answers are under the Open Database License, in files of their own, never in the packs. Each card and the layer credit OpenStreetMap.

## Before the service exists

`/live/village.json` says `{ "ready": true }` once the stack has the function. Until then the map asks for nothing else and says that village places are not available yet. The file in the repository says `false`. The `deploy` workflow changes it when it can update the function, and the `deploy-stack` workflow does so after it has created it.

## Google Maps

The card of every lodge, restaurant, patrol and village place has the link Open in Google Maps. It is a [Maps URL](https://developers.google.com/maps/documentation/urls/get-started) with the coordinates. It needs no key, costs nothing, and loads nothing from Google before somebody opens it.

A map from Google inside the card is not built. It would need:

1. A key for the [Maps Embed API](https://developers.google.com/maps/documentation/embed/get-api-key) in a Google Cloud project with billing. The API itself is free. Restrict the key to this API and to the site's addresses.
2. The key as the repository variable `VITE_GOOGLE_MAPS_EMBED_KEY`, passed to the build step in `deploy.yml`, and from `web/src/main.ts` to the engine as an option. Without it, the cards must stay as they are.
3. An `<iframe>` that loads only after a tap, because it tells Google who looks at which place. Its address is `https://www.google.com/maps/embed/v1/place?key=…&q=…`.

## Where the code is

| Part | File |
| --- | --- |
| Function, and the choice of places | [infra/village-lambda/](../infra/village-lambda/) |
| Reader on the page | [web/src/village.ts](../web/src/village.ts) |
| Layer, checks and room for signs | [engine/village.js](../engine/village.js) |
| Signs | [engine/markers3d.js](../engine/markers3d.js) |
| Cards and search | [engine/inspect.js](../engine/inspect.js) |
| Link to Google Maps | [engine/directions.js](../engine/directions.js) |

To try the function for one mountain from a computer:

```sh
node infra/village-lambda/build.mjs
node -e "
import('./infra/village-lambda/handler.mjs').then(async ({ createHandler }) => {
  const maps = JSON.parse(require('fs').readFileSync('dist-village-lambda/maps.json'))
  const store = { read: async () => null, write: async () => {} }
  const event = { rawPath: '/api/village/killington', requestContext: { http: { method: 'GET' } } }
  console.log((await createHandler({ maps, store })(event)).body)
})"
```

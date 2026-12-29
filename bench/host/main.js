// The smallest page that can show and swap maps. Both engines under test get
// the same one, so a difference in a result comes from the engine.
import { mountSkiMap } from "@engine/index.js";

const host = document.querySelector("#host");
window.bench = {
  root: () => host.firstElementChild.shadowRoot,
  async open(slug, options) {
    window.map = mountSkiMap(host, "/mountains/" + slug + "/pack/", options);
    const pack = (window.bench.pack = await window.map.ready),
      { trails, lifts, lodges, ops } = pack;
    // Pick features by shape, so every mountain runs the same steps.
    const most = (list, size) =>
      list.reduce((a, b) => (size(b) > size(a) ? b : a), list[0])?.id;
    window.bench.features = {
      trail: most(
        trails.filter((t) => !t.area && !ops.closed(t, false)),
        (t) => t.length_m ?? 0,
      ),
      lift: most(
        lifts.filter((l) => !ops.closed(l, false)),
        (l) => l.rise_m ?? 0,
      ),
      lodge: lodges[0]?.id,
    };
  },
  close() {
    window.map.destroy();
    window.map = window.bench.features = window.bench.pack = null;
  },
};
const params = new URLSearchParams(location.search),
  slug = params.get("mountain");
if (slug)
  window.bench
    .open(slug, { layers: { backcountry: params.has("backcountry") } })
    .then(() => (window.bench.ready = true));

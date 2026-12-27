import { osm, elevation } from "./data";
export function showLodge(panel, f, state, feet, official, clear) {
  panel.hidden = false;
  panel.innerHTML =
    '<button class="dismiss" aria-label="Close lodge">×</button>';
  const row = (tag, text) => {
    const e = document.createElement(tag);
    e.textContent = text;
    panel.append(e);
    return e;
  };
  panel.querySelector(".dismiss").onclick = clear;
  row("small", feet + " · " + (state.previous ? "Previous day" : "Today"));
  row("h2", f.name);
  row("p", f.description);
  const lift = osm.lifts.find((l) => l.name === f.near);
  if (lift) {
    row("h4", "Nearby lift");
    row(
      "p",
      lift.name + " · " + lift.seats + " rider" + (lift.seats === 1 ? "" : "s"),
    );
    const ends = [lift.p[0], lift.p.at(-1)];
    row(
      "p",
      ends
        .map(
          (q) =>
            Math.round(elevation(...q) * 3.28084).toLocaleString("en-US") +
            " ft",
        )
        .join(" → "),
    );
  }
  row("div", "Check opening hours and access with the mountain.").className =
    "season";
  official.textContent = "Visit mountain website ↗";
  panel.append(official);
  panel.scrollTop = 0;
}

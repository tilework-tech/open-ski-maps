// The avalanche forecast at the top of the Backcountry bar. The whole card is
// one link to the full forecast.
import { dangerScale } from "./avalanche.js";

const node = (tag, className = "", text = "") => {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
};
/** A number on the color that the danger scale gives it. */
function badge(level) {
  const { color = "", ink = "" } = dangerScale[level] ?? {};
  const el = node("b", "", level ?? "–");
  el.style.background = color;
  el.style.color = ink;
  return el;
}

/** `show` takes what `forecastAt` returns, and hides the card without it. */
export function forecastCard(weather) {
  const card = node("a");
  card.id = "avalanche";
  card.target = "_blank";
  card.rel = "noopener noreferrer";
  card.hidden = true;
  const date = (time) => weather.label(time).replace(" " + weather.zone, "");
  function show(forecast) {
    card.hidden = !forecast;
    if (!forecast) return;
    const { level, bands, center, zone, issued, expires, link } = forecast;
    if (link) card.href = link;
    else card.removeAttribute("href");
    const rating = node(
      "strong",
      "",
      level
        ? dangerScale[level].name + " avalanche danger"
        : "No current danger rating",
    );
    const heights = node("div", "bands");
    for (const band of bands) {
      const item = node("span", "", band.name + " ");
      item.append(badge(band.level));
      heights.append(item);
    }
    const source = node("div", "source");
    source.append(
      node("em", "", [center, zone].filter(Boolean).join(" · ")),
      " ",
      node("u", "", link ? "Forecast ↗" : ""),
    );
    card.replaceChildren(badge(level), rating, heights, source);
    if (level)
      card.append(
        node(
          "time",
          "",
          `Issued ${date(issued)} · expires ${date(expires)} ${weather.zone}`,
        ),
      );
  }
  return { card, show };
}

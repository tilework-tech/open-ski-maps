// The lodge panel shows only what the pack knows. Nothing is filled in.
const amenityNames = {
  bar: "Bar",
  cafe: "Cafe",
  fast_food: "Quick service",
  first_aid: "First aid",
  locker: "Lockers",
  pub: "Pub",
  restaurant: "Restaurant",
  toilets: "Restrooms",
  "shop:ski": "Ski shop",
  "shop:sports": "Sports shop",
  "shop:ticket": "Tickets",
};
const clock = (h) => ((h + 11) % 12) + 1 + (h % 24 < 12 ? "am" : "pm");
const shortClock = (h) => (h === 12 ? "Noon" : clock(h));

/** Crowd reports stay in this map view until it closes. */
export function lodgePanel({ panel, weather, link, onClose }) {
  const reports = new Map();
  const node = (tag, text = "", className = "") => {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = className;
    return el;
  };
  function show(f, state, elevation) {
    panel.hidden = false;
    panel.replaceChildren();
    const close = node("button", "×", "dismiss");
    close.setAttribute("aria-label", "Close lodge");
    close.onclick = onClose;
    panel.append(
      close,
      node(
        "small",
        elevation + " · " + (state.previous ? "Previous day" : "Today"),
      ),
      node("h2", f.title ?? f.name),
    );
    const services =
      f.services ??
      f.amenities
        ?.map((a) => amenityNames[a])
        .filter(Boolean)
        .join(" · ");
    const details = [
      ["Dining", f.dining],
      ["Drinks", f.drinks],
      ["Services", services],
    ].filter(([, text]) => text);
    if (!details.length && f.description)
      panel.append(node("p", f.description));
    for (const [title, text] of details)
      panel.append(node("h4", title), node("p", text));
    panel.append(
      node(
        "div",
        details.length
          ? "Seasonal offerings · Check hours before visiting"
          : "No services are listed yet. Add a note if you know this lodge.",
        "season",
      ),
    );
    if (f.busyness) panel.append(activity(f, state));
    panel.append(...crowd(f, state));
    if (f.url) {
      const official = link(f);
      official.textContent = "Open official page ↗";
      panel.append(official);
    }
    panel.scrollTop = 0;
  }
  function activity({ busyness }, state) {
    const { from, typical } = busyness,
      report = state.weather;
    const weekend = weather.weekend(report.time),
      shelter =
        report.wet || report.fog || report.snowing || report.base?.temp < 18;
    const group = node("div", "", "activity"),
      bars = node("div", "", "bars"),
      times = node("div", "", "times");
    typical.forEach((value, i) => {
      const score = Math.min(
        0.99,
        value * (weekend ? 1.12 : 0.84) * (shelter ? 1.16 : 1),
      );
      const bar = node("i");
      bar.style.height = score * 100 + "%";
      bar.title =
        clock(from + i) +
        " · " +
        (score > 0.68 ? "Busy" : score > 0.35 ? "Moderate" : "Quiet");
      bars.append(bar);
      if (i % 2 === 0) times.append(node("span", shortClock(from + i)));
    });
    const peak = from + typical.indexOf(Math.max(...typical));
    group.append(
      node("h4", "Lodge activity"),
      node("div", "Typical / estimated · " + (weekend ? "Weekend" : "Weekday")),
      bars,
      times,
      node(
        "p",
        "Usually busiest " +
          shortClock(peak).toLowerCase() +
          " to " +
          clock(peak + 2) +
          " " +
          weather.zone,
      ),
    );
    return group;
  }
  function crowd(f, state) {
    const key = f.id + weather.day(state.weather.time);
    const choices = node("div", "", "choices"),
      status = node("div");
    status.role = "status";
    function render() {
      const choice = reports.get(key);
      for (const b of choices.children)
        b.setAttribute("aria-pressed", String(b.textContent === choice));
      status.textContent = choice
        ? "Prototype · Saved here · " + choice + " · Undo"
        : "Prototype · Only in this preview until reload";
      status.onclick = choice
        ? () => {
            reports.delete(key);
            render();
          }
        : null;
    }
    for (const text of ["Quiet", "Moderate", "Busy"]) {
      const b = node("button", text);
      b.onclick = () => {
        reports.set(key, text);
        render();
      };
      choices.append(b);
    }
    render();
    return [node("h4", "Report crowd / line"), choices, status];
  }
  return { show };
}

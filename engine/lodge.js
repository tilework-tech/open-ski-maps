// The lodge panel shows only what the pack knows. Nothing is filled in, and
// nothing is guessed about how busy a lodge is.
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

export function lodgePanel({ panel, link, directions, onClose }) {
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
          : "No services are listed yet. You can keep what you know in a personal note.",
        "season",
      ),
    );
    if (f.url) {
      const official = link(f);
      official.textContent = "Open official page ↗";
      panel.append(official);
    }
    panel.append(directions(f));
    panel.scrollTop = 0;
  }
  return { show };
}

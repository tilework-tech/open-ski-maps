// The weather report, with what it suggests about the snow, and what the resort
// reports. Everything in it was measured or reported, and says by whom.
import { icon, skyIcon } from "./icons.js";

const CAVEAT =
  "A cue from the weather alone, not a look at the snow. It does not know about grooming, snowmaking or skier traffic.";

const node = (tag, className = "", text = "") => {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
};

export function weatherReport({
  ui,
  state,
  weather,
  pack,
  onInterest,
  link,
  notesFrom,
}) {
  const { $ } = ui,
    { ops, mountain } = pack,
    panel = $("#conditions"),
    fold = $("#fold"),
    lights = pack.trails.filter((t) => t.lit);

  // Folding. A phone has little room, so there the report is folded until the
  // visitor chooses.
  let chosen = false;
  function folded(shut) {
    fold.setAttribute("aria-expanded", String(!shut));
    panel.classList.toggle("folded", shut);
    explain(false);
  }
  const fit = () => {
    if (!chosen) folded(ui.width() <= 700 || ui.height() <= 610);
  };
  fold.onclick = () => {
    chosen = true;
    folded(!panel.classList.contains("folded"));
  };

  // The reason for the cue: a mouse shows it on the way past, and a click or
  // tap keeps it open.
  const why = $("#why"),
    reason = $("#reason");
  let kept = false;
  function explain(open, keep = false) {
    kept = open && keep;
    reason.hidden = !open;
    why.setAttribute("aria-expanded", String(open));
  }
  why.onclick = () => explain(!kept, true);
  why.onpointerenter = (e) => {
    if (e.pointerType === "mouse" && !kept) explain(true);
  };
  // The way from the question mark to its answer stays inside the cue.
  $("#cue").onpointerleave = (e) => {
    if (e.pointerType === "mouse" && !kept) explain(false);
  };
  why.onblur = () => explain(false);
  // Without this, a click on the text would take the focus and close it.
  reason.onmousedown = (e) => e.preventDefault();

  // Drawing something again takes the keyboard's place away, so do it only when
  // it changed.
  const drawn = new Map();
  function fill(el, content, build) {
    const key = JSON.stringify(content);
    if (drawn.get(el) === key) return;
    drawn.set(el, key);
    el.replaceChildren(...build());
  }
  fit();

  let requested = false,
    answer = null;
  /** Yesterday without hourly weather has only the range of the whole day. */
  const daily = (w) => state.previous && !w.hourly;
  const degrees = (w, { temp, low, high }) =>
    (daily(w) ? low + "–" + high : temp) + "°F";
  /** From the coldest to the warmest of the summit and the base. */
  function range(w) {
    const temps = [w.summit, w.base].flatMap((r) =>
        daily(w) ? [r.low, r.high] : [r.temp],
      ),
      [low, high] = [Math.min(...temps), Math.max(...temps)];
    if (low === high) return low + "°F";
    return low + (low < 0 ? " to " : "–") + high + "°F";
  }
  function readings(w) {
    const table = $("#readings table"),
      rows = w.summit ? [w.summit, w.base] : [];
    table.hidden = !rows.length;
    const gusts = rows.some((r) => r.gust !== undefined);
    const cells = [
      ["", "Temp", "Wind", ...(gusts ? ["Gusts"] : []), "24h snow"],
      ...rows.map((r, i) => [
        i ? "Base" : "Summit",
        degrees(w, r),
        r.wind + " mph",
        ...(gusts ? [r.gust === undefined ? "–" : r.gust + " mph"] : []),
        r.snow === null ? "–" : r.snow + "″",
      ]),
    ];
    table.replaceChildren(
      ...cells.map((row, i) => {
        const line = node("tr");
        line.append(
          ...row.map((text, j) => {
            const cell = node(i && j ? "td" : "th", "", text);
            if (text && !(i && j)) cell.scope = i ? "row" : "col";
            return cell;
          }),
        );
        return line;
      }),
    );
    $("#estimate").textContent = !rows.length
      ? ""
      : daily(w)
        ? "Range of the day · noon wind · daily snow"
        : "Estimated for each height";
  }
  function snowpack() {
    const snow = ops.snow(state.previous) ?? {},
      { base_in: least, baseMax_in: most, new24h_in: fresh } = snow;
    const facts = [
      least !== undefined && [
        "Snow base",
        Math.round(least) +
          (most > least + 0.5 ? "–" + Math.round(most) : "") +
          "″",
      ],
      fresh !== undefined && [
        "24h snow, by the resort",
        Math.round(10 * fresh) / 10 + "″",
      ],
    ].filter(Boolean);
    $("#snowpack").hidden = !facts.length;
    $("#snowpack").replaceChildren(
      ...facts.flatMap(([name, value]) => [
        node("dt", "", name),
        node("dd", "", value),
      ]),
    );
  }
  function cue(data) {
    const found = weather.cue(
      data,
      state.previous ? state.instant : Date.now(),
      { past: state.previous },
    );
    $("#cue").hidden = !found;
    if (!found) return explain(false);
    $("#cue strong").textContent = found.label;
    why.setAttribute("aria-label", "Why " + found.label.toLowerCase() + "?");
    const facts = node("ul");
    facts.append(...found.facts.map((fact) => node("li", "", fact)));
    reason.replaceChildren(facts, node("p", "", CAVEAT));
  }
  function nightSkiing() {
    if (state.style !== 3) return "";
    const open = lights.filter((t) => !ops.closed(t, state.previous)).length;
    if (lights.length && !lights.some((t) => ops.reported(t, state.previous)))
      return `Night skiing · ${lights.length} lit on the map, status not reported`;
    if (lights.length && !open) return "Night skiing · lit trails closed";
    if (open)
      return (
        "Night skiing: " + open + (open > 1 ? " lit trails" : " lit trail")
      );
    return mountain.nightSkiing.available
      ? "Night skiing · lit trails are not mapped"
      : "";
  }
  /** How many of the reported lifts and trails are open. */
  function counts() {
    return [
      ["Lifts", pack.lifts],
      ["Trails", pack.trails],
    ].flatMap(([name, features]) => {
      const reported = features.filter(
        (f) => !f.retired && ops.reported(f, state.previous),
      );
      if (!reported.length) return [];
      const open = reported.filter((f) => !ops.closed(f, state.previous));
      const line = node("div", "count");
      line.append(
        node("span", "", name),
        " ",
        node("b", "", `${open.length} of ${reported.length} open`),
      );
      return [line];
    });
  }
  /** Where the status comes from and when it was read, as text and a link. */
  function credit() {
    const line = node("div", "statusSource");
    if (!ops.live)
      return ops.source ? [node("div", "statusSource", ops.source)] : [];
    if (state.previous && !ops.known(true)) {
      line.textContent = "No lift or trail status for this day";
      return [line];
    }
    const name = node(ops.sourceUrl ? "a" : "span", "", ops.source);
    if (ops.sourceUrl) link(name, ops.sourceUrl);
    const day = new Date(ops.reportedOn + "T12:00:00Z");
    line.append(
      name,
      state.previous
        ? " · read at " + weather.clock(ops.snapshotAt)
        : (isNaN(day)
            ? " · undated report"
            : " · report of " +
              day.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              })) +
            " · checked " +
            weather.label(ops.fetchedAt),
    );
    return [line];
  }
  function notes() {
    const said = ops.notes(state.previous).map((text) => node("li", "", text));
    if (state.previous)
      for (const { title, body, show } of notesFrom(state.day)) {
        const item = node("li"),
          button = node(show ? "button" : "span", "", title);
        button.onclick = show;
        item.append(button, node("p", "", body));
        said.push(item);
      }
    $("#dayNotes").hidden = !said.length;
    fill(
      $("#dayNotes ul"),
      said.map((item) => item.outerHTML),
      () => said,
    );
  }
  function request() {
    const box = $("#ask");
    const kind = requested && answer === "none" ? "thanks" : answer;
    box.hidden =
      !answer ||
      ops.live ||
      ops.known(false) ||
      (kind === "none" && !onInterest);
    if (!box.hidden && kind !== "thanks") fill(box, kind, () => offer(kind));
  }
  function offer(kind) {
    if (kind === "old")
      return [node("p", "", "No lift or trail report for today yet.")];
    if (kind === "unreachable")
      return [node("p", "", "Lift and trail reports are out of reach.")];
    const button = node("button", "");
    button.append(
      "Want live trail updates for this mountain? ",
      node("b", "", "Request live data here."),
    );
    button.onclick = () => {
      requested = true;
      const thanks = node(
        "p",
        "",
        `Thanks — we noted your interest in live updates for ${mountain.name}.`,
      );
      thanks.role = "status";
      thanks.tabIndex = -1;
      $("#ask").replaceChildren(thanks);
      thanks.focus({ preventScroll: true });
      onInterest({ slug: mountain.slug, name: mountain.name });
    };
    return [button];
  }
  return {
    /** Shows the reading `w` out of the weather `data`. `live` says it is new. */
    render(w, data, live) {
      const hidden = !state.layers.weather;
      $("#conditions .stamp").textContent = !w.summit
        ? "No weather report"
        : (state.previous && w.hourly
            ? "Previous Day"
            : live && !state.previous
              ? "Live"
              : "Snapshot") +
          " · " +
          weather.label(w.time);
      const seen = hidden ? state.measured : state.sky.weather;
      const line = [
        // Previous Day shows its time beside the slider. Old weather must not
        // look like the weather of this minute.
        !state.previous &&
          (live || !w.summit ? weather.clock(new Date()) : "Snapshot"),
        w.summit ? range(w) : "No weather report",
        w.summit && seen,
      ]
        .filter(Boolean)
        .join(" · ");
      $("#chip").innerHTML = icon(skyIcon(seen, state.style));
      $("#chip").append(node("span", "", line));
      fold.setAttribute("aria-label", "Weather report: " + line);
      $("#conditions .skyname").innerHTML = icon(skyIcon(seen, state.style));
      $("#conditions .skyname").append(
        node("b", "", state.sky.time),
        node(
          "em",
          "",
          (w.summit ? seen : "") + (hidden ? " · Weather off" : ""),
        ),
      );
      $("#gist").textContent = w.summit
        ? `Summit ${degrees(w, w.summit)} · Base ${degrees(w, w.base)}`
        : "";
      readings(w);
      snowpack();
      cue(data);
      const night = nightSkiing();
      $("#conditions .availability").hidden = !night;
      $("#conditions .availability").textContent = night;
      const parts = [...counts(), ...credit()];
      $("#status").hidden = !parts.length;
      fill(
        $("#status"),
        parts.map((part) => part.outerHTML),
        () => parts,
      );
      notes();
      request();
    },
    /** What the host found: "none", or an "old" or "unreachable" report. */
    answered(found) {
      answer = found;
    },
    /** The map has another size. */
    fit,
    /** Closes the explanation. Returns whether it was open. */
    dismiss() {
      const open = !reason.hidden;
      explain(false);
      return open;
    },
  };
}

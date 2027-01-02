// The panel with the mountain at a glance: what is open, the weather, and what it
// suggests about the snow. Everything in it was measured or reported, and says by
// whom. The only estimate is that of the acres, and it is marked as one.
import { RUN_WIDTH, acreage, rough } from "./acreage.js";
import { feet } from "./geometry.js";
import { icon, skyIcon } from "./icons.js";

const ESTIMATE = `Estimate from the mapped runs, counted as ${RUN_WIDTH} m wide, without the bowls and woods between them. No acres are reported for this day.`;

const GROOMED = "Runs that the resort’s report lists as groomed.";

const TREELINE = {
  line: "Measured from elevation and canopy height. Above it, trees cover less than 10% of the ground that nobody cleared.",
  none: "Measured from elevation and canopy height. Trees grow up to the summit, or leave too little open ground below it to tell.",
};

/** What stands in for the count of open trails while no lift runs. */
const RESTING = {
  night: "Closed overnight",
  lifts: "No lifts open",
  typical: "Closed overnight",
};
const REASON = {
  night: " · No lift is open, so no trail counts as open.",
  lifts: " · So no trail counts as open.",
  typical: " by typical hours, not by a report.",
};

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
  let pinned = false;
  function explain(open, keep = false) {
    pinned = open && keep;
    reason.hidden = !open;
    why.setAttribute("aria-expanded", String(open));
  }
  why.onclick = () => explain(!pinned, true);
  why.onpointerenter = (e) => {
    if (e.pointerType === "mouse" && !pinned) explain(true);
  };
  // The way from the question mark to its answer stays inside the cue.
  $("#cue").onpointerleave = (e) => {
    if (e.pointerType === "mouse" && !pinned) explain(false);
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
    answer = null,
    /** Whether the host kept the status from an earlier request. */
    kept = false;
  /** The time on the same day, and else the date. */
  const brief = (time) =>
    weather.day(time) === weather.day(Date.now())
      ? weather.clock(time)
      : weather.date(time);
  /** How old something is that could not be read again. */
  const savedAt = (time) =>
    (navigator.onLine === false ? "Offline · Saved " : "Saved ") +
    weather.label(time);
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
    const told = lights.filter((t) => ops.reported(t, state.previous)),
      open = told.filter((t) => !ops.closed(t, state.previous)).length;
    if (lights.length && !told.length)
      return `Night skiing · ${lights.length} lit on the map, status not reported`;
    if (lights.length && !open)
      return told.length === lights.length &&
        !told.some((t) => ops.state(t, state.previous))
        ? "Night skiing · lit trails closed"
        : "Night skiing · no lit trail is reported open";
    if (open)
      return (
        "Night skiing: " + open + (open > 1 ? " lit trails" : " lit trail")
      );
    return mountain.nightSkiing.available
      ? "Night skiing · lit trails are not mapped"
      : "";
  }
  const ground = acreage(pack),
    number = (n) => n.toLocaleString("en-US"),
    estimate = (n) => number(rough(n)),
    mapped = [
      ["trails", pack.trails.filter((f) => !f.retired)],
      ["lifts", pack.lifts.filter((f) => !f.retired)],
    ];
  /** The trails and the lifts, with what somebody reported about them that day. */
  const counts = () =>
    mapped.map(([name, features]) => {
      const told = features.filter((f) => ops.reported(f, state.previous));
      return {
        name,
        all: features.length,
        told: told.length,
        // Out of service until further notice, which is an answer too.
        idle: features.filter((f) => f.outOfService && !told.includes(f))
          .length,
        open: told.filter((f) => !ops.closed(f, state.previous)).length,
      };
    });
  let area;
  /** Acres, as the resort reports them or else as an estimate. */
  function acres(trails) {
    const found = ops.acres(state.previous);
    if (found)
      return {
        open: number(found.open),
        of: found.total && number(found.total),
      };
    if (!ground.total) return null;
    if (!trails.told)
      return { of: "≈" + estimate(ground.total), title: ESTIMATE };
    // Counting takes a while on a large map, so do it once for each report.
    const key = ops.version + "/" + state.previous;
    if (area?.key !== key)
      area = {
        key,
        open: ground.of(
          (f) =>
            ops.reported(f, state.previous) && !ops.closed(f, state.previous),
        ),
      };
    return {
      open: "≈" + estimate(area.open),
      of: estimate(ground.total),
      title: ESTIMATE,
    };
  }
  /** One number with its name: "40 / 145 trails open", or "191 trails". */
  function tile(name, { open, of, title }) {
    const box = node("div"),
      value = node("b", open === undefined ? "" : "live", open ?? of);
    if (open !== undefined && of) value.append(node("span", "", " / " + of));
    box.append(
      value,
      " ",
      node("small", "", open === undefined ? name : name + " open"),
    );
    if (title) box.title = title;
    return box;
  }
  function stats() {
    const [trails, lifts] = counts(),
      ground = acres(trails),
      groomed = pack.trails.filter(
        (f) => ops.grooming(f, state.previous) === "reported",
      ).length;
    const tiles = [
      ...[trails, lifts]
        .filter(({ all }) => all)
        .map(({ name, all, told, open }) =>
          tile(
            name,
            told
              ? { open: number(open), of: number(told) }
              : { of: number(all) },
          ),
        ),
      ...(ground ? [tile("acres", ground)] : []),
      ...(groomed
        ? [tile("groomed", { of: number(groomed), title: GROOMED })]
        : []),
    ];
    fill(
      $("#stats"),
      tiles.map((el) => el.outerHTML),
      () => tiles,
    );
  }
  /** What the counts leave out, because nobody said whether it is open. */
  function silent() {
    if (!ops.known(state.previous)) return [];
    const missing = counts()
      .map(({ name, all, told, idle }) => ({ name, n: all - told - idle }))
      .filter(({ n }) => n)
      .map(({ name, n }) => {
        return n + " " + (n === 1 ? name.slice(0, -1) : name);
      });
    return missing.length
      ? [
          node(
            "div",
            "unreported",
            "Not reported, drawn as closed: " + missing.join(", "),
          ),
        ]
      : [];
  }
  /** Why nothing is open, or nothing when something may be. */
  function rest() {
    const why = ops.rest(state.previous);
    if (!why) return [];
    const line = node("div", "rest");
    line.append(node("b", "", RESTING[why]), REASON[why]);
    return [line];
  }
  /** The longest wait that the resort reports for a lift. Never a guess. */
  function longestWait() {
    const waits = pack.lifts
      .map((lift) => [ops.wait(lift, state.previous), lift.name])
      .filter(([minutes]) => minutes > 0)
      .sort((a, b) => b[0] - a[0]);
    if (!waits.length) return [];
    const [[minutes, name]] = waits,
      line = node("div", "wait", "Longest reported wait ");
    line.append(node("b", "", minutes + " min"), " · " + name);
    return [line];
  }
  /** Where the status comes from and when it was read, as text and a link. */
  function credit() {
    const line = node("div", "statusSource");
    if (!ops.live)
      return ops.source ? [node("div", "statusSource", ops.source)] : [];
    if (state.previous && !ops.known(true)) return [];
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
            (kept
              ? " · " + savedAt(ops.fetchedAt)
              : " · checked " + weather.label(ops.fetchedAt)),
    );
    return [line];
  }
  function notes() {
    const said = ops.notes(state.previous).map((text) => node("li", "", text));
    if (state.previous)
      for (const { title, body, scope, show } of notesFrom(state.day)) {
        const item = node("li"),
          button = node(show ? "button" : "span", "", title);
        button.onclick = show;
        item.append(button);
        if (scope) item.append(node("small", "private", scope));
        item.append(node("p", "", body));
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
    if (!box.hidden && kind !== "thanks")
      fill(box, [kind, kept], () => offer(kind));
  }
  function offer(kind) {
    if (kind === "old")
      return [
        node(
          "p",
          "",
          kept
            ? "The saved lift and trail report is too old to show."
            : "No lift or trail report for today yet.",
        ),
      ];
    if (kind === "unreachable")
      return [node("p", "", "Lift and trail reports are out of reach.")];
    const button = node("button", "");
    button.append(
      "Live lift & trail status isn’t available here yet. ",
      node("b", "", "Vote to prioritize it."),
    );
    button.onclick = () => {
      requested = true;
      const thanks = node(
        "p",
        "",
        `Vote recorded — we’ll use it to prioritize live status for ${mountain.name}.`,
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
    /** The altitude of the summit and what `treeline` found, which never change. */
    heights({ found, elevation_m }) {
      const { summit } = pack,
        fact = (name, value, title) => {
          const box = node("span", "", name);
          box.title = title;
          box.append(node("b", "", value));
          return box;
        },
        facts = [fact("Peak ", feet(summit.elevation_m), summit.name)];
      if (found === "line")
        facts.push(fact("Treeline ", "≈" + feet(elevation_m), TREELINE.line));
      else if (found === "none")
        facts.push(fact("", "Below treeline", TREELINE.none));
      $("#heights").replaceChildren(...facts);
      $("#heights").hidden = false;
    },
    /**
     * Shows the reading `w` out of the weather `data`. `live` says it is new, and
     * `readAt` when it was read, which nobody knows about the weather of a pack.
     */
    render(w, data, live, readAt) {
      const hidden = !state.layers.weather;
      $("#conditions .stamp").textContent = !w.summit
        ? "No weather report"
        : !live && readAt && !state.previous
          ? savedAt(readAt)
          : (state.previous && w.hourly
              ? "Previous Day"
              : live && !state.previous
                ? "Live"
                : "Snapshot") +
            " · " +
            weather.label(w.time);
      const seen = hidden ? state.measured : state.sky.weather;
      const [trails] = counts(),
        resting = RESTING[ops.rest(state.previous)],
        isOld = !live && w.summit;
      // Whatever is not from now says since when. Of two times, the older one.
      const times = [
        ops.live && kept && trails.told && Date.parse(ops.fetchedAt),
        isOld && readAt,
      ].filter(Boolean);
      const line = [
        resting ?? (trails.told && `${trails.open}/${trails.told} trails`),
        // Previous Day shows its time beside the slider. Old weather must not
        // look like the weather of this minute.
        !state.previous &&
          (times.length
            ? "Saved " + brief(Math.min(...times))
            : isOld
              ? "Snapshot"
              : !trails.told && weather.clock(new Date())),
        w.summit ? range(w) : "No weather report",
        w.summit && seen,
      ]
        .filter(Boolean)
        .join(" · ");
      $("#chip").innerHTML = icon(skyIcon(seen, state.style));
      $("#chip").append(node("span", "", line));
      fold.setAttribute(
        "aria-label",
        "Trails, lifts and weather report: " + line,
      );
      $("#conditions .skyname").innerHTML = icon(skyIcon(seen, state.style));
      $("#conditions .skyname").append(
        node("b", "", w.summit ? seen : ""),
        node("em", "", hidden ? "Weather off" : ""),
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
      stats();
      // Above the part that folds away, because the map cannot explain itself.
      $("#unrecorded").hidden = !state.previous || ops.known(true);
      const parts = [...rest(), ...longestWait(), ...silent(), ...credit()];
      $("#status").hidden = !parts.length;
      fill(
        $("#status"),
        parts.map((part) => part.outerHTML),
        () => parts,
      );
      notes();
      request();
    },
    /**
     * What the host found: "none", or an "old" or "unreachable" report. `saved`
     * says that it comes from an earlier request.
     */
    answered(found, saved = false) {
      answer = found;
      kept = saved;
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

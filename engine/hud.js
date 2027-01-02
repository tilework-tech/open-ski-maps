import { communityButton, communityMarkup } from "./community.js";
import { features } from "./notes.js";
import { groupButton, groupPanel } from "./people.js";

// The controls around the map. Text about one mountain comes from its pack.
import { RUN_WIDTH } from "./acreage.js";

const escape = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

export function placeName({ state, country }) {
  const name =
    country === "US"
      ? "USA"
      : new Intl.DisplayNames(["en"], { type: "region" }).of(country);
  return state + ", " + name;
}
function brand(mountain, { mountains, home }) {
  if (mountains?.length)
    return `<div class="switcher">
      ${home ? `<a id="back" href="${escape(home)}">←<span>&nbsp;All Mountains</span></a>` : ""}
      <select aria-label="Switch mountain">${mountains
        .map(
          (m) =>
            `<option value="${escape(m.slug)}"${m.slug === mountain.slug ? " selected" : ""}>${escape(m.name)} · ${escape(m.state)}</option>`,
        )
        .join("")}</select>
    </div>`;
  return `<div class="brand">
      <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path fill="#ffd68c" d="M6 40a26 26 0 1 1 52-1L43 21l-7 9-10-14z" />
        <path fill="currentColor" d="m1 49 25-28 13 18 5-5 17 18-18-11-6 5-11-15-6 11 7-4 6 10-12-2-11 6zM7 56l13-6 15 3 7-6 15 9z" />
      </svg>
      <div>
        <h1>${escape(mountain.name)}</h1>
        <small>${escape(placeName(mountain))}</small>
      </div>
    </div>`;
}
function about(mountain, exaggeration, { avalanche, community }) {
  const { terrain, attribution, generated } = mountain,
    { hazards, dem } = terrain;
  const date = new Date(generated.osm ?? generated.at).toLocaleDateString(
    "en-US",
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" },
  );
  const share = Number(hazards.lidarShare ?? 1);
  const partial =
    share < 0.98
      ? ` Fine lidar covers ${Math.round(share * 100)}% of this map, and
        cliffs elsewhere are not marked.`
      : "";
  return `
      <p>
        Slopes use a ${escape(dem.spacing_m)} m elevation grid. The 3D view exaggerates
        height ${exaggeration}× for clarity. An orange or red patch marks
        terrain over 32° or 38°. Yellow marks steep convex rolls where pitch
        changes by more than 12° across ${escape(4 * dem.spacing_m)} m.
      </p>
      <p>
        ${
          hazards.cliffs
            ? `Pink marks lidar cliff candidates measured at ${escape(hazards.resolution_m)} m
        and retained on the ${escape(dem.spacing_m)} m grid. Small drops can be missed.${partial}`
            : `Fine lidar coverage is limited or unavailable, so cliffs are not marked and
        steep ground can be missed.`
        }
        For visual review only. No route or avalanche guidance.
      </p>
      <p>
        Trail colors show difficulty. Twin dark lines mark expert terrain.
        Broken lines with small trees are glades. Ribs across a line mark a
        groomed run: from the resort's report when it lists any, and else from
        OpenStreetMap, which tells what is typical and not what was done today.
        Enable all trail lines to see
        closed runs, faded. Amber dashes show backcountry
        features, including restricted cuts. Check access and community notes.
        <span id="statusHelp"></span> Tree spacing illustrates mapped glades and
        does not indicate safe access. Lift speeds and model sizes are
        exaggerated. Trail metrics cover the selected continuous mapped run.
        Ride times marked ≈ are estimates, and so are acres. Those count mapped
        runs as ${escape(RUN_WIDTH)} m wide, without the bowls and woods between
        them. Acres without the mark come from the resort. So do lift waits, and
        the lines of people beside a lift show only a reported wait. My location
        stays on your device. Only a group that you start or join shares it.
      </p>
      <p>
        A peak shows the highest point of the elevation grid around it, which can
        miss the tip of a sharp summit by some feet. The treeline is measured from
        elevation and canopy height. Above it, trees over 4.5 m cover less than
        10% of the ground that nobody cleared, within 2 km of the runs. It is
        rounded to 100 ft. Wind, rock and old cuts can end the forest lower than
        the climate would.
      </p>
      ${
        terrain.navigation
          ? `<p>
        Hike zones, cut-back lines and ski lines in Backcountry are computed from
        elevation and tree cover seen from above. The model glides where the
        ground drops 4%, or 10% in dense woods, and carries a little speed across
        flats. Ways out end at a lift, a run, or a road within 1 km of a lift.
        Snow, brush, open water, closures, private land and avalanches are not in
        it, and nobody has checked it on the ground.
      </p>`
          : ""
      }
      ${
        avalanche &&
        mountain.country === "US" &&
        mountain.backcountry?.available
          ? `<p>
        Where an avalanche center covers this mountain, Backcountry shows its
        danger rating, read through <a href="https://avalanche.org/" target="_blank" rel="noopener noreferrer">Avalanche.org</a>.
        A rating covers a whole region, not one slope. Read the full forecast
        before you go.
      </p>`
          : ""
      }
      <p>OpenStreetMap supplies park and halfpipe locations. The resort reports status and any counts. At close zoom, open parks show illustrative obstacles. Community pins mark the positions people chose and can go out of date. Personal notes and pins stay on this device and are not published.${community ? " Shared notes are public. People wrote them, and nobody checked them." : ""}</p>
      <p id="weatherHelp">
        Weather is our estimate for the summit and base, from government
        forecasts and nearby stations adjusted for height. Valley cold, summit
        wind and new snow can differ. Previous Day shows the hour you choose, or
        the range of the whole day when no hourly reports are left. Snapshot
        dates stay fixed.
      </p>
      <p id="astro"></p>
      <p id="credits">${attribution
        .map(
          ({ text, url, license }) =>
            (url
              ? `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(text)}</a>`
              : escape(text)) + (license ? " · " + escape(license) : ""),
        )
        .join("<br />")}<br />Map data ${escape(date)}</p>`;
}

/** How many pixels a finger moves before it no longer taps. */
const SLOP = 15;
/**
 * A finger on a name over the map can tap it. Once that finger moves, or another
 * joins it, the map gets it as if it had landed on the `canvas`.
 */
export function shareTouches(main, canvas) {
  const waiting = new Map(),
    given = new Set();
  const pass = (e) => canvas.dispatchEvent(new PointerEvent(e.type, e));
  function give(id) {
    const start = waiting.get(id);
    waiting.delete(id);
    given.add(id);
    canvas.setPointerCapture(id);
    pass(start);
  }
  const listen = (type, act) =>
    main.addEventListener(
      type,
      // What `pass` sends comes by here too.
      (e) => e.isTrusted && act(e),
      true,
    );
  listen("pointerdown", (e) => {
    if (e.isPrimary) {
      waiting.clear();
      given.clear();
    }
    if (e.pointerType !== "touch") return;
    if (e.target !== canvas) waiting.set(e.pointerId, e);
    if (!e.isPrimary) for (const id of [...waiting.keys()]) give(id);
  });
  listen("pointermove", (e) => {
    const start = waiting.get(e.pointerId);
    if (
      start &&
      Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > SLOP
    )
      give(e.pointerId);
    else if (given.has(e.pointerId) && e.target !== canvas) pass(e);
  });
  for (const type of ["pointerup", "pointercancel"])
    listen(type, (e) => {
      waiting.delete(e.pointerId);
      // Safari can send one more event to the name after the map took over.
      if (given.has(e.pointerId) && e.target !== canvas) pass(e);
    });
  // The end of a gesture is no tap. Keys click with a `detail` of 0.
  listen("click", (e) => {
    if (!given.size || !e.detail || e.target === canvas) return;
    e.preventDefault();
    e.stopPropagation();
  });
}

export function hud(mountain, options, exaggeration) {
  const name = escape(mountain.name);
  return `
    <main>
      <canvas
        id="map"
        tabindex="0"
        role="application"
        aria-label="${name} terrain. Drag to orbit, scroll to zoom, tap for elevation and slope."
      ></canvas><canvas id="earlier" hidden></canvas><canvas id="trace"></canvas><canvas id="snow"></canvas>
      <div id="shade"></div>
      <svg id="me" hidden aria-hidden="true">
        <polygon class="reach" /><polygon class="sight" />
        <g class="me">
          <circle class="pulse" r="9" /><circle class="dot" r="8" />
        </g>
      </svg>
      <div id="labels"></div>
      <div id="markers"></div>
      <div id="friends"></div>
      <div id="cursor"></div>
    </main>
    <header>
      ${brand(mountain, options)}
      <div id="days"><button>Today</button><button>Previous Day</button></div>
      <nav>
        <button
          aria-label="Find"
          title="Find a lift, trail or place"
          id="find"
          data-icon="find"
        ></button>
        <button aria-label="Camera" data-icon="camera" id="camera">
          <span></span><i data-icon="down"></i>
        </button>
        <button id="backcountry" aria-pressed="false" data-icon="route">
          Backcountry<i data-icon="check"></i>
        </button>
        <button id="layers" aria-label="Layers" data-icon="layers">
          <span>Layers</span>
        </button>
      </nav>
    </header>
    <aside id="lodge" hidden role="dialog" aria-label="Lodge details"></aside>
    <aside id="conditions" aria-label="Open trails, lifts and weather">
      <button id="fold" aria-label="Trails, lifts and weather report" aria-controls="readings">
        <small>At a glance</small><span id="chip"></span
        ><i data-icon="down"></i>
      </button>
      <div id="stats"></div>
      <p id="heights" hidden></p>
      <div id="status" hidden></div>
      <div class="stamp"></div>
      <div class="skyname"></div>
      <div id="gist"></div>
      <div id="readings">
        <table></table>
        <p id="estimate"></p>
        <dl id="snowpack"></dl>
      </div>
      <div id="cue" hidden>
        <strong></strong
        ><button id="why" aria-expanded="false" aria-describedby="reason">
          ?
        </button>
        <div id="reason" role="tooltip" hidden></div>
      </div>
      <p id="unrecorded" role="status" hidden>
        No lift or trail status for this day
      </p>
      <div id="more">
      <div class="availability" hidden></div>
      <div id="dayNotes" hidden>
        <small>Notes of the day</small>
        <ul></ul>
      </div>
      <div id="ask" hidden></div>
      </div>
      <button class="veil"></button>
    </aside>
    <section id="search" hidden>
      <small>Explore ${name}</small
      ><input
        type="search"
        placeholder="Find a lift, trail or place"
        aria-label="Search map"
      />
      <div id="results"></div>
    </section>
    <section id="cameras" hidden></section>
    <section id="options" hidden></section>
    ${options.group ? groupPanel : ""}
    ${options.community ? communityMarkup : ""}
    <div id="dropHint" hidden>
      <span>Tap terrain to place a personal note</span><button>Cancel</button>
    </div>
    <div id="locating" role="status" hidden></div>
    <dialog
      id="editor"
      aria-labelledby="noteHeading"
      aria-describedby="storage"
    >
      <form>
        <small id="target"></small>
        <h2 id="noteHeading">Add personal note</h2>
        <p id="storage"></p>
        <label
          >Category<select name="category" aria-label="Category">
            <option value="tip">Tip</option>
            <option value="access">Access</option>
            <option value="hazard">Hazard</option>
            <option value="closure">Closure</option>
            <option value="backcountry">Backcountry</option>
            <option value="park">Terrain park feature</option>
          </select></label
        >
        <label hidden>Park feature<select name="feature" disabled>
          ${Object.entries(features)
            .map(([id, label]) => `<option value="${id}">${label}</option>`)
            .join("")}
        </select></label>
        <label hidden>Freshness<select name="freshness" disabled>
          <option value="present">Still here</option>
          <option value="reshaped">Reshaped</option>
        </select></label>
        <label
          >Title<span hidden> (optional)</span><input
            required
            maxlength="90"
            name="title"
            placeholder="A short headline"
        /></label>
        <label
          >Note<span hidden> (optional)</span><textarea
            required
            maxlength="900"
            name="body"
            placeholder="What is worth remembering?"
          ></textarea>
        </label>
        <label
          >Author<input maxlength="50" name="author" placeholder="Anonymous"
        /></label>
        <p id="refused" role="alert"></p>
        <div>
          <button type="button">Cancel</button
          ><button type="submit">Save note</button>
        </div>
      </form>
    </dialog>
    <div id="tools">
      ${options.group ? groupButton : ""}
      ${options.community ? communityButton : ""}
      <button
        id="drop"${
          // The panel of the notes has this button too.
          options.community ? " hidden" : ""
        }
        data-icon="drop"
        aria-label="Drop personal note"
        title="Drop personal note"
      ></button>
      <button
        id="locate"
        data-icon="locate"
        aria-label="My location"
        title="My location"
        aria-pressed="false"
      ></button>
      <button aria-label="Face north" title="Face north" id="north">
        <b>N</b
        ><svg viewBox="0 0 24 24">
          <path fill="#ff9954" d="M12 0 6 13l6-3 6 3z" />
          <path fill="#fff" d="m12 24-6-11 6-3 6 3z" />
        </svg>
      </button>
      <div>
        <button
          data-icon="plus"
          aria-label="Zoom in"
          title="Zoom in"
          id="zin"
        ></button
        ><button
          data-icon="minus"
          aria-label="Zoom out"
          title="Zoom out"
          id="zout"
        ></button>
      </div>
      <button
        id="home"
        data-icon="home"
        aria-label="Reset view"
        title="Reset view"
      ></button>
    </div>
    <div id="warnings" hidden>
      <div>
        <b></b> &gt;32° <b></b> &gt;38° <b></b> Rollover${mountain.terrain.hazards.cliffs ? " <b></b> Cliff" : ""}
      </div>
      Terrain estimate only · No route guidance
    </div>
    <footer>
      <output></output>
      <div id="areas" role="group" aria-label="Jump to area">
        <div class="chips"></div>
      </div>
      <div
        id="terrain"
        role="group"
        aria-label="Backcountry layers"
        hidden
      ></div>
      <div id="climate">
        <div id="when">
          <span id="clock"></span><span id="date"></span>
          <button id="veil" class="veil"></button>
        </div>
        <div id="timeline" hidden>
          <input
            id="scrub"
            type="range"
            min="0"
            aria-label="Time on the previous day"
          />
          <div id="marks" role="group" aria-label="Times of the day"></div>
        </div>
      </div>
      <div class="about">
        <div id="hint">Drag to orbit &nbsp; · &nbsp; Scroll to zoom</div>
        <button
          id="info"
          aria-label="Map information"
          data-icon="info"
        ></button>
      </div>
    </footer>
    <section id="notes" hidden>
      <small>Open Ski Maps</small>
      <h2>${name}, ${escape(mountain.state)}</h2>
      <p id="instructions">
        Drag to orbit, pinch or scroll to zoom. Pan with right-drag, two
        fingers, WASD or arrows. Double-tap terrain to recenter. Select a route
        and use T, B or F for top, bottom or full view. Esc clears selection.
        Tap or hover over the terrain to inspect it.
      </p>
      ${about(mountain, exaggeration, options)}
      <button class="close">Close</button>
    </section>
    <div id="load" role="status">Drawing ${name}…</div>`;
}

import { showLodge as basicLodge } from "./basic-lodge";
import { scene, mountain } from "./data";
export const isLodge = (f) =>
  !!f?.lodge || (!!f?.url && Object.hasOwn(scene.guide ?? {}, f.name));
const reports = new Map();
export function showLodge(panel, f, state, feet, official, clear) {
  if (f.lodge) return basicLodge(panel, f, state, feet, official, clear);
  const [name, food, bar, services, popularity] = scene.guide[f.name];
  const weekend = /Sat|Sun/.test(
    new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      timeZone: "America/New_York",
    }).format(new Date(state.weather.time)),
  );
  const shelter =
    state.weather.wet ||
    state.weather.fog ||
    state.weather.snowing ||
    state.weather.base.temp < 18;
  const key =
    mountain.id +
    f.name +
    new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(
      new Date(state.weather.time),
    );
  panel.hidden = false;
  panel.innerHTML =
    '<button class="dismiss" aria-label="Close lodge">×</button><small>' +
    feet +
    " · " +
    (state.previous ? "Previous day" : "Today") +
    "</small><h2></h2><h4>Dining</h4><p></p><h4>Drinks</h4><p></p><h4>Services</h4><p>" +
    '</p><div class="season">Seasonal offerings · Check hours before visiting</div>' +
    '<div class="activity"><h4>Lodge activity</h4><div>Typical / estimated · ' +
    (weekend ? "Weekend" : "Weekday") +
    '</div><div class="bars"></div><div class="times"><span>8am</span><span>10</span><span>Noon</span><span>2</span><span>4pm</span></div><p>Lunch rush 11:30 am – 1:30 pm ET</p></div>' +
    '<h4>Report crowd / line</h4><div class="choices"></div><div role="status"></div>';
  const q = (s) => panel.querySelector(s);
  q("h2").textContent = name;
  if (scene.lodgeFields)
    scene.lodgeFields.forEach((name, i) => {
      panel.querySelectorAll(":scope > h4")[i].textContent = name;
    });
  const paragraphs = panel.querySelectorAll(":scope > p");
  [food, bar, services].forEach(
    (text, i) => (paragraphs[i].textContent = text),
  );
  q(".dismiss").onclick = clear;
  const levels = [0.27, 0.36, 0.32, 0.56, 0.88, 0.82, 0.5, 0.39, 0.26];
  levels.forEach((value, i) => {
    const bar = document.createElement("i");
    const score = Math.min(
      0.99,
      value * popularity * (weekend ? 1.12 : 0.84) * (shelter ? 1.16 : 1),
    );
    bar.style.height = score * 100 + "%";
    bar.title =
      8 +
      i +
      ":00 ET · " +
      (score > 0.68 ? "Busy" : score > 0.35 ? "Moderate" : "Quiet");
    q(".bars").append(bar);
  });
  function render() {
    const choice = reports.get(key);
    for (const b of q(".choices").children)
      b.setAttribute("aria-pressed", String(b.textContent === choice));
    q("[role=status]").textContent = choice
      ? "Prototype · Saved here · " + choice + " · Undo"
      : "Prototype · Only in this preview until reload";
    q("[role=status]").onclick = choice
      ? () => {
          reports.delete(key);
          render();
        }
      : null;
  }
  for (const text of ["Quiet", "Moderate", "Busy"]) {
    const b = document.createElement("button");
    b.textContent = text;
    b.onclick = () => {
      reports.set(key, text);
      render();
    };
    q(".choices").append(b);
  }
  render();
  official.textContent = "Open official page ↗";
  panel.append(official);
  panel.scrollTop = 0;
}

// The day before, from midnight to midnight, on a slider with four marks.
import { timeColors } from "./sky.js";

export const MARKS = [
  { name: "Opening", minutes: 510 },
  { name: "Midday", minutes: 750 },
  { name: "End of Day", minutes: 930 },
  { name: "Night", minutes: 1170 },
];
const STEP = 5,
  LAST = 24 * 60 - STEP;
/** A drag that comes this close to a mark, in minutes, stops on it. */
const REACH = 12;
/** How far one press of an arrow key goes, in minutes. */
const STRIDE = 15;

/**
 * `moved(minutes)` follows every change, at most once per frame. The returned
 * `show(minutes, label)` sets the slider without calling it.
 */
export function timeline({ $, signal }, moved) {
  const slider = $("#scrub"),
    marks = MARKS.map(({ name, minutes }) => {
      const button = document.createElement("button"),
        time = document.createElement("span");
      button.append(name, time);
      button.style.setProperty("--at", minutes / LAST);
      button.onclick = () => go(minutes);
      $("#marks").append(button);
      return { button, time, minutes, name };
    });
  slider.max = LAST;
  slider.step = STEP;
  let frame, dragging, clock;
  signal.addEventListener("abort", () => cancelAnimationFrame(frame));
  function describe() {
    const at = +slider.value,
      mark = marks.find((m) => m.minutes === at);
    const text = clock?.(at) ?? "";
    slider.setAttribute(
      "aria-valuetext",
      text + (mark ? ", " + mark.name : ""),
    );
    slider.style.setProperty("--at", at / LAST);
    $("#clock").textContent = text;
    for (const m of marks)
      m.button.setAttribute("aria-pressed", String(m === mark));
  }
  function go(minutes) {
    slider.value = Math.max(0, Math.min(LAST, minutes));
    describe();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => moved(+slider.value));
  }
  slider.addEventListener("pointerdown", () => (dragging = true));
  for (const end of ["pointerup", "pointercancel", "blur"])
    slider.addEventListener(end, () => (dragging = false));
  slider.oninput = () => {
    const at = +slider.value,
      near = MARKS.find((m) => Math.abs(m.minutes - at) <= REACH);
    // Only a drag snaps. Assistive tools move in steps, and would get stuck.
    go(dragging && near ? near.minutes : at);
  };
  slider.onkeydown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const at = +slider.value;
    const to = {
      ArrowRight: at + STRIDE,
      ArrowUp: at + STRIDE,
      ArrowLeft: at - STRIDE,
      ArrowDown: at - STRIDE,
      PageUp: MARKS.find((m) => m.minutes > at)?.minutes ?? LAST,
      PageDown: MARKS.findLast((m) => m.minutes < at)?.minutes ?? 0,
      Home: 0,
      End: LAST,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(to);
  };
  return {
    /**
     * Prepare for one day. `label(minutes)` names a time, and `light(minutes)`
     * is the atmosphere of a clear sky then, for the colors of the track.
     */
    day(label, light) {
      clock = label;
      for (const m of marks) m.time.textContent = label(m.minutes);
      const colors = Array.from({ length: 49 }, (_, i) =>
        timeColors(light(Math.min(LAST, i * 30))),
      );
      slider.style.setProperty(
        "--sky",
        `linear-gradient(90deg, ${colors.join()})`,
      );
      describe();
    },
    show(minutes) {
      slider.value = minutes;
      describe();
    },
  };
}

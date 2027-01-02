/**
 * The map's own document: a shadow root inside the container. Pointer and box
 * helpers return positions relative to the map, wherever the page puts it.
 */
export function createUi(container, css, signal) {
  const host = document.createElement("div");
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  const frame = document.createElement("div");
  frame.className = "ski-frame";
  const root = document.createElement("div");
  root.className = "ski-root";
  frame.append(root);
  shadow.append(style, frame);
  container.append(host);
  let hovered = false;
  host.addEventListener("pointerenter", () => (hovered = true));
  host.addEventListener("pointerleave", () => (hovered = false));
  const fillsWindow = () =>
    frame.clientWidth >= innerWidth * 0.95 &&
    frame.clientHeight >= innerHeight * 0.95;
  const origin = () => frame.getBoundingClientRect();
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  return {
    host,
    root,
    frame,
    signal,
    $: (selector) => root.querySelector(selector),
    $$: (selector) => [...root.querySelectorAll(selector)],
    width: () => frame.clientWidth,
    height: () => frame.clientHeight,
    /** Whether the map has the layout of an upright phone, as in style.css. */
    phone: () =>
      frame.clientWidth <= 700 && frame.clientHeight >= frame.clientWidth,
    /**
     * Device pixels per CSS pixel for the 2D canvases, up to `most`. Few eyes
     * see more than three, and memory grows with its square.
     */
    ratio: (most = 3) => Math.min(most, Math.max(1, devicePixelRatio || 1)),
    local({ clientX, clientY }) {
      const { left, top } = origin();
      return [clientX - left, clientY - top];
    },
    box(element) {
      const { left, top } = origin(),
        box = element.getBoundingClientRect();
      return {
        left: box.left - left,
        top: box.top - top,
        right: box.right - left,
        bottom: box.bottom - top,
      };
    },
    /** Fades a row of buttons at the edges beyond which it can scroll. */
    fadeEdges(row) {
      const mark = () => {
        const rest = row.scrollWidth - row.clientWidth - row.scrollLeft;
        row.classList.toggle("before", row.scrollLeft > 3);
        row.classList.toggle("after", rest > 3);
      };
      const resized = new ResizeObserver(mark);
      for (const el of [row, ...row.children]) resized.observe(el);
      row.addEventListener("scroll", mark, { passive: true });
      signal.addEventListener("abort", () => resized.disconnect());
    },
    /** Whether a page key press is meant for this map and not the page. */
    listening() {
      const active = document.activeElement;
      if (active === host) return true;
      return (
        (!active || active === document.body) && (hovered || fillsWindow())
      );
    },
    /** Whether the control that had the keyboard is gone. */
    adrift: () =>
      !shadow.activeElement &&
      [null, document.body, host].includes(document.activeElement),
    still: () => motion.matches,
    // Events from inside a shadow root report the host as their target.
    typing: (event) =>
      !!event
        .composedPath()[0]
        ?.matches?.("input,textarea,select,[contenteditable]"),
  };
}

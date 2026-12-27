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
    /** Whether a page key press is meant for this map and not the page. */
    listening() {
      const active = document.activeElement;
      if (active === host) return true;
      return (
        (!active || active === document.body) && (hovered || fillsWindow())
      );
    },
    still: () => motion.matches,
    // Events from inside a shadow root report the host as their target.
    typing: (event) =>
      !!event
        .composedPath()[0]
        ?.matches?.("input,textarea,select,[contenteditable]"),
  };
}

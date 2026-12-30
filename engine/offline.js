// The controls that keep a map on the visitor's device. The host stores the
// files. Here is only what it says about them.

const MB = 1e6;
/** Bytes in words, such as "2.3 MB". */
export const megabytes = (bytes) =>
  (bytes < 9.95 * MB ? (bytes / MB).toFixed(1) : Math.round(bytes / MB)) +
  " MB";

const markup =
  '<div id="keep" role="group" aria-label="Offline copy">' +
  '<button type="button" id="keepMap" data-icon="download"><span></span><em></em></button>' +
  '<strong data-icon="check">Saved offline</strong>' +
  '<progress max="1" aria-label="Download"></progress>' +
  '<p role="status"></p>' +
  '<button type="button" id="dropMap">Remove offline copy</button></div>';

/** `copy` is an OfflineCopy from index.d.ts, and `label` puts a time in words. */
export function offlineControl(copy, { $, signal }, label) {
  const save = $("#keepMap"),
    [title, note] = save.children,
    badge = $("#keep strong"),
    bar = $("#keep progress"),
    words = $("#keep p"),
    drop = $("#dropMap");
  // Where the keyboard goes when there is nothing left to press.
  $("#keep").tabIndex = -1;
  function update() {
    const { phase, progress, bytes, savedAt, online, message } = copy.state(),
      had = drop.getRootNode().activeElement;
    const saving = phase === "saving",
      saved = phase === "saved";
    save.hidden = saved;
    badge.hidden = !saved;
    save.disabled = !saving && !online;
    // A disabled button would lose the keyboard. A second save does nothing.
    save.setAttribute("aria-disabled", String(saving || !online));
    title.textContent = saving ? "Saving…" : "Save offline";
    note.textContent = saving
      ? Math.round(progress * 100) + "%"
      : megabytes(bytes);
    bar.hidden = !saving;
    bar.value = progress;
    drop.hidden = !saved;
    const text = message
      ? message
      : saving
        ? "Keep this page open."
        : saved
          ? `${label(savedAt)} · ${megabytes(bytes)}. Opens without a signal, with your location.`
          : online
            ? "For the chairlift: the 3D map and your location, without a signal."
            : "Connect to the internet to save this map.";
    // Screen readers say every change, so leave the text alone without one.
    if (words.textContent !== text) words.textContent = text;
    // The button that was used is gone, so the keyboard goes on from the other.
    if (had === save && saved) drop.focus();
    if (had === drop && !saved) (save.disabled ? $("#keep") : save).focus();
  }
  save.onclick = () => copy.save();
  drop.onclick = () => copy.remove();
  signal.addEventListener("abort", copy.subscribe(update), { once: true });
  update();
}
offlineControl.markup = markup;

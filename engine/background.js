import { bake } from "./grain.js";
import { join, prepare, prepareLines, MASK_GRIDS } from "./prepare.js";
import { shapeTile } from "./survey-tile.js";
import Preparer from "./worker.js?worker&inline";

/**
 * Start two workers for one map while its files load. The returned function
 * takes a pack with compressed grids and resolves to what `prepare` makes. The
 * page does the work itself if it may not have workers. `land.lines` can be a
 * promise, because the lines follow a little later. `early` gets the grids and the
 * water of the terrain as soon as they are there, which is long before the rest. They are not in
 * the result then.
 */
export function preparer(signal) {
  const workers = [];
  let failed = false;
  const stop = () => {
    for (const worker of workers.splice(0)) worker.terminate();
  };
  const fail = () => {
    failed = true;
    stop();
  };
  signal.addEventListener("abort", stop, { once: true });
  // Some browsers throw when the page's policy blocks a worker, and others say
  // so in an event.
  try {
    for (let i = 0; i < 2; i++) {
      const worker = new Preparer();
      workers.push(worker);
      worker.onerror = (e) => {
        e.preventDefault();
        fail();
      };
    }
  } catch {
    fail();
  }
  /** What the workers made, or null when they could not. */
  async function away(raw, want, early) {
    let leave, later, drop;
    const shared = {};
    const ask = (worker, message, moved) =>
      new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => {
          if ("lines" in data) later(data.lines);
          else if (data.early)
            early?.(Object.assign(shared, data.early), data.water);
          else resolve(data);
        };
        // A damaged pack ends up here too. The page then finds the same fault
        // and reports it.
        worker.onerror = (e) => {
          e.preventDefault();
          reject(e);
          later(null);
        };
        worker.onmessageerror = (e) => {
          reject(e);
          later(null);
        };
        // This copies the compressed grids. The host may still need its own. It
        // throws when the host's object holds something that cannot be copied.
        worker.postMessage({ raw, want, ...message }, moved);
      });
    const work = async () => {
      if (!want) return ask(workers[0], { part: "grids" });
      // Keep the originals for fallback, and copy each grid to just its consumer.
      const mask = {},
        terrain = {};
      for (const [name, bytes] of Object.entries(raw.grids))
        (MASK_GRIDS.includes(name) ? mask : terrain)[name] = bytes;
      const { port1, port2 } = new MessageChannel();
      return join(
        ...(await Promise.all([
          ask(
            workers[0],
            { part: "mask", raw: { ...raw, grids: mask }, link: port1 },
            [port1],
          ),
          ask(
            workers[1],
            { part: "terrain", raw: { ...raw, grids: terrain }, link: port2 },
            [port2],
          ),
        ])),
      );
    };
    const lines = new Promise((resolve, reject) => {
      later = resolve;
      drop = () => reject(signal.reason);
      signal.addEventListener("abort", drop);
    });
    // Nobody may be waiting when the map goes.
    lines.catch(() => {});
    const leaveOff = () => {
      stop();
      // A listener that stays would keep the files of the pack in memory.
      signal.removeEventListener("abort", drop);
    };
    try {
      const made = await Promise.race([
        work().catch(() => null),
        new Promise((_, reject) => {
          leave = () => reject(signal.reason);
          signal.addEventListener("abort", leave);
        }),
      ]);
      if (made?.land) {
        made.land.lines = lines.then((laid) => {
          leaveOff();
          return laid ?? prepareLines(raw, shared);
        });
        made.land.lines.catch(() => {});
      } else leaveOff();
      return made;
    } finally {
      // This one would even keep the whole result.
      signal.removeEventListener("abort", leave);
    }
  }
  return async (raw, want, early) => {
    signal.throwIfAborted();
    const made = failed ? null : await away(raw, want, early);
    return made ?? prepare(raw, want, () => document.createElement("canvas"));
  };
}

/**
 * A worker that shapes tiles of streamed ground, from the first one until the
 * signal aborts. The page does it itself if it may not have workers.
 */
export function helper(signal) {
  const waiting = new Map();
  let broken = false,
    worker,
    last = 0;
  signal.addEventListener(
    "abort",
    () => {
      worker?.terminate();
      waiting.clear();
    },
    { once: true },
  );
  function fail() {
    broken = true;
    worker?.terminate();
    for (const { job, bytes, resolve } of waiting.values())
      // Inside a promise, so that a damaged tile fails alone.
      resolve(Promise.resolve().then(() => shapeTile(job, bytes)));
    waiting.clear();
  }
  function start() {
    try {
      worker = new Preparer();
    } catch {
      return fail();
    }
    worker.onerror = (e) => {
      e.preventDefault();
      fail();
    };
    worker.onmessageerror = fail;
    worker.onmessage = ({ data: { id, made, error } }) => {
      const asked = waiting.get(id);
      waiting.delete(id);
      if (error) asked.reject(new Error(error));
      else asked.resolve(made);
    };
  }
  return (job, bytes) =>
    new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const id = ++last;
      waiting.set(id, { job, bytes, resolve, reject });
      if (!worker && !broken) start();
      if (broken) fail();
      else worker.postMessage({ part: "survey", id, job, bytes });
    });
}

/**
 * The texture of small shapes, from a worker that stops right after. A page that
 * may not have workers makes it bit by bit while it has nothing else to do.
 */
export function maker(signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const later = window.requestIdleCallback ?? ((f) => setTimeout(f, 30));
    let worker;
    signal.addEventListener(
      "abort",
      () => {
        worker?.terminate();
        reject(signal.reason);
      },
      { once: true },
    );
    function alone() {
      const baking = bake();
      later(function go(rest) {
        if (signal.aborted) return;
        do {
          const { done, value } = baking.next();
          if (done) return resolve(value);
        } while (rest?.timeRemaining() > 8);
        later(go);
      });
    }
    try {
      worker = new Preparer();
      worker.onmessage = ({ data }) => {
        worker.terminate();
        resolve(data);
      };
      worker.onerror = (e) => {
        e.preventDefault();
        alone();
      };
      worker.postMessage({ part: "grain" });
    } catch {
      alone();
    }
  });
}

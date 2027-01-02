type Layers = Record<string, boolean>

const STORED = 'openskimaps.layers'
/** Choices that the browser would not keep. They last until the page closes. */
let unkept: Layers = {}

/** The layers that the visitor switched, on any mountain. */
export function savedLayers(): Layers {
  let kept: [string, unknown][] = []
  try {
    kept = Object.entries(JSON.parse(localStorage.getItem(STORED) ?? '{}'))
  } catch {
    // Storage is blocked or damaged.
  }
  const layers = kept.filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean')
  return { ...Object.fromEntries(layers), ...unkept }
}
/** Adds to what is kept, which another tab can have changed since. */
export function keepLayers(change: Layers) {
  Object.assign(unkept, change)
  try {
    localStorage.setItem(STORED, JSON.stringify(savedLayers()))
    unkept = {}
  } catch {
    // Storage is blocked or full.
  }
}

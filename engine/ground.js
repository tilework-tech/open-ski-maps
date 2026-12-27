import * as T from "three";

/** Meshes for the tiles of `tileData`. Tiles that share an index share it here. */
export function groundTiles(tiles) {
  const shared = new Map();
  return tiles.map(({ position, normal, index }) => {
    if (!shared.has(index)) shared.set(index, new T.BufferAttribute(index, 1));
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(position, 3));
    g.setAttribute("normal", new T.BufferAttribute(normal, 3));
    g.setIndex(shared.get(index));
    return g;
  });
}

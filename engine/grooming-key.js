// Match a legacy line only while its projected vertices stay unchanged.
export function pathKey(path) {
  let key = 2166136261;
  for (const [x, z] of path) {
    key = Math.imul(key ^ x, 16777619);
    key = Math.imul(key ^ z, 16777619);
  }
  return (key >>> 0).toString(36);
}

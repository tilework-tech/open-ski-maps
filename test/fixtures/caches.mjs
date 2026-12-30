// The browser's Cache Storage in memory, for tests that run without a browser.
const ORIGIN = "https://openskimaps.com";
const address = (request) => new URL(request.url ?? request, ORIGIN).href;

/** `room` is how many bytes fit before a write fails, as on a full device. */
export function memoryCaches({ room = Infinity } = {}) {
  const all = new Map();
  let left = room;
  function cache(entries) {
    return {
      async put(request, response) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length > left)
          throw new DOMException("Full", "QuotaExceededError");
        left -= bytes.length;
        entries.set(address(request), {
          bytes,
          status: response.status,
          headers: [...response.headers],
        });
      },
      async match(request) {
        const found = entries.get(address(request));
        return (
          found &&
          new Response(found.bytes, {
            status: found.status,
            headers: found.headers,
          })
        );
      },
      async delete(request) {
        left += entries.get(address(request))?.bytes.length ?? 0;
        return entries.delete(address(request));
      },
      keys: async () => [...entries.keys()].map((url) => ({ url })),
    };
  }
  return {
    async open(name) {
      if (!all.has(name)) all.set(name, new Map());
      return cache(all.get(name));
    },
    keys: async () => [...all.keys()],
    has: async (name) => all.has(name),
    async delete(name) {
      for (const { bytes } of all.get(name)?.values() ?? [])
        left += bytes.length;
      return all.delete(name);
    },
    async match(request, { cacheName } = {}) {
      for (const [name, entries] of all)
        if (!cacheName || name === cacheName) {
          const found = await cache(entries).match(request);
          if (found) return found;
        }
      return undefined;
    },
  };
}

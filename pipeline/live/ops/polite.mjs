import { robots } from "./robots.mjs";

const NAME = "OpenSkiMapsBot";
export const AGENT =
  NAME + "/1.0 (+https://github.com/tilework-tech/open-ski-maps)";

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/** One website, with or without "www". */
const siteOf = (url) => url.host.replace(/^www\./, "");
function follow(location, from) {
  const next = new URL(location, from);
  // Approval covers one website. Another one has its own owner and terms.
  if (siteOf(next) !== siteOf(from))
    throw new Error(`${from.host} redirects to another site: ${next.host}`);
  return next;
}

/**
 * A fetch that behaves as a guest. It names itself, obeys robots.txt on every
 * hop, never leaves the website that it was sent to, sends one request at a time to a host with a pause between them, and
 * takes a refusal as an answer. Resolves to the text of the page.
 */
export function politeFetcher({ gap = 3000, timeout = 30000 } = {}) {
  const sites = new Map();

  const ask = (url) =>
    fetch(url, {
      headers: { "User-Agent": AGENT },
      redirect: "manual",
      signal: AbortSignal.timeout(timeout),
    });

  async function rulesFor(origin) {
    let url = new URL("/robots.txt", origin);
    for (let hop = 0; hop < 5; hop++) {
      const response = await ask(url);
      const next = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && next) {
        await response.body?.cancel();
        url = follow(next, url);
        continue;
      }
      const text = await response.text();
      // Only a missing file means "no rules". A refusal covers the whole site.
      if ([404, 410].includes(response.status)) return robots("", NAME);
      if (!response.ok)
        throw new Error(`robots.txt answered ${response.status} at ${origin}`);
      // Often the page of a firewall, or of a site that never answers 404.
      if (/^\s*</.test(text))
        throw new Error("robots.txt is a web page at " + origin);
      return robots(text, NAME);
    }
    throw new Error("robots.txt redirects too often at " + origin);
  }

  /** Runs `work` alone on its host. The first visit reads the rules. */
  function visit(url, work) {
    const site = sites.get(url.origin) ?? {
      queue: Promise.resolve(),
      rules: rulesFor(url.origin),
    };
    sites.set(url.origin, site);
    const turn = site.queue.then(async () => {
      const rules = await site.rules;
      if (!rules.allows(url.pathname + url.search))
        throw new Error("robots.txt disallows " + url);
      const wait = Math.max(gap, rules.delay * 1000);
      if (site.last) await pause(site.last + wait - Date.now());
      try {
        return await work();
      } finally {
        site.last = Date.now();
      }
    });
    site.queue = turn.catch(() => {});
    return turn;
  }

  return async function get(address) {
    let url = new URL(address);
    for (let hop = 0; hop < 5; hop++) {
      const page = url;
      const { status, next, text } = await visit(page, async () => {
        const response = await ask(page);
        const next = response.headers.get("location");
        return { status: response.status, next, text: await response.text() };
      });
      if (status >= 200 && status < 300) return text;
      if (status < 300 || status >= 400 || !next)
        throw new Error(status + " from " + page);
      url = follow(next, page);
    }
    throw new Error("Too many redirects from " + address);
  };
}

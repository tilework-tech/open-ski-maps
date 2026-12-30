// Which mountains have a live report that a program may read.
import registry from "./providers.json" with { type: "json" };
import { OPTED_OUT } from "./opt-out.mjs";

const wired = new Set(
  Object.values(registry.providers).flatMap((p) =>
    p.status === "wired" ? p.mountains : [],
  ),
);
export const hasReport = (slug) => wired.has(slug) && !OPTED_OUT.has(slug);

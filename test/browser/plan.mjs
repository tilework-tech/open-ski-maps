/**
 * Splits the tests of each file over some shards: the longest first, each onto
 * the shard with the least work. The last shard also has the site tests of
 * e2e/ to run, so it starts with their time.
 *
 * `timings.json` only balances the shards. The first shard runs whatever the
 * others do not name, so a test that has no recorded time still runs once.
 * Each run lists the tests of one file by `only`, or by what it should `skip`.
 */
export function plan({ e2e, browser }, files, total) {
  const load = Array(total).fill(0),
    shards = load.map(() => new Map(files.map((file) => [file, []])));
  load[total - 1] = e2e;
  const tests = files
    .flatMap((file) =>
      Object.entries(browser[file] ?? {}).map(([name, seconds]) => ({
        file,
        name,
        seconds,
      })),
    )
    .sort((a, b) => b.seconds - a.seconds);
  for (const { file, name, seconds } of tests) {
    const shard = load.indexOf(Math.min(...load));
    load[shard] += seconds;
    shards[shard].get(file).push(name);
  }
  return shards.map((shard, i) =>
    [...shard]
      .map(([file, only]) => ({
        file,
        only,
        ...(i === 0 && { skip: shards.slice(1).flatMap((s) => s.get(file)) }),
      }))
      .filter(({ only, skip }) => skip || only.length),
  );
}

/** What a change to maps or reports can still break: the build and the catalog. */
export const smoke = [
  { file: "engine.test.mjs", only: ["saskadena-six works on phone"] },
  {
    file: "offline.test.mjs",
    only: [
      "the explorer finds what is saved, and says what is not",
      "who only looks at the explorer downloads no engine",
    ],
  },
];

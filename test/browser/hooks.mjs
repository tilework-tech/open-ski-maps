import * as node from "node:test";

let ready;

/** Like `before` of node:test, for the setup of a whole file. */
export const before = (setUp, options) =>
  node.before(() => (ready = (async () => setUp())()), options);

/**
 * Like `after` of node:test, but it waits for the setup. When a shard runs none of
 * a file's tests, Node cleans up while the setup is still opening its server and
 * browser, and those would keep the file from ending.
 */
export const after = (cleanUp) =>
  node.after(async () => {
    await ready?.catch(() => {});
    await cleanUp();
  });

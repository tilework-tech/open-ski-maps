import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import { outlinePack } from "../engine/pack.js";
import { prepareTerrain } from "../engine/prepare.js";
import { drawnGround } from "../engine/lines.js";
import { structures } from "../engine/structures.js";
import { readPack } from "../pipeline/lib/files.mjs";
import { validatePack } from "../pipeline/lib/validate.mjs";
import { resort } from "./fixtures/resort.mjs";
import { folder } from "./packs.mjs";

test("a replacement must identify exactly one real lodge footprint", () => {
  const raw = resort({}, { modeled: true });
  const [, second] = raw.lodges.buildings;
  assert.deepEqual(validatePack(raw), []);
  second.model = "base";
  assert.match(validatePack(raw).join(), /duplicate.*base/i);
  second.model = "missing";
  assert.match(validatePack(raw).join(), /unknown.*missing/i);
});

const meshes = (scene) => {
  const list = [];
  scene.updateMatrixWorld();
  scene.traverseVisible((o) => {
    if (o.isMesh) list.push(o);
  });
  return list;
};

for (const [slug, count] of [
  ["killington", 6],
  ["snowbird", 5],
]) {
  test(
    slug +
      " swaps complete shells on their surveyed outlines and keeps neighbors",
    async () => {
      const raw = readPack(folder(slug));
      const { pack, fill } = outlinePack({ ...raw, folder: "/map/" });
      const targets = pack.buildings.filter((b) => b.model);
      assert.equal(targets.length, count);
      fill(prepareTerrain(raw)(new Uint8Array(1)).grids);
      const ground = drawnGround(pack);
      const scene = new T.Scene();
      const update = structures(scene, pack);
      const before = meshes(scene);
      const bytes = readFileSync(folder(slug) + "/lodges.glb");
      assert.ok(bytes.length < count * 50000);
      const controller = new AbortController();
      const load = (fetch) =>
        update.load({
          signal: controller.signal,
          fetch,
          surface: (x, z) => ground(x, z) + 1.5,
        });
      for (const fetch of [
        async () => {
          throw new Error("offline");
        },
        async () => new Response(bytes.subarray(0, 100)),
        async () => new Response(bytes, { status: 404 }),
      ]) {
        assert.equal(await load(fetch), false);
        assert.deepEqual(
          meshes(scene).map((m) => m.uuid),
          before.map((m) => m.uuid),
        );
      }
      assert.equal(
        await load(async (url) =>
          url === "/map/lodges.glb" ? new Response(bytes) : Response.error(),
        ),
        true,
      );
      const after = meshes(scene);
      const others = new T.Scene();
      for (const { model } of targets) {
        const { x, z } = pack.find(model);
        const ray = new T.Raycaster(
          new T.Vector3(x, ground(x, z) + 100, z),
          new T.Vector3(0, -1, 0),
        );
        assert.ok(
          !ray.intersectObjects(
            after.filter((m) => before.includes(m)),
            false,
          ).length,
          "no original roof at " + model,
        );
      }
      structures(others, {
        ...pack,
        buildings: pack.buildings.filter((b) => !b.model),
      });
      const triangles = (list) =>
        list.reduce(
          (sum, m) =>
            sum +
            (Math.min(
              m.geometry.drawRange.count,
              m.geometry.index?.count ?? m.geometry.attributes.position.count,
            ) *
              (m.count ?? 1)) /
              3,
          0,
        );
      assert.equal(
        triangles(after.filter((m) => before.includes(m))),
        triangles(meshes(others)),
      );
      const baseline = new T.Scene();
      await structures(baseline, pack).load({
        signal: controller.signal,
        fetch: async () => new Response(bytes),
        surface: ground,
      });
      baseline.updateMatrixWorld();
      const added = after.filter((m) => !before.includes(m));
      assert.ok(added.every((m) => m.receiveShadow && m.castShadow));
      for (const { model, path } of targets) {
        const lodge = scene.getObjectByName(model);
        assert.ok(lodge, model);
        const verts = [];
        lodge.traverse((o) => {
          if (!o.isMesh || o.isInstancedMesh) return;
          const pos = o.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++)
            verts.push(
              new T.Vector3()
                .fromBufferAttribute(pos, i)
                .applyMatrix4(o.matrixWorld),
            );
        });
        for (const [x, z] of path) {
          const foot = verts.filter((p) => Math.hypot(p.x - x, p.z - z) < 0.02);
          assert.ok(
            foot.some((p) => p.y < ground(x, z)) &&
              foot.some((p) => p.y > ground(x, z) + 1.5),
            model + " at " + [x, z],
          );
        }
        const original = new T.Box3().setFromObject(
          baseline.getObjectByName(model),
        );
        const raised = new T.Box3().setFromObject(lodge);
        assert.ok(Math.abs(raised.max.y - original.max.y - 1.5) < 0.01);
        const top = Math.max(...verts.map((p) => p.y));
        assert.ok(top > Math.max(...path.map(([x, z]) => ground(x, z))) + 6);
      }
      update({ style: 3, layers: { places: false } });
      assert.ok(meshes(scene).every((m) => !added.includes(m)));
      const late = new T.Scene();
      const retry = structures(late, pack);
      const start = meshes(late);
      const pending = retry.load({
        signal: controller.signal,
        fetch: async () => new Response(bytes),
        surface: ground,
      });
      controller.abort();
      await pending;
      assert.deepEqual(
        meshes(late).map((o) => o.uuid),
        start.map((o) => o.uuid),
      );
    },
  );
}

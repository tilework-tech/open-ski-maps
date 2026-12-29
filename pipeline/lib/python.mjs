import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");

/** The first Python that has the raster packages. */
export function python() {
  const choices = [
    process.env.SKI_PYTHON,
    join(root, ".venv/bin/python"),
    join(homedir(), ".ski-venv/bin/python"),
    "python3",
  ].filter(Boolean);
  const found = choices.find(
    (p) =>
      spawnSync(p, ["-c", "import numpy, rasterio, scipy"], {
        stdio: "ignore",
      }).status === 0,
  );
  if (!found)
    throw new Error(
      "No Python with rasterio. Run: uv venv .venv && uv pip install --python .venv/bin/python -r pipeline/raster/requirements.txt",
    );
  return found;
}

import { quadkeys } from "./frame.mjs";
import { exists } from "./http.mjs";

/** Addresses of the 1 m canopy height rasters that cover a frame. */
export async function canopyTiles(frame) {
  const keys = quadkeys(frame.bounds, 10).map(
    (key) =>
      `https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/${key}.tif`,
  );
  const live = await Promise.all(keys.map((url) => exists(url)));
  if (!live.some(Boolean))
    throw new Error(
      "Meta canopy height v2 has no tile here: " + keys.join(", "),
    );
  return keys.filter((_, i) => live[i]);
}

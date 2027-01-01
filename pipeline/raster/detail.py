"""Cut the 1 m ground near the runs of one map into tiles.

    python detail.py job.json output-folder

Each tile covers 512 m and is one raw little-endian uint16 grid, row-major and
north-west first, with a node every meter and one more before and after each
edge. report.json gives the tiles that the surveys cover and the height of a
stored 0.
"""
import json
import math
from pathlib import Path
import sys

import numpy as np
import rasterio
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject

import terrain

TILE = 512  # meters
SIDE = TILE + 2  # nodes
COVERED = 0.95  # share of a tile that surveys must measure


def grid(frame, i, j):
    """Where the nodes of a tile are, in degrees."""
    west, _, _, north = frame.bounds(frame.radius)
    return from_origin(west + (i * TILE - 1.5) / frame.per_lon, north - (j * TILE - 1.5) / frame.per_lat,
                       1 / frame.per_lon, 1 / frame.per_lat)


def sample(frame, layer, i, j, method):
    out = np.full((SIDE, SIDE), np.nan, "f4")
    reproject(layer, out, src_transform=frame.grid, src_crs=frame.crs, src_nodata=np.nan,
              dst_transform=grid(frame, i, j), dst_crs=4326, dst_nodata=np.nan, resampling=method)
    return out


def cut(frame, z, i, j):
    """Heights of one tile. Cubic resampling keeps bumps that are a few meters wide."""
    return sample(frame, z, i, j, Resampling.cubic)


def measured(frame, z, i, j):
    return float(np.isfinite(sample(frame, z, i, j, Resampling.nearest)).mean())


def ground(job):
    frame = terrain.Frame(job, cell=1)
    z = np.full(frame.shape, np.nan, "f4")
    for source in job["lidar"]:
        if not np.isnan(z).any():
            break
        terrain.read_lidar(frame, source["url"], z, source.get("outline"), source.get("heights"))
        print(f"{source['project']}: {np.isfinite(z).mean():.1%}", flush=True)
    # The same holes are false here as on the elevation grid, which has cells of 2 m.
    rows, columns = frame.shape
    coarse = z.reshape(rows // 2, 2, columns // 2, 2).mean((1, 3))
    false = np.isfinite(coarse) & np.isnan(terrain.without_pits(coarse))
    z[false.repeat(2, 0).repeat(2, 1)] = np.nan
    return frame, z


def main(job, folder):
    frame, z = ground(job)
    tiles = [[i, j] for i, j in job["tiles"] if measured(frame, z, i, j) >= COVERED]
    for source in job["seamless"]:
        if np.isnan(z).any():
            terrain.read_seamless(frame, source["url"], z)
    if not tiles:
        raise SystemExit("No 1 m survey covers the runs")
    heights = [cut(frame, z, i, j) for i, j in tiles]
    if not all(np.isfinite(h).all() for h in heights):
        raise SystemExit("A tile has ground without any elevation")
    offset = math.floor(min(h.min() for h in heights))
    for (i, j), h in zip(tiles, heights):
        stored = np.rint((h - offset) / job["scale"])
        if stored.max() > 65535:
            raise SystemExit("The ground is too high for the scale")
        stored.astype("<u2").tofile(folder / f"{i}-{j}.raw")
    return dict(tiles=tiles, offset=offset)


if __name__ == "__main__":
    task, output = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2])
    output.mkdir(parents=True, exist_ok=True)
    with rasterio.Env(**terrain.ENV):
        (output / "report.json").write_text(json.dumps(main(task, output)))

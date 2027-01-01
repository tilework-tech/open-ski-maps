"""Measure terrain, hazards and canopy for one map frame.

    python terrain.py job.json output-folder

The job names every source in order of preference. Outputs are raw
little-endian grids, row-major and north-west first:
dem.raw (uint16, 1/4 m), slope.raw (uint8, degrees), flags.raw (uint8),
far.raw (uint16, 1/4 m), canopy.raw (uint8: 0 open, 1 patchy, 2 dense) and
report.json with the share of the map that each source covers.
"""
from concurrent.futures import ThreadPoolExecutor
import json
import math
from pathlib import Path
import sys
import warnings

import numpy as np
import rasterio
from rasterio.errors import NotGeoreferencedWarning
from rasterio.features import geometry_mask
from rasterio.transform import from_bounds, from_origin
from rasterio.vrt import WarpedVRT
from rasterio.warp import Resampling, reproject, transform_bounds, transform_geom
from scipy import ndimage as nd

# Terrarium tiles are plain PNGs, placed by their tile address.
warnings.filterwarnings("ignore", category=NotGeoreferencedWarning)
ENV = dict(
    GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
    GDAL_HTTP_MAX_RETRY="5",
    GDAL_HTTP_RETRY_DELAY="2",
    GDAL_HTTP_TIMEOUT="60",
    GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES",
    GDAL_NUM_THREADS="1",
    GDAL_CACHEMAX=128 * 1024**2,
    CPL_VSIL_CURL_CHUNK_SIZE="262144",
    CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif,.png",
)
CELL = 2  # meters between analysis samples
WORKERS = 6
PIT_WIDTH = 80  # meters. A narrower hole can be false
PIT_DEPTH = 15  # meters, if it is also this deep


def pitch(z):
    """Slope in degrees of a metric grid with 2 m spacing."""
    dy, dx = np.gradient(z, CELL)
    return np.rad2deg(np.arctan(np.hypot(dx, dy)))


def cliff_bands(z):
    """Connected cells of 50 degrees or more with real relief. Not field-checked."""
    relief = nd.maximum_filter(z, 3) - nd.minimum_filter(z, 3)
    candidates = (pitch(z) >= 50) & (relief >= 3)
    del relief
    labels, count = nd.label(candidates, np.ones((3, 3)))
    ids, h = labels[candidates], z[candidates]
    size = np.bincount(ids, minlength=count + 1)
    low = np.full(count + 1, np.inf)
    high = np.full(count + 1, -np.inf)
    np.minimum.at(low, ids, h)
    np.maximum.at(high, ids, h)
    keep = (size * CELL**2 >= 24) & (high - low >= 4)
    return keep[labels]


def rollovers(dem, spacing):
    """Convex breaks: over 24 degrees, and 12 degrees steeper below than above."""
    gy, gx = np.gradient(dem, spacing)
    steep = np.hypot(gx, gy)
    rows, columns = np.nonzero(np.rad2deg(np.arctan(steep)) > 24)
    scale = 2 / steep[rows, columns]
    dx, dy = gx[rows, columns] * scale, gy[rows, columns] * scale
    middle = dem[rows, columns]

    def sample(sign):
        return nd.map_coordinates(dem, [rows + sign * dy, columns + sign * dx], order=1, mode="nearest")

    run = 2 * spacing
    change = np.arctan((middle - sample(-1)) / run) - np.arctan((sample(1) - middle) / run)
    out = np.zeros(dem.shape, bool)
    out[rows, columns] = change > math.radians(12)
    # Samples past the edge would repeat the border and look like a lip.
    inner = np.zeros(dem.shape, bool)
    inner[3:-3, 3:-3] = True
    return out & inner


def utm(lon, lat):
    zone = int((lon + 180) // 6) + 1
    return f"EPSG:{26900 + zone}" if 1 <= zone <= 23 and lat > 0 else f"EPSG:{(32600 if lat >= 0 else 32700) + zone}"


class Frame:
    """The square map in degrees, and the UTM grid the analysis runs on."""

    def __init__(self, job, cell=CELL):
        self.cell = cell
        self.lat, self.lon = job["origin"]
        self.per_lat, self.per_lon = job["metersPerDegree"]
        self.radius, self.spacing = job["radius"], job["spacing"]
        self.crs = utm(self.lon, self.lat)
        left, bottom, right, top = transform_bounds(4326, self.crs, *self.bounds(self.radius + 60))
        self.left, self.bottom = 10 * math.floor(left / 10), 10 * math.floor(bottom / 10)
        self.right, self.top = 10 * math.ceil(right / 10), 10 * math.ceil(top / 10)
        self.grid = from_origin(self.left, self.top, cell, cell)
        self.shape = (self.top - self.bottom) // cell, (self.right - self.left) // cell

    def bounds(self, r):
        return (self.lon - r / self.per_lon, self.lat - r / self.per_lat,
                self.lon + r / self.per_lon, self.lat + r / self.per_lat)

    def nodes(self, radius, spacing):
        """Transform and size of a grid whose nodes sit on the frame edges."""
        west, _, _, north = self.bounds(radius)
        size = round(2 * radius / spacing) + 1
        return from_origin(west - spacing / 2 / self.per_lon, north + spacing / 2 / self.per_lat,
                           spacing / self.per_lon, spacing / self.per_lat), size

    def render(self, layer, method):
        transform, n = self.nodes(self.radius, self.spacing)
        out = np.zeros((n, n), dtype=layer.dtype)
        reproject(layer, out, src_transform=self.grid, src_crs=self.crs,
                  dst_transform=transform, dst_crs=4326, resampling=method)
        return out


FOOT = 1200 / 3937  # US survey foot in meters


def clean(block, heights=None):
    """Mask nodata, including rasters that forget to declare it, and convert feet."""
    z = block.astype("f4").filled(np.nan)
    if heights == "feet":
        z *= FOOT
    z[(z < -500) | (z > 9000)] = np.nan
    return z


def within(z, outline, transform, crs):
    """Drop what lies outside a raster's own map sheet, where it holds false zeros.

    Resampling blends those zeros into the last cells, so the edge goes as well.
    """
    shape = transform_geom("EPSG:4326", crs, outline)
    inside = geometry_mask([shape], z.shape, transform, invert=True)
    return np.where(nd.binary_erosion(inside, iterations=2, border_value=1), z, np.nan)


def read_lidar(frame, url, out, outline=None, heights=None):
    """Fill the gaps in `out` with one 1 m raster, averaged over the cells of the frame."""
    cell = frame.cell
    with rasterio.open("/vsicurl/" + url) as src:
        b = transform_bounds(src.crs, frame.crs, *src.bounds) if src.crs != frame.crs else src.bounds
        even = [round(v / cell) * cell for v in b]
        x0, y0 = max(frame.left, even[0]), max(frame.bottom, even[1])
        x1, y1 = min(frame.right, even[2]), min(frame.top, even[3])
        if x0 >= x1 or y0 >= y1:
            return
        blocks = [(x, y) for y in range(y1, y0, -1024) for x in range(x0, x1, 1024)]

    def one(block):
        x, y = block
        right, low = min(x1, x + 1024), max(y0, y - 1024)
        target = out[(frame.top - y) // cell:(frame.top - low) // cell,
                     (x - frame.left) // cell:(right - frame.left) // cell]
        if np.isfinite(target).all():
            return
        w, h = right - x, y - low
        with rasterio.Env(**ENV), rasterio.open("/vsicurl/" + url) as src, WarpedVRT(
                src, crs=frame.crs, transform=from_origin(x, y, 1, 1), width=w, height=h,
                resampling=Resampling.nearest if src.crs == frame.crs else Resampling.bilinear) as vrt:
            fine = clean(vrt.read(1, masked=True), heights)
        if outline:
            fine = within(fine, outline, from_origin(x, y, 1, 1), frame.crs)
        mean = fine.reshape(h // cell, cell, w // cell, cell).mean((1, 3))
        np.copyto(target, mean, where=np.isnan(target))

    with ThreadPoolExecutor(WORKERS) as pool:
        list(pool.map(one, blocks))


def without_pits(z):
    """Lidar with its false pits left out, so that the next source fills them.

    Under dense trees a survey can hold holes tens of meters deep and only a few
    trees wide. A ravine has an outlet and a quarry is wide, so both stay.
    """
    known = np.isfinite(z)
    solid = np.where(known, z, -1000)
    margin, widest = 5, PIT_WIDTH // CELL
    deep = known & (nd.grey_closing(solid, widest) - solid > PIT_DEPTH)
    labels, _ = nd.label(np.pad(deep, margin), np.ones((3, 3)))
    # A gap or the edge of the map beside a hole could hide its outlet. Both are
    # missing here, and a missing height never compares as higher.
    ground = np.pad(z, margin, constant_values=np.nan)
    holes = labels > 0
    out = ground.copy()
    for i, (rows, cols) in enumerate(nd.find_objects(labels), 1):
        # The corners of a wide hole look narrow, but run along its rim.
        if max(rows.stop - rows.start, cols.stop - cols.start) > widest:
            continue
        near = (slice(rows.start - margin, rows.stop + margin), slice(cols.start - margin, cols.stop + margin))
        pit = labels[near] == i
        around = nd.binary_dilation(pit, iterations=margin)
        if ground[near][around & ~holes[near]].min() - ground[near][pit].min() > PIT_DEPTH / 2:
            out[near][around] = np.nan
    return out[margin:-margin, margin:-margin]


def fill(out, layer, transform, crs, frame):
    """Resample a coarser elevation layer into the gaps."""
    patch = np.full(out.shape, np.nan, "f4")
    reproject(layer, patch, src_transform=transform, src_crs=crs, src_nodata=np.nan,
              dst_transform=frame.grid, dst_crs=frame.crs, dst_nodata=np.nan, resampling=Resampling.cubic)
    np.copyto(out, patch, where=np.isnan(out))


def fill_ned(out, layer, transform, crs, frame):
    """Some NED survey edges blend void values into otherwise valid heights."""
    interior = nd.binary_erosion(np.isfinite(layer), iterations=6, border_value=1)
    fill(out, np.where(interior, layer, np.nan), transform, crs, frame)


def read_ned(frame, archive, out):
    name = Path(archive).stem
    with rasterio.open(f"/vsizip/{archive}/{name}.img") as src:
        # Include the edge mask and interpolation halo outside the analysis grid.
        area = transform_bounds(frame.crs, src.crs, frame.left - 40, frame.bottom - 40,
                                frame.right + 40, frame.top + 40)
        window = src.window(*area).round_offsets().round_lengths()
        window = window.intersection(rasterio.windows.Window(0, 0, src.width, src.height))
        fill_ned(out, clean(src.read(1, window=window, masked=True)), src.window_transform(window), src.crs, frame)


def seamless(frame, url, radius):
    """The part of a coarse elevation model within `radius` of the center."""
    with rasterio.open("/vsicurl/" + url) as src:
        area = transform_bounds(4326, src.crs, *frame.bounds(radius + 200))
        window = src.window(*area).round_offsets().round_lengths()
        window = window.intersection(rasterio.windows.Window(0, 0, src.width, src.height))
        return clean(src.read(1, window=window, masked=True)), src.window_transform(window), src.crs


def read_seamless(frame, url, out):
    fill(out, *seamless(frame, url, frame.radius), frame)


def horizon(layers, grid, crs, shape):
    """The ground around the map from (heights, transform, crs), best first."""
    out = np.full(shape, np.nan, "f4")
    for layer, transform, layer_crs in layers:
        patch = np.full(shape, np.nan, "f4")
        reproject(layer, patch, src_transform=transform, src_crs=layer_crs, src_nodata=np.nan, dst_transform=grid,
                  dst_crs=crs, dst_nodata=np.nan, resampling=Resampling.average)
        np.copyto(out, patch, where=np.isnan(out))
    return out


def terrarium(tiles):
    """Join Terrarium PNG tiles into one Web Mercator elevation array."""
    left, top = min(t["x"] for t in tiles), min(t["y"] for t in tiles)
    right, bottom = max(t["x"] for t in tiles) + 1, max(t["y"] for t in tiles) + 1
    out = np.full(((bottom - top) * 256, (right - left) * 256), np.nan, "f4")

    def one(t):
        with rasterio.Env(**ENV), rasterio.open("/vsicurl/" + t["url"]) as src:
            r, g, b = src.read(indexes=(1, 2, 3)).astype("f4")
        y, x = (t["y"] - top) * 256, (t["x"] - left) * 256
        out[y:y + 256, x:x + 256] = r * 256 + g + b / 256 - 32768

    with ThreadPoolExecutor(WORKERS) as pool:
        list(pool.map(one, tiles))
    half = math.pi * 6378137
    step = 2 * half / 2 ** tiles[0]["z"]
    return out, from_bounds(-half + left * step, half - bottom * step, -half + right * step, half - top * step,
                            out.shape[1], out.shape[0])


def terrain(job, folder):
    frame = Frame(job)
    z = np.full(frame.shape, np.nan, "f4")
    shares = {}
    report = dict(crs=frame.crs)

    def note(name, before):
        gained = before - np.isnan(z).mean()
        if gained > 0:
            shares[name] = round(shares.get(name, 0) + float(gained), 4)
        print(f"{name}: +{gained:.1%}", flush=True)

    for source in job["lidar"]:
        missing = np.isnan(z).mean()
        if not missing:
            break
        read_lidar(frame, source["url"], z, source.get("outline"), source.get("heights"))
        note(source["project"], missing)
    z = without_pits(z)
    measured = np.isfinite(z)
    report["lidar"] = round(float(measured.mean()), 4)
    for archive in job.get("ned", []):
        missing = np.isnan(z).mean()
        if missing:
            read_ned(frame, archive, z)
            note("USGS 1/9 arc-second " + Path(archive).stem, missing)
    report["nedComplete"] = not bool(np.isnan(z).any())
    for source in job["seamless"]:
        missing = np.isnan(z).mean()
        if missing:
            read_seamless(frame, source["url"], z)
            note(source["name"], missing)
    missing = np.isnan(z).mean()
    if missing and job["terrarium"]:
        layer, transform = terrarium(job["terrarium"])
        fill(z, layer, transform, "EPSG:3857", frame)
        note("Terrain Tiles", missing)
    if np.isnan(z).any():
        raise SystemExit(f"No elevation for {np.isnan(z).mean():.1%} of the map")

    height = np.clip(frame.render(z, Resampling.average), 0, 16000)
    np.rint(height * 4).astype("<u2").tofile(folder / "dem.raw")
    # Coarse sources are smoothed further so their cell edges do not read as slope.
    smooth = nd.gaussian_filter(z, 1)
    if not measured.all():
        smooth = np.where(measured, smooth, nd.gaussian_filter(z, 3))
    angle = frame.render(pitch(smooth), Resampling.average)
    del smooth
    np.rint(angle).astype("u1").tofile(folder / "slope.raw")
    flags = np.where(angle > 38, 2, np.where(angle > 32, 1, 0)).astype("u1")
    flags += 4 * rollovers(np.rint(height * 4) / 4, frame.spacing).astype("u1")
    # Steps where a coarse fill meets lidar are not cliffs.
    bands = cliff_bands(z) & nd.binary_erosion(measured, iterations=5, border_value=1)
    flags += 8 * frame.render(bands.astype("u1"), Resampling.max)
    flags.tofile(folder / "flags.raw")
    report["sources"] = [dict(name=k, share=v) for k, v in shares.items()]
    report.update(low=float(height.min()), high=float(height.max()), cliffs=int((flags & 8 > 0).sum()))

    grid, n = frame.nodes(job["farRadius"], job["farSpacing"])
    layers = [seamless(frame, source["url"], job["farRadius"]) for source in job["farModels"]]
    far = horizon([*layers, (*terrarium(job["farTiles"]), "EPSG:3857")], grid, 4326, (n, n))
    np.rint(np.clip(far, 0, 16000) * 4).astype("<u2").tofile(folder / "far.raw")
    return frame, report


def classify(canopy):
    """Height in meters to 0 open, 1 patchy, 2 dense, after light smoothing."""
    smooth = nd.gaussian_filter(canopy.astype("f4"), 0.85)
    return np.where(smooth >= 8, 2, np.where(smooth >= 4.5, 1, 0)).astype("u1")


TREES = 10  # ESA WorldCover class
DENSE = 15  # meters


def land_cover(urls, grid, n):
    """ESA WorldCover classes on the canopy grid, 0 where there is no tile."""
    out = np.zeros((n, n), "u1")
    for url in urls:
        with rasterio.open("/vsicurl/" + url) as src, WarpedVRT(
                src, crs="EPSG:4326", transform=grid, width=n, height=n, resampling=Resampling.nearest) as vrt:
            layer = vrt.read(1, masked=True).filled(0)
            out = np.where(out, out, layer)
    return out


def canopy(frame, job, folder):
    n = job["canopySize"]
    grid = from_bounds(*frame.bounds(frame.radius), n, n)

    def one(url):
        with rasterio.Env(**ENV), rasterio.open("/vsicurl/" + url) as src, WarpedVRT(
                src, crs="EPSG:4326", transform=grid, width=n, height=n, add_alpha=True,
                resampling=Resampling.average) as vrt:
            # The tiles mark missing pixels in a mask that only an alpha band keeps.
            return np.ma.masked_array(vrt.read(1), vrt.read(vrt.count) == 0)

    with ThreadPoolExecutor(4) as pool:
        layers = list(pool.map(one, job["canopy"]))
    height = np.maximum.reduce([a.filled(0) for a in layers])
    gap = np.logical_and.reduce([np.ma.getmaskarray(a) for a in layers])
    if gap.mean() > 0.0005:
        height[gap] = np.where(land_cover(job["landCover"], grid, n) == TREES, DENSE, 0)[gap]
    classes = classify(height)
    classes.tofile(folder / "canopy.raw")
    return dict(forest=round(float((classes > 0).mean()), 4), canopyGap=round(float(gap.mean()), 4))


if __name__ == "__main__":
    task = json.loads(Path(sys.argv[1]).read_text())
    output = Path(sys.argv[2])
    output.mkdir(parents=True, exist_ok=True)
    with rasterio.Env(**ENV):
        area, summary = terrain(task, output)
        summary.update(canopy(area, task, output))
    (output / "report.json").write_text(json.dumps(summary))
    print(json.dumps(summary))

"""Backcountry navigation for one map: where a skier can glide in and out.

    python navigation.py job.json folder

The folder holds the pack's own grids as dem.raw, hazards.raw and canopy.raw.
The job has their sizes, the pack's lines in meters and the addresses of 1 m
canopy height rasters. It writes navigation.raw (two uint8 planes, zones and
tree classes, row-major and north-west first) and lines.json with the cut-back
lines, the computed corridors and the settings of the model.

The glide model keeps account of height. A skier starts with a small push,
turns every drop into speed and loses `FRICTION` meters of height per meter
traveled. Speed is worth at most `SPEED` meters of height, so it carries across
a short flat but not a long one. All of it is estimated from terrain. Snow,
open water, blowdown and closures are not in the model.
"""
import json
import math
from pathlib import Path
import sys

import numpy as np
import rasterio
from rasterio.features import geometry_mask, shapes, sieve
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT
from rasterio.warp import Resampling
from scipy import ndimage as nd
from scipy.signal import fftconvolve
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

from terrain import ENV

CLEAR, HIKE_IN, HIKE_OUT, NO_WAY_OUT = range(4)
OPEN, GLADED, DENSE = range(3)

SPEED = 3.0  # meters of height that speed is worth at most, about 28 km/h
PUSH = 1.0  # meters of height that a push with the poles is worth
SHUFFLE = 2.0  # the same for poling out, about 50 m of flat, from a standstill
FRICTION = dict(open=0.04, dense=0.10, track=0.03, groomed=0.02)
SKATE = 0.05  # steepest rise that a skier can skate on a groomed run
ROAD = 1000  # meters from the end of a lift where a road still counts as a way home
WALK = 100, 3.0  # meters across and down that nobody minds beside a run
ZONE_CELLS = 100  # smaller patches of safer ground are noise at this resolution
TOO_STEEP = 55  # degrees that nobody glides across

THIN, THICK = 0.15, 0.85  # share of a cell under trees
SKIABLE = 15, 38  # degrees
MIN_CUTBACK = 250  # meters
MARGIN = 3  # cells between a cut-back line and the trap below it

LEAST_DROP = 0.15, 80, 200  # descent of a computed line: share of the lifts' vertical, and its limits in meters
OWN = 0.6, 0.5, 0.3  # what a line has to itself, at least: shares of that descent, of its own, and of its length
LEAST_WORTH = 0.15  # share of that descent that must be left when trees and traverses count against it
LEAST_FALL = 0.14  # drop over distance. A line that falls less is mostly a traverse
MOST_LINES = 18
APART = 70  # meters between computed lines that do not share their way
CROWDED, SHARED = 2.5, 0.2  # price of ground beside a computed line, and of the line itself
DESCENT = 12  # meters of travel that a meter of descent is worth
STATION = 60  # meters around the end of a lift, or a gate, where a line can touch it
BESIDE, ROADSIDE = 30, 20  # meters from a run or road that count as part of it
TOUCH = 45  # meters from a run at which a line turns onto it
CREST = (200, 12), (1000, 40)  # meters around a high point, and how far it stands above the average there
LONGEST_WAY_UP = 5000  # meters on the flat that the climb to a line may be worth
CLIMB = 8  # meters on the flat that climbing one meter is worth
STEEPEST_CLIMB = 35  # degrees of the ground that a way up may cross

FINE = 8  # canopy pixels along one cell
MOVES = [(a, b) for a in range(-2, 3) for b in range(-2, 3) if math.gcd(a, b) == 1]


def between(a, b):
    """Cells that a move by (a, b) crosses on its way."""
    if max(abs(a), abs(b)) < 2:
        return []
    half = lambda v: {math.floor(v / 2), math.ceil(v / 2)}
    return [(i, j) for i in half(a) for j in half(b)]


def tree_cover(heights, per):
    """Share of each cell under trees, from canopy heights in meters with `per` pixels a side.

    Low brush that fills a cell counts as closed: nobody skis through it either.
    """
    n = heights.shape[0] // per
    blocks = heights[:n * per, :n * per].reshape(n, per, n, per)
    trees = (blocks >= 5).mean((1, 3))
    brush = (blocks >= 2).mean((1, 3))
    thicket = (brush > THICK) & (trees < THICK)
    return nd.gaussian_filter(np.where(thicket, brush, trees).astype("f4"), 0.8)


def classify(cover):
    return np.where(cover >= THICK, DENSE, np.where(cover >= THIN, GLADED, OPEN)).astype("u1")


class Grid:
    """Meters from the map center to cells and back."""

    def __init__(self, size, spacing):
        self.size, self.spacing, self.mid = size, spacing, (size - 1) / 2

    def cells(self, points):
        p = np.asarray(points, float).reshape(-1, 2)
        return (np.clip(np.rint(p[:, 1] / self.spacing + self.mid), 0, self.size - 1).astype(int),
                np.clip(np.rint(p[:, 0] / self.spacing + self.mid), 0, self.size - 1).astype(int))

    def crossed(self, path):
        """Cells along a drawn line, including exact corners as rounded by the map."""
        points = np.asarray(path, float) / self.spacing + self.mid + 0.5
        visits = [points]
        for start, end in zip(points, points[1:]):
            cuts = [0, 1]
            for a, b in zip(start, end):
                lo, hi = sorted((a, b))
                cuts.extend((k - a) / (b - a) for k in range(math.floor(lo) + 1, math.ceil(hi)))
            # A line can graze a cell for an arbitrarily short distance. Check
            # every boundary and one point in each interval between boundaries.
            t = np.unique(cuts)
            at = np.concatenate((t, (t[:-1] + t[1:]) / 2))
            visits.append(start + at[:, None] * (end - start))
        cells = np.floor(np.concatenate(visits) + 1e-10).astype(int)
        return tuple(np.clip(cells, 0, self.size - 1).T[::-1])

    def points(self, rows, columns):
        return np.stack([(columns - self.mid) * self.spacing, (rows - self.mid) * self.spacing], 1)

    def mask(self, paths, reach=0):
        """Cells within `reach` meters of any of the paths."""
        out = np.zeros((self.size, self.size), bool)
        for path in paths:
            out[self.cells(walk(path, self.spacing / 2))] = True
        if reach and out.any():
            out = nd.distance_transform_edt(~out) * self.spacing <= reach
        return out


def walk(path, step):
    """Points along a path, at most `step` meters apart."""
    p = np.asarray(path, float)
    if len(p) < 2:
        return p
    gap = np.hypot(*np.diff(p, axis=0).T)
    along = np.concatenate([[0], np.cumsum(gap)])
    at = np.linspace(0, along[-1], max(2, math.ceil(along[-1] / step) + 1))
    return np.stack([np.interp(at, along, p[:, k]) for k in (0, 1)], 1)


class Runs:
    """Groomed runs and roads as points that a skier can slide or skate between."""

    def __init__(self, paths, z, grid):
        parts = [walk(p, grid.spacing) for p in paths if len(p) > 1]
        self.points = np.concatenate(parts) if parts else np.zeros((0, 2))
        self.cells = grid.cells(self.points)
        links = []
        height = np.zeros(len(self.points))
        start = 0
        for part in parts:
            end = start + len(part)
            # The grid is too coarse for a road cut into a slope, so even it out.
            height[start:end] = nd.uniform_filter1d(z[grid.cells(part)], 5, mode="nearest")
            links.append(np.stack([np.arange(start, end - 1), np.arange(start + 1, end)], 1))
            start = end
        if parts:
            links.append(cKDTree(self.points).query_pairs(25, output_type="ndarray"))
        links = np.concatenate(links) if links else np.zeros((0, 2), int)
        a, b = np.concatenate([links, links[:, ::-1]]).T
        across = np.hypot(*(self.points[a] - self.points[b]).T)
        fine = height[b] - height[a] <= np.maximum(SKATE * across, 0.5)
        n = len(self.points)
        self.graph = csr_matrix((np.ones(fine.sum(), bool), (a[fine], b[fine])), (n, n))

    def grow(self, reached, backward=False):
        graph = self.graph if backward else self.graph.T.tocsr()
        while True:
            more = reached | (graph @ reached > 0)
            if (more == reached).all():
                return reached
            reached = more


def spread(value, front, z, friction, blocked, spacing, backward=False):
    """Carry the height that skiers hold from the cells in `front`, less friction.

    Forward, `value` is ground plus speed, and never less than the ground.
    Backward, it is minus the height that the way out asks for. Works in place
    on flat arrays with a blocked margin of two cells.
    """
    top, floor = (-z, -z - SPEED) if backward else (z + SPEED, z)
    width = int(math.isqrt(len(value)))
    while len(front):
        changed = []
        for a, b in MOVES:
            to = front + a * width + b
            fine = ~blocked[to]
            middle = [front + i * width + j for i, j in between(a, b)]
            for k in middle:
                fine &= ~blocked[k]
            origin, to = front[fine], to[fine]
            loss = (friction[origin] + friction[to]) / 2 * math.hypot(a, b) * spacing
            now = np.minimum(value[origin] - loss, top[to])
            passes = True
            if middle:
                # A longer move must also clear the ground that it crosses.
                ridge = sum(z[k[fine]] for k in middle) / len(middle)
                if backward:
                    now = np.minimum(now, -ridge - loss / 2)
                else:
                    passes = value[origin] - loss / 2 >= ridge
            better = passes & (now >= floor[to]) & (now > value[to] + 0.01)
            value[to[better]] = now[better]
            changed.append(to[better])
        front = np.unique(np.concatenate(changed))
    return value


class Terrain:
    """One map with everything the glide model asks about its ground."""

    def __init__(self, z, slope, flags, cover, lines, spacing):
        self.grid = grid = Grid(len(z), spacing)
        self.z, self.slope, self.cover = z.astype("f8"), slope, cover
        self.lifts = [p for p in lines["lifts"] if len(p) > 1]
        self.roads = self.near(lines["roads"])
        self.runs = Runs(lines["runs"] + self.roads, z, grid)
        # Runs come first among those points, and the roads follow.
        self.groomed = sum(len(walk(p, spacing)) for p in lines["runs"] if len(p) > 1)
        groomed = grid.mask(lines["runs"] + self.roads, spacing)
        friction = FRICTION["open"] + (FRICTION["dense"] - FRICTION["open"]) * np.clip(cover, 0, 1)
        friction[grid.mask(lines["tracks"])] = FRICTION["track"]
        friction[groomed] = FRICTION["groomed"]
        self.cliff = ((flags & 8) > 0) | (slope > TOO_STEEP)
        self.friction = np.pad(friction, 2).ravel()
        self.blocked = np.pad(self.cliff & ~groomed, 2, constant_values=True).ravel()

    def near(self, roads):
        """The parts of roads that are close to a lift. Nobody skis home along a highway."""
        if not self.lifts:
            return []
        ends = cKDTree([p for path in self.lifts for p in (path[0], path[-1])])
        parts = []
        for road in roads:
            path = walk(road, self.grid.spacing)
            close = ends.query(path)[0] <= ROAD
            parts += [path[a:b] for a, b in stretches(close, 0) if b - a > 1]
        return parts

    def flat(self, rows, columns):
        return (rows + 2) * (self.grid.size + 4) + columns + 2

    def inner(self, padded):
        n = self.grid.size + 4
        return padded.reshape(n, n)[2:-2, 2:-2]

    def stations(self, which):
        """The tops or bases of lifts. A nearly level lift runs both ways."""
        found = []
        for path in self.lifts:
            pair = [path[-1], path[0]] if which == "top" else [path[0], path[-1]]
            low, high = self.z[self.grid.cells([path[0], path[-1]])]
            found += pair if high - low < 15 else pair[:1]
        return found

    def ends(self, which):
        """Cells at the tops or bases of lifts."""
        return self.grid.mask([[p] for p in self.stations(which)], STATION)

    def reach(self, backward):
        """Height that a skier has left at each cell, or lacks on the way out.

        Forward, from lift tops: how much speed the best way in leaves, or
        -inf. Backward, from lift bases: how much speed the way out asks for,
        or inf. Runs join in as soon as one of their points is reached.
        """
        z = np.pad(self.z, 2).ravel()
        value = np.full(z.shape, -np.inf)
        cells = self.flat(*np.nonzero(self.ends("base" if backward else "top")))
        value[cells] = -z[cells] if backward else z[cells] + PUSH
        on = self.flat(*self.runs.cells)
        known = np.zeros(len(on), bool)
        front = cells
        while True:
            spread(value, front, z, self.friction, self.blocked, self.grid.spacing, backward)
            now = self.runs.grow(known | np.isfinite(value[on]), backward)
            fresh = on[now & ~known]
            if not len(fresh):
                break
            known = now
            start = -z[fresh] if backward else z[fresh] + PUSH
            value[fresh] = np.maximum(value[fresh], start)
            front = np.unique(fresh)
            if backward:
                front = np.concatenate([front, self.beside(value, z, known)])
        return self.inner(-value - z if backward else value - z), known

    def beside(self, value, z, known):
        """Let skiers step up to a run from just beside or below it."""
        out = np.ones(self.z.shape, bool)
        out[tuple(c[known] for c in self.runs.cells)] = False
        gap, (r, c) = nd.distance_transform_edt(out, return_indices=True)
        across, down = WALK
        near = (gap * self.grid.spacing <= across) & (np.abs(self.z - self.z[r, c]) <= down) & ~self.cliff
        cells = self.flat(*np.nonzero(near))
        cells = cells[value[cells] < -z[cells]]
        value[cells] = -z[cells]
        return cells

    def zones(self):
        speed, self.served = self.reach(False)
        needs, self.home = self.reach(True)
        reached = np.isfinite(speed)
        # Nobody has to keep moving: the way out must work after a stop as well.
        out = needs <= SHUFFLE
        zones = np.where(out, np.where(reached, CLEAR, HIKE_IN), NO_WAY_OUT).astype("u1")
        # Everything that a skier can drop into from ground with a way out.
        z = np.pad(self.z, 2).ravel()
        value = np.full(z.shape, -np.inf)
        cells = self.flat(*np.nonzero(out | reached))
        value[cells] = z[cells] + PUSH
        spread(value, cells, z, self.friction, self.blocked, self.grid.spacing)
        zones[(zones == NO_WAY_OUT) & np.isfinite(self.inner(value))] = HIKE_OUT
        # A cliff is as good or bad as the ground beside it. The steepness layer marks the cliff itself.
        if self.cliff.any() and not self.cliff.all():
            nearest = nd.distance_transform_edt(self.cliff, return_distances=False, return_indices=True)
            zones[self.cliff] = zones[tuple(nearest)][self.cliff]
        # A small patch of safe ground may be noise. A small trap may be a pit.
        return np.maximum(zones, sieve(zones, ZONE_CELLS, connectivity=4))


def simplify(path, tolerance):
    """Douglas-Peucker."""
    keep = np.zeros(len(path), bool)
    keep[[0, -1]] = True
    stack = [(0, len(path) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        p, (dx, dz) = path[a + 1:b] - path[a], path[b] - path[a]
        length = math.hypot(dx, dz)
        off = np.abs(p[:, 0] * dz - p[:, 1] * dx) / length if length else np.hypot(*p.T)
        k = int(off.argmax())
        if off[k] > tolerance:
            keep[a + 1 + k] = True
            stack += [(a, a + 1 + k), (a + 1 + k, b)]
    return path[keep]


def stretches(mask, bridge, allowed=None):
    """Start and end of each stretch of True, across gaps of up to `bridge`."""
    joined = nd.binary_closing(np.pad(mask, bridge + 1), np.ones(bridge + 1))[bridge + 1:-bridge - 1] | mask
    if allowed is not None:
        joined &= allowed
    edges = np.flatnonzero(np.diff(np.concatenate([[0], joined.astype(int), [0]])))
    return edges.reshape(-1, 2)


def cutback(zones, cliff, grid):
    """Lines just before ground without a way back, on the side that still has one.

    The ground without a way back lies to the right of each line.
    """
    # Patches too small for a line only show as a tint.
    trap = zones >= HIKE_OUT
    open_trap = trap & ~cliff
    large = sieve(open_trap.astype("u1"), ZONE_CELLS, connectivity=4).astype(bool) & trap
    margin = np.hypot(*np.mgrid[-MARGIN:MARGIN + 1, -MARGIN:MARGIN + 1]) <= MARGIN
    trap = nd.binary_dilation(large, margin)
    drop = nd.binary_dilation(zones == HIKE_OUT, iterations=2 * MARGIN + 2)
    fine = zones < HIKE_OUT
    # Far from anything a lift serves, a line would only be a distraction.
    close = nd.distance_transform_edt(zones != CLEAR) * grid.spacing <= 800
    lines = []
    for shape, value in shapes(trap.astype("u1"), trap, connectivity=4):
        for ring in shape["coordinates"]:
            corners = (np.array(ring) - 0.5 - grid.mid) * grid.spacing
            path = walk(corners, grid.spacing)[:-1]
            if len(path) * grid.spacing < MIN_CUTBACK:
                continue
            path = nd.gaussian_filter1d(path, 3, axis=0, mode="wrap")
            r, c = grid.cells(path)
            inside = np.minimum(np.minimum(r, c), grid.size - 1 - np.maximum(r, c)) > 4
            keep = drop[r, c] & fine[r, c] & close[r, c] & inside
            if not keep.any():
                continue
            # Start a ring where the line breaks, so it is not cut in two there.
            turn = int(np.argmin(keep))
            path, keep = np.roll(path, -turn, 0), np.roll(keep, -turn)
            # Bridge brief gaps in the warning, but never across a pit.
            for a, b in stretches(keep, 10, np.roll(fine[r, c], -turn)):
                part = path[a:b]
                if len(part) < 2 or np.hypot(*np.diff(part, axis=0).T).sum() < MIN_CUTBACK:
                    continue
                part = simplify(part, 4)
                lines.append(part if right_of(part, trap, grid) else part[::-1])
    lines.sort(key=lambda p: -np.hypot(*np.diff(p, axis=0).T).sum())
    return lines


def right_of(path, mask, grid):
    p = walk(path, grid.spacing)
    along = np.gradient(p, axis=0)
    along /= np.maximum(np.hypot(*along.T), 1e-9)[:, None]
    side = np.stack([-along[:, 1], along[:, 0]], 1) * 1.5 * grid.spacing
    return mask[grid.cells(p + side)].mean() >= mask[grid.cells(p - side)].mean()


def above(z, reach, spacing):
    """How far each cell stands above the average within `reach` meters."""
    k = min(int(reach / spacing), len(z) - 1)
    disk = np.hypot(*np.mgrid[-k:k + 1, -k:k + 1]) <= k
    # Past the edge the slope goes on, or every rise that the map cuts off would look like a top.
    ground = np.pad(z - z.mean(), k, mode="reflect", reflect_type="odd")
    return z - z.mean() - fftconvolve(ground, disk / disk.sum(), "valid")


def crests(z, spacing):
    """Peaks, ridges and high shoulders: ground that stands out both nearby and from afar."""
    return np.all([above(z, reach, spacing) >= least for reach, least in CREST], 0)


class Paths:
    """The least costly paths over allowed cells, along moves that can be priced again."""

    def __init__(self, allowed):
        self.ids = np.full(allowed.shape, -1)
        self.rows, self.columns = np.nonzero(allowed)
        self.n = n = len(self.rows)
        self.ids[self.rows, self.columns] = np.arange(n)
        origins, targets, middles = [], [], []
        for a, b in MOVES:
            r, c = self.rows + a, self.columns + b
            ok = (r >= 0) & (c >= 0) & (r < len(allowed)) & (c < len(allowed))
            # The map may show a diagonal step in either cell beside its corner.
            sides = between(a, b) or [(a, 0), (0, b)]
            for i, j in [(a, b)] + sides:
                ok[ok] &= self.ids[self.rows[ok] + i, self.columns[ok] + j] >= 0
            origins.append(np.flatnonzero(ok))
            targets.append(self.ids[r[ok], c[ok]])
            middle = [self.ids[self.rows[ok] + i, self.columns[ok] + j] for i, j in between(a, b)]
            middles.append(np.stack([middle[0], middle[-1]], 1) if middle else np.stack([origins[-1], targets[-1]], 1))
        self.origin, self.target, self.middle = map(np.concatenate, (origins, targets, middles))
        self.far = np.hypot(self.rows[self.origin] - self.rows[self.target],
                            self.columns[self.origin] - self.columns[self.target])

    def tree(self, cost, sources, start, back=False):
        """The next cell on the best path to a source, itself at a source, or -1. And what it costs.

        Moves lead away from the sources, or toward them with `back`. A move
        without a finite cost does not exist.
        """
        use = np.isfinite(cost)
        tails, heads = (self.target, self.origin) if back else (self.origin, self.target)
        n = self.n
        graph = csr_matrix((np.concatenate([cost[use], start + 1e-3]), (
            np.concatenate([tails[use], np.full(len(sources), n)]),
            np.concatenate([heads[use], sources]))), (n + 1, n + 1))
        far, before = dijkstra(graph, indices=n, return_predecessors=True)
        before = np.where(before[:n] == n, np.arange(n), before[:n])
        return np.where(np.isfinite(far[:n]), before, -1), far[:n]


def add_up(following, *values):
    """Sums of the values of each cell and of all cells after it on its path."""
    jump = np.where(following < 0, np.arange(len(following)), following)
    ends = jump == np.arange(len(jump))
    sums = [np.where(ends, 0, v) for v in values]
    while (jump[jump] != jump).any():
        sums = [v + v[jump] for v in sums]
        jump = jump[jump]
    return *sums, jump


def follow(following, k):
    path = [k]
    while following[path[-1]] != path[-1]:
        path.append(following[path[-1]])
    return path


def touch(at, height, spots, tall, clear, grid, reach, up):
    """The spot that a line from each point should turn to, or -1 where none is in reach.

    `up` looks for a place to start from, which must not lie below the point,
    and otherwise for one to end at. The straight way there must be clear.
    """
    best, choice = np.full(len(at), -np.inf), np.full(len(at), -1)
    if not len(at) or not len(spots):
        return choice
    gap, near = cKDTree(spots).query(at, k=min(16, len(spots)), distance_upper_bound=reach)
    for d, i in zip(gap.reshape(len(at), -1).T, near.reshape(len(at), -1).T):
        k = np.flatnonzero(np.isfinite(d))
        rise = (tall[i[k]] - height[k]) * (1 if up else -1)
        ok = rise >= -PUSH
        for t in np.linspace(0, 1, 2 * math.ceil(reach / grid.spacing) + 1):
            ok &= clear[grid.cells(at[k] + t * (spots[i[k]] - at[k]))]
        # Turning along the run looks like a skier's way. Meeting it head-on does not.
        good = np.where(ok, rise - 0.35 * d[k], -np.inf)
        better = good > best[k]
        best[k[better]], choice[k[better]] = good[better], i[k[better]]
    return choice


class Ends:
    """Cells where lines can start or end, and the place on a run or lift that each leads to."""

    def __init__(self, paths, at, height, allowed, groups, up, grid):
        self.cells, self.spots = np.zeros(0, int), np.zeros((0, 2))
        for spots, z, beside, clear, reach in groups:
            cells = np.setdiff1d(paths.ids[beside & allowed], self.cells)
            choice = touch(at[cells], height[cells], spots, z, clear, grid, reach, up)
            self.cells = np.concatenate([self.cells, cells[choice >= 0]])
            self.spots = np.concatenate([self.spots, spots[choice[choice >= 0]]])
        self.of = dict(zip(self.cells.tolist(), self.spots))


class Climbs:
    """The easiest way up on foot or skins to each cell, from the spots that lifts and runs lead to."""

    def __init__(self, ground, safe, spots):
        safe = safe & (ground.slope <= STEEPEST_CLIMB)
        self.grid, self.safe, self.spots = ground.grid, safe, spots
        self.paths = paths = Paths(safe)
        self.effort = np.full(safe.shape, np.inf)
        sources = np.unique(paths.ids[self.grid.mask([[p] for p in spots]) & safe])
        if not len(sources):
            return
        z, slope = ground.z[safe], ground.slope[safe]
        # Skiers climb gentle ground and keep off slopes that can avalanche.
        price = np.interp(slope, [25, 30, 35], [1, 2, 5]) * (1 + np.clip(ground.cover[safe], 0, 1))
        a, b = paths.origin, paths.target
        cost = paths.far * self.grid.spacing * (price[a] + price[b]) / 2 + CLIMB * np.maximum(z[b] - z[a], 0)
        self.back, spent = paths.tree(cost, sources, np.zeros(len(sources)))
        self.effort[safe] = spent

    def to(self, row, column):
        """The way to a cell as the map draws it, or None."""
        cells = follow(self.back, self.paths.ids[row, column])[::-1]
        way = self.grid.points(self.paths.rows[cells], self.paths.columns[cells])
        way[0] = self.spots[np.hypot(*(self.spots - way[0]).T).argmin()]
        return draw(way, self.safe, self.grid)


def draw(bare, clear, grid):
    """A path as the map file rounds it, as smooth as the ground beside it allows, or None."""
    for sigma, tolerance in ((2, 4), (1.2, 4), (0.8, 3), (0, 1), (0, 0)):
        drawn = nd.gaussian_filter1d(bare, sigma, axis=0, mode="nearest") if sigma else bare.copy()
        drawn[[0, -1]] = bare[[0, -1]]
        drawn = np.rint(simplify(drawn, tolerance))
        if clear[grid.crossed(drawn)].all():
            return drawn


def split(path, point):
    """A drawn line before and after its place nearest to a point, both with that place."""
    a, b = path[:-1], path[1:]
    along = b - a
    t = np.clip(((point - a) * along).sum(1) / np.maximum((along ** 2).sum(1), 1e-9), 0, 1)
    place = a + t[:, None] * along
    k = int(np.hypot(*(place - point).T).argmin())
    spot = np.rint(place[k:k + 1])
    return np.concatenate([path[:k + 1], spot]), np.concatenate([spot, path[k + 1:]])


def safe_ground(ground, zones, lines):
    """Cells that a computed line may cross, on the way up or down."""
    grid, size = ground.grid, ground.grid.size
    safe = ((zones <= HIKE_IN) & ~nd.binary_dilation(ground.cliff, iterations=1) & (ground.slope <= 42)
            & ~grid.mask(lines["buildings"], 40) & ~grid.mask(lines.get("closed", []), BESIDE))
    if lines.get("liftAccessOnly"):
        safe &= zones == CLEAR
    if lines.get("exclusions"):
        # Map z increases southward with row number. Block every touched cell
        # and a one-cell margin for path smoothing and rounding.
        edge = size * grid.spacing / 2
        polygons = [dict(type="Polygon", coordinates=[ring]) for ring in lines["exclusions"]]
        blocked = geometry_mask(polygons, safe.shape, from_bounds(-edge, edge, edge, -edge, size, size),
                                all_touched=True, invert=True)
        safe &= ~nd.binary_dilation(blocked)
    return safe


def corridors(ground, zones, lines):
    """The best ways down through skiable trees, each from a real start to a run or lift."""
    grid, z, slope, cover = ground.grid, ground.z, ground.slope, ground.cover
    spacing, size = grid.spacing, grid.size
    low, high = SKIABLE
    runs = grid.mask(lines["runs"], BESIDE)
    safe = safe_ground(ground, zones, lines)
    brook = grid.mask(lines["streams"], 15)
    lifted = grid.mask(ground.lifts, 25)

    def near(spots, reach):
        return grid.mask([[p] for p in spots], reach)

    # Where a skier can come from, and what leads home.
    on_run = np.arange(len(ground.runs.points)) < ground.groomed
    points = ground.runs.points
    tops, bases = (np.array(ground.stations(w)).reshape(-1, 2) for w in ("top", "base"))
    gates = np.array(lines.get("gates") or []).reshape(-1, 2)
    # Nobody glides to a gate on ground that needs a climb.
    gates = gates[zones[grid.cells(gates)] == CLEAR]
    stops = np.concatenate([tops, gates])
    stations = near(np.concatenate([tops, bases]), STATION)
    runs_from, home = points[ground.served & on_run], points[ground.home]
    # As wide as the ground that is off limits beside runs, or nothing could cross into it.
    from_run = near(runs_from, BESIDE)
    to_run = near(points[ground.home & on_run], BESIDE) | near(points[ground.home & ~on_run], ROADSIDE)
    from_stop, to_stop = near(stops, STATION), near(bases, STATION)
    edge = from_run | to_run | from_stop | to_stop

    allowed = safe & ~lifted & (edge | ~runs)
    paths = Paths(allowed)
    if not paths.n:
        return []
    rows, columns = paths.rows, paths.columns
    height, tilt, trees = z[allowed], slope[allowed], np.clip(cover[allowed], 0, 1)
    at, edge = grid.points(rows, columns), edge[allowed]
    onto = safe & ~lifted
    level = lambda spots: z[grid.cells(spots)]
    starts = Ends(paths, at, height, allowed, [
        (stops, level(stops), from_stop, safe & (~lifted | stations), STATION),
        (runs_from, level(runs_from), from_run, onto, TOUCH)], True, grid)
    ends = Ends(paths, at, height, allowed, [
        (bases, level(bases), to_stop, safe & (~lifted | stations), STATION),
        (home, level(home), to_run, onto, TOUCH)], False, grid)
    # Without a lift to it, a line starts on high ground that is worth the climb.
    climbs = Climbs(ground, safe, np.concatenate([runs_from, tops]))
    effort = climbs.effort[allowed]
    margin = np.minimum(np.minimum(rows, columns), size - 1 - np.maximum(rows, columns)) > 3
    hikes = np.flatnonzero(crests(z, spacing)[allowed] & (zones[allowed] == HIKE_IN) & ~edge & margin
                           & (effort <= LONGEST_WAY_UP))
    if not len(ends.cells) or not len(starts.cells) + len(hikes):
        return []

    price = 1 + 4 * trees ** 3
    price *= np.interp(tilt, [8, low, 32, 42], [3, 1, 1, 4])
    price[brook[allowed]] *= 10
    fall = np.maximum(np.tan(np.radians(np.clip(tilt, 3, 80))), 0.05)
    a, b, far = paths.origin, paths.target, paths.far * spacing
    grade = (height[a] - height[b]) / far
    # A glide carries over small rises, but they are no place to look for a line.
    down = ((grade >= -SKATE)
            & (height[paths.middle].mean(1) <= np.maximum(height[a], height[b]) + PUSH))
    direct = np.clip(grade / fall[a], 0, 1)
    travel = np.where(down, far * (1 + 3 * (1 - direct)) * np.where(grade < FRICTION["open"], 4, 1), np.inf)
    # A line leaves the run that it starts on and ends at the first one that it meets.
    out_of, into = travel.copy(), travel.copy()
    out_of[edge[b]] = np.inf
    into[edge[a]] = np.inf

    # What each step is worth. A line that is all egress is worth nothing.
    good = (tilt >= low) & (tilt <= high)

    def steps(origin, target):
        step = np.hypot(*(at[origin] - at[target]).T)
        fallen = height[origin] - height[target]
        straight = np.clip(fallen / np.maximum(step * fall[origin], 0.1), 0, 1)
        skied = fallen * good[origin]
        return np.stack([skied * straight ** 2 * (1 - 0.92 * trees[origin] ** 4) - 0.04 * step, skied, step])

    share, least, most = LEAST_DROP
    vertical = np.ptp(level([p for path in ground.lifts for p in (path[0], path[-1])])) if ground.lifts else 0
    least = min(max(share * vertical, least), most)
    here = np.arange(paths.n)
    sources = np.concatenate([starts.cells, hikes])
    # Descent is paid for at both ends, so that no move has a negative cost.
    begin = DESCENT * (height.max() - height[sources])
    begin[len(starts.cells):] += 0.2 * effort[hikes]
    finish = DESCENT * (height[ends.cells] - height.min())
    weight, taken = np.ones(paths.n), np.zeros(z.shape, bool)
    # Lines that meet a found line follow it, and lines that branch off one begin with it.
    after, before = np.full(paths.n, -1), np.full(paths.n, -1)
    found, beside = [], nd.maximum_filter(slope, 3)
    while len(found) < MOST_LINES:
        cost = (price[a] * weight[a] + price[b] * weight[b]) / 2
        # A found line can cross a place to hike to. Another line starts there only if the found one does.
        # In the same way, a line ends on a found line only where that one ends too.
        free = (before[sources] < 0) | (before[sources] == sources)
        last = (after[ends.cells] < 0) | (after[ends.cells] == ends.cells)
        coming, _ = paths.tree(np.where((before[b] < 0) | (before[b] == a), out_of, np.inf) * cost,
                               sources[free], begin[free])
        going, _ = paths.tree(np.where((after[a] < 0) | (after[a] == b), into, np.inf) * cost,
                              ends.cells[last], finish[last], back=True)
        whole = (coming >= 0) & (going >= 0) & ~edge
        if not whole.any():
            break
        new = ~taken[allowed]
        back, on = np.where(coming < 0, here, coming), np.where(going < 0, here, going)
        above_it, below_it = steps(back, here), steps(here, on)
        *before_it, top = add_up(coming, *above_it, *above_it * new)
        *after_it, foot = add_up(going, *below_it, *below_it * new)
        _, skied, length, worth, own, stretch = np.add(before_it, after_it)
        drop = height[top] - height[foot]
        fits = (whole & new & (drop >= np.maximum(least, LEAST_FALL * length)) & (own >= OWN[0] * least)
                & (own >= OWN[1] * skied) & (stretch >= OWN[2] * length))
        worth = np.where(fits, worth, 0)
        k = int(worth.argmax())
        if worth[k] < LEAST_WORTH * least:
            break
        cells = np.array(follow(coming, k)[::-1] + follow(going, k)[1:])
        mine = np.flatnonzero((after[cells] < 0) & (before[cells] < 0))
        line = trace(cells, mine, found, starts, ends, at, allowed, safe & (~lifted | stations), grid)
        track = np.zeros(z.shape, bool)
        track[rows[cells], columns[cells]] = True
        taken |= nd.distance_transform_edt(~track) * spacing <= APART
        hike = int(cells[0]) not in starts.of
        way = climbs.to(rows[cells[0]], columns[cells[0]]) if hike else None
        if line is None or hike and way is None:
            continue
        bare, drawn = line
        rise = level(bare)
        found.append(dict(
            cells=cells, path=drawn, drop=rise[0] - rise[-1],
            length=np.hypot(np.hypot(*np.diff(bare, axis=0).T), np.diff(rise)).sum(),
            slope=tilt[cells].mean(), steepest=beside[grid.crossed(drawn)].max(), cover=trees[cells].mean(),
            hike=hike, approach=way, climb=beside[grid.crossed(way)].max() if hike else None,
             brook=bool(brook[allowed][cells].any())))
        weight[taken[allowed]] = CROWDED
        for f in found:
            weight[f["cells"]] = SHARED
        # What it shares keeps the neighbors that it has, so that others can still follow the whole of it.
        for link, there in (after, np.append(cells[1:], cells[-1])), (before, np.append(cells[0], cells[:-1])):
            link[cells] = np.where(link[cells] < 0, there, link[cells])
    return found


def trace(cells, mine, found, starts, ends, at, allowed, clear, grid):
    """The points of a line, and how the map draws it. What it shares is drawn as the line that has it."""
    first, last = int(cells[0]), int(cells[-1])
    bare = [starts.of[first][None]] if first in starts.of else []
    bare = np.concatenate(bare + [at[cells], ends.of[last][None]])
    lead = len(bare) - len(cells) - 1
    head, tail = np.zeros((0, 2)), np.zeros((0, 2))
    a, b = 0, len(bare)
    if mine[0] > 0:
        a, part = mine[0] - 1 + lead, cells[:mine[0]]
        head = next(split(f["path"], bare[a])[0] for f in found if np.array_equal(f["cells"][:len(part)], part))
    if mine[-1] < len(cells) - 1:
        b, part = mine[-1] + 2 + lead, cells[mine[-1] + 1:]
        tail = next(split(f["path"], bare[b - 1])[1] for f in found if np.array_equal(f["cells"][-len(part):], part))
    own = bare[a:b].copy()
    if len(head):
        own[0] = head[-1]
    if len(tail):
        own[-1] = tail[0]
    # Off the runs, except where it leaves one or turns onto one.
    fine = allowed | clear & grid.mask([[own[0]], [own[-1]]], STATION + 2 * grid.spacing)
    own = draw(own, fine, grid)
    if own is None:
        return None
    return bare, np.concatenate([head[:-1], own, tail[1:]])


def navigate(dem, slope, flags, cover, lines, spacing):
    ground = Terrain(dem, slope, flags, cover, lines, spacing)
    zones = ground.zones()
    return dict(zones=zones, cutback=cutback(zones, ground.cliff, ground.grid), corridors=corridors(ground, zones, lines))


def canopy_heights(job, classes):
    """1 m canopy heights on the cells of the elevation grid, `FINE` pixels a side."""
    n = job["size"] * FINE
    (lat, lon), (per_lat, per_lon) = job["origin"], job["metersPerDegree"]
    reach = job["radius"] + job["spacing"] / 2
    grid = from_bounds(lon - reach / per_lon, lat - reach / per_lat, lon + reach / per_lon, lat + reach / per_lat, n, n)
    heights, seen = np.zeros((n, n), "u1"), np.zeros((n, n), bool)
    for url in job["canopy"]:
        with rasterio.open("/vsicurl/" + url) as src, WarpedVRT(
                src, crs="EPSG:4326", transform=grid, width=n, height=n, add_alpha=True,
                resampling=Resampling.nearest) as vrt:
            there = vrt.read(vrt.count) > 0
            np.copyto(heights, vrt.read(1), where=there & ~seen)
            seen |= there
    # Where the source has a gap, the pack's own coarser classes fill in.
    at = np.minimum((np.arange(n) + 0.5) * len(classes) / n, len(classes) - 1).astype(int)
    np.copyto(heights, np.array([0, 6, 15], "u1")[classes[np.ix_(at, at)]], where=~seen)
    return heights


def main(job, folder):
    n = job["size"]
    read = lambda name, kind: np.fromfile(folder / (name + ".raw"), kind)
    dem = read("dem", "<u2").reshape(n, n) * job["scale"]
    flags, slope = read("hazards", "u1").reshape(2, n, n)
    classes = read("canopy", "u1")
    cover = tree_cover(canopy_heights(job, classes.reshape(math.isqrt(len(classes)), -1)), FINE)
    found = navigate(dem, slope, flags, cover, job["lines"], job["spacing"])
    np.stack([found["zones"], classify(cover)]).tofile(folder / "navigation.raw")
    whole = lambda path: np.rint(path).astype(int).tolist()
    model = dict(glide=FRICTION["open"], glideDense=FRICTION["dense"], glideTrack=FRICTION["track"],
                 glideGroomed=FRICTION["groomed"], skate=SKATE, speed_m=SPEED, push_m=PUSH)
    (folder / "lines.json").write_text(json.dumps(dict(
        model=model,
        cutback=[whole(path) for path in found["cutback"]],
        corridors=[dict(
            path=whole(c["path"]), drop_m=round(c["drop"]), length_m=round(c["length"]),
            slope_deg=round(float(c["slope"])), maxSlope_deg=int(c["steepest"]), cover=round(float(c["cover"]), 2),
            **({"hike": True, "approach": whole(c["approach"]), "approachMaxSlope_deg": int(c["climb"])}
               if c["hike"] else {}),
            **({"brook": True} if c["brook"] else {}),
        ) for c in found["corridors"]])))


if __name__ == "__main__":
    with rasterio.Env(**ENV):
        main(json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]))

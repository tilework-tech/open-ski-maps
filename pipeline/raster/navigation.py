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
MIN_DROP = 80  # meters that a computed line must fall on skiable ground
MIN_CUTBACK = 250  # meters
MARGIN = 3  # cells between a cut-back line and the trap below it
APART = 70  # meters between computed lines
LONGEST_EXIT = 300  # meters of gentle ground drawn at the end of a computed line
DESCENT = 0.9  # meters of travel that a meter of descent is worth
GENTLE = 8  # degrees
REST = 400  # cost of ending a line on gentle ground and not on a run
LEAST_WORTH = 9  # meters of descent, counted less through trees and across the slope
LONGEST_JOIN = 25  # cells that a line may take to meet the one that it joins
MOST_LINES = 40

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

    def ends(self, which):
        """Cells at the tops or bases of lifts. A nearly level lift runs both ways."""
        found = []
        for path in self.lifts:
            pair = [path[-1], path[0]] if which == "top" else [path[0], path[-1]]
            low, high = self.z[self.grid.cells([path[0], path[-1]])]
            found += pair if high - low < 15 else pair[:1]
        return self.grid.mask([[p] for p in found], 60)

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


def corridors(ground, zones, lines):
    """The easiest ways down through skiable trees, each ending on a run or at a lift."""
    grid, z, slope, cover = ground.grid, ground.z, ground.slope, ground.cover
    spacing = grid.spacing
    low, high = SKIABLE
    runs = grid.mask(lines["runs"], 30)
    home = np.zeros(z.shape, bool)
    home[tuple(c[ground.home] for c in ground.runs.cells)] = True
    home = (nd.binary_dilation(home, iterations=2) & (runs | grid.mask(ground.roads, 20))) | ground.ends("base")
    fine = ((zones <= HIKE_IN) & ~nd.binary_dilation(ground.cliff, iterations=1) & (slope <= 42)
            & ~grid.mask(lines["buildings"], 40) & ~grid.mask(ground.lifts, 25) & (home | ~runs))
    if lines.get("exclusions"):
        # Map z increases southward with row number. Block every touched cell
        # and a one-cell margin for path smoothing and rounding.
        edge = grid.size * spacing / 2
        polygons = [dict(type="Polygon", coordinates=[ring]) for ring in lines["exclusions"]]
        blocked = geometry_mask(polygons, z.shape, from_bounds(-edge, edge, edge, -edge, grid.size, grid.size),
                                all_touched=True, invert=True)
        fine &= ~nd.binary_dilation(blocked)
    brook = grid.mask(lines["streams"], 15)

    price = 1 + 4 * np.clip(cover, 0, 1) ** 3
    price *= np.interp(slope, [8, low, 32, 42], [3, 1, 1, 4])
    price[brook] *= 10
    ids = np.full(z.shape, -1)
    rows, columns = np.nonzero(fine)
    ids[rows, columns] = np.arange(len(rows))
    fall = np.tan(np.radians(np.clip(slope, 3, 80)))
    tails, heads, costs = [], [], []
    for a, b in MOVES:
        r, c = rows + a, columns + b
        ok = (r >= 0) & (c >= 0) & (r < grid.size) & (c < grid.size)
        for i, j in [(a, b)] + between(a, b):
            ok[ok] &= ids[rows[ok] + i, columns[ok] + j] >= 0
        here = rows[ok], columns[ok]
        there = r[ok], c[ok]
        far = math.hypot(a, b) * spacing
        grade = (z[here] - z[there]) / far
        # A glide carries over small rises, but they are no place to look for a line.
        down = (grade >= -SKATE) & ~home[here]
        middle = between(a, b)
        if middle:
            ridge = sum(z[rows[ok] + i, columns[ok] + j] for i, j in middle) / len(middle)
            down &= ridge <= np.maximum(z[here], z[there]) + PUSH
        direct = np.clip(grade / np.maximum(fall[here], 0.05), 0, 1)
        effort = far * (1 + 3 * (1 - direct)) * np.where(grade < FRICTION["open"], 4, 1)
        # Without a reward for descent, every line would leave for the nearest run.
        effort = np.maximum(effort - DESCENT * (z[here] - z[there]), 0.05 * far)
        cost = effort * (price[here] + price[there]) / 2
        # Edges run uphill, because the search starts at the ways home.
        tails.append(ids[there][down])
        heads.append(ids[here][down])
        costs.append(cost[down])
    # A line may also end where the skiable ground does. The zones say that it glides on from there.
    ends = ids[home & fine]
    rest = ids[fine & ~home & (slope < GENTLE)]
    n = len(rows)
    if not len(ends) + len(rest):
        return []
    tails += [np.full(len(ends), n), np.full(len(rest), n)]
    heads += [ends, rest]
    costs += [np.full(len(ends), 0.01), np.full(len(rest), REST)]
    graph = csr_matrix((np.concatenate(costs), (np.concatenate(tails), np.concatenate(heads))), (n + 1, n + 1))
    following = dijkstra(graph, indices=n, return_predecessors=True)[1][:n]
    following = np.where((following < 0) | (following == n), np.arange(n), following)

    # What each step down is worth. A line starts where climbing higher adds nothing.
    height, tilt, trees = z[rows, columns], slope[rows, columns], np.clip(cover[rows, columns], 0, 1)
    at = grid.points(rows, columns)
    good = (tilt >= low) & (tilt <= high)
    step = np.hypot(*(at - at[following]).T)
    fallen = height - height[following]
    direct = np.clip(fallen / np.maximum(step * fall[rows, columns], 0.1), 0, 1)
    worth = fallen * good * direct ** 2 * (1 - 0.92 * trees ** 4) - 0.04 * step
    taken = np.zeros(z.shape, bool)
    steps = following.copy()
    found = []
    beside = nd.maximum_filter(slope, 3)
    border = np.minimum(np.minimum(rows, columns), grid.size - 1 - np.maximum(rows, columns)) <= 3
    while len(found) < MOST_LINES:
        shut = taken[rows, columns]
        steps[shut] = np.flatnonzero(shut)
        gain, use, jump = np.where(steps == np.arange(n), 0, worth), np.where(steps == np.arange(n), 0, fallen * good), steps
        while (jump[jump] != jump).any():
            gain, use, jump = gain + gain[jump], use + use[jump], jump[jump]
        gain = np.where(shut | border | (use < MIN_DROP), 0, gain)
        k = int(gain.argmax())
        if gain[k] < LEAST_WORTH:
            break
        path = [k]
        while steps[path[-1]] != path[-1]:
            path.append(steps[path[-1]])
        # Follow the way on until it meets the line that it joins.
        extra, joins = [], True
        if taken[rows[path[-1]], columns[path[-1]]]:
            lined = {tuple(p) for line in found for p in line["cells"]}
            k = path[-1]
            while following[k] != k and (rows[k], columns[k]) not in lined and len(extra) < LONGEST_JOIN:
                k = following[k]
                extra.append(k)
            joins = following[k] == k or (rows[k], columns[k]) in lined
        path = np.array(path + extra)
        # Where the skiable ground ends, a long way out is not part of the line.
        last = np.flatnonzero(good[path])[-1]
        if step[path[last:-1]].sum() > LONGEST_EXIT:
            path = path[:last + 2]
        cells = np.stack([rows[path], columns[path]], 1)
        line = np.zeros(z.shape, bool)
        line[cells[:, 0], cells[:, 1]] = True
        taken |= nd.distance_transform_edt(~line) * spacing <= APART
        if not joins:
            # It would end on a slope or run beside its neighbor for too long.
            continue
        bare = at[path]
        # Rounded like the map file, so that what is measured is what is drawn. As smooth as the cliffs, runs and buildings beside the line allow.
        for sigma, tolerance in ((2, 4), (1.2, 4), (0.8, 3), (0, 1), (0, 0)):
            drawn = nd.gaussian_filter1d(bare, sigma, axis=0, mode="nearest") if sigma else bare.copy()
            drawn[[0, -1]] = bare[[0, -1]]
            drawn = np.rint(simplify(drawn, tolerance))
            crossed = grid.crossed(drawn)
            if fine[crossed].all():
                break
        else:
            continue
        length = np.hypot(np.hypot(*np.diff(bare, axis=0).T), np.diff(height[path])).sum()
        found.append(dict(
            cells=cells, path=drawn, drop=height[path[0]] - height[path[-1]], length=length,
            slope=tilt[path].mean(), steepest=beside[crossed].max(), cover=trees[path].mean(),
            hike=zones[tuple(cells[0])] == HIKE_IN, brook=bool(brook[tuple(cells.T)].any())))
    return found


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
            **({"hike": True} if c["hike"] else {}), **({"brook": True} if c["brook"] else {}),
        ) for c in found["corridors"]])))


if __name__ == "__main__":
    with rasterio.Env(**ENV):
        main(json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]))

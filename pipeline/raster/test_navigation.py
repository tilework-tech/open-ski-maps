import math
import unittest

import numpy as np

import navigation

SPACING = 10
SIZE = 301
AXIS = (np.arange(SIZE) - SIZE // 2) * SPACING
X, Z = np.meshgrid(AXIS, AXIS)
LIFT = [[1000, 0], [0, 0]]


def valley(x, z):
    """A ridge at x = 0. East of it, the ground funnels to a lift at (1000, 0). West of it, it does not."""
    return 1000 + 0.08 * np.abs(z) - 0.35 * np.where(x < 1000, np.abs(x), 2000 - x)


OPEN, GLADED, DENSE = 0.0, 0.5, 1.0


def navigate(height, cover=None, flags=None, **lines):
    dy, dx = np.gradient(height, SPACING)
    slope = np.rad2deg(np.arctan(np.hypot(dx, dy)))
    lines = dict(lifts=[LIFT], runs=[], roads=[], tracks=[], streams=[], buildings=[]) | lines
    return navigation.navigate(
        height, slope,
        np.zeros(height.shape, "u1") if flags is None else flags,
        np.zeros(height.shape) if cover is None else cover,
        lines, SPACING)


def at(grid, x, z):
    return grid[int(z / SPACING) + SIZE // 2, int(x / SPACING) + SIZE // 2]


def points(path, step=5):
    out = []
    for (x, z), (u, v) in zip(path, path[1:]):
        n = max(1, math.ceil(math.hypot(u - x, v - z) / step))
        out += [(x + (u - x) * i / n, z + (v - z) * i / n) for i in range(n)]
    return out + [tuple(path[-1])]


class Grid(unittest.TestCase):
    def test_a_diagonal_at_a_corner_visits_the_cell_the_map_shows_there(self):
        grid = navigation.Grid(5, 10)
        for path in ([[0, 10], [10, 0]], [[10, 0], [0, 10]]):
            cells = set(zip(*grid.crossed(path)))
            self.assertEqual(cells, {(3, 2), (3, 3), (2, 3)})

    def test_short_crossing_between_samples_counts(self):
        grid = navigation.Grid(5, 10)
        cells = set(zip(*grid.crossed([[0, 0], [11, 10]])))
        self.assertEqual(cells, {(2, 2), (2, 3), (3, 3)})


class Zones(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.found = navigate(valley(X, Z))

    def test_ground_between_the_lift_top_and_its_base_is_clear(self):
        for x, z in ((300, 0), (600, 300), (800, -600)):
            self.assertEqual(at(self.found["zones"], x, z), navigation.CLEAR, (x, z))

    def test_ground_above_the_lift_that_drains_to_it_needs_a_hike_in(self):
        for x, z in ((60, -900), (60, 900), (1300, 0)):
            self.assertEqual(at(self.found["zones"], x, z), navigation.HIKE_IN, (x, z))

    def test_the_far_side_of_the_ridge_needs_a_hike_out(self):
        for x, z in ((-200, 0), (-700, -300)):
            self.assertEqual(at(self.found["zones"], x, z), navigation.HIKE_OUT, (x, z))

    def test_the_cut_back_line_is_the_last_chance_to_traverse_to_the_low_gap(self):
        lines = self.found["cutback"]
        near = [p for line in lines for p in points(line) if abs(p[1]) < 1000]
        self.assertTrue(near)
        for x, z in near:
            # The ridge falls 8% toward its gap at z = 0 and a glide needs 4%. The rest can climb 35% ground.
            late = -x - (0.08 - 0.04) * abs(z) / 0.35
            self.assertLess(late, 10, (x, z))
            self.assertGreater(late, -70, (x, z))
        covered = {round(z / 100) for _, z in near}
        self.assertGreaterEqual(len(covered), 18)

    def test_ground_that_no_lift_or_glide_reaches_still_never_reads_as_clear(self):
        height = valley(X, Z)
        # A second ridge hides a valley that nobody can drop into from here.
        height = np.where(X < -900, 685 + 0.3 * (-900 - X) * np.where(X < -1200, -1, 1) + 180 * (X < -1200), height)
        zone = at(navigate(height)["zones"], -1400, 0)
        self.assertIn(zone, (navigation.HIKE_OUT, navigation.NO_WAY_OUT))


class Caution(unittest.TestCase):
    """Errors on the unsafe side: ground without a way out must never look clear."""

    def test_a_small_pit_stays_a_trap(self):
        pit = 40 * np.exp(-((X - 500) ** 2 + Z ** 2) / 35 ** 2)
        self.assertGreaterEqual(at(navigate(valley(X, Z) - 1.6 * pit)["zones"], 500, 0), navigation.HIKE_OUT)

    def test_a_thin_ridge_cannot_be_jumped(self):
        height = valley(X, Z)
        height[:, SIZE // 2 + 50] += 15
        self.assertNotEqual(at(navigate(height)["zones"], 300, 0), navigation.CLEAR)

    def test_a_highway_far_from_the_lifts_is_no_way_home(self):
        height = 1000 - 0.35 * np.clip(X + 1400, 0, 500)
        found = navigate(height, lifts=[[[1400, 0], [-1400, 0]]], roads=[[[-900, 0], [1400, 0]]])
        self.assertGreaterEqual(at(found["zones"], -1100, 0), navigation.HIKE_OUT)

    def test_a_road_beside_the_lift_is_a_way_home(self):
        height = 1000 - 0.35 * np.minimum(X, 500.0)
        lift = [[[900, 0], [0, 0]]]
        self.assertNotEqual(at(navigate(height, lifts=lift)["zones"], 300, 0), navigation.CLEAR)
        road = [[500, 0], [900, 0]]
        self.assertEqual(at(navigate(height, lifts=lift, roads=[road])["zones"], 300, 0), navigation.CLEAR)

    def test_the_cut_back_line_is_drawn_before_the_trap_and_not_in_it(self):
        found = navigate(valley(X, Z))
        spots = [p for line in found["cutback"] for p in points(line)]
        self.assertTrue(all(at(found["zones"], *p) < navigation.HIKE_OUT for p in spots))

    def test_a_cut_back_line_breaks_at_a_small_pit_in_its_path(self):
        zones = np.full(X.shape, navigation.CLEAR, "u1")
        zones[X < 0] = navigation.HIKE_OUT
        zones[(X >= 10) & (X <= 50) & (np.abs(Z) <= 30)] = navigation.NO_WAY_OUT
        grid = navigation.Grid(SIZE, SPACING)
        lines = navigation.cutback(zones, np.zeros(X.shape, bool), grid)
        spots = np.array([p for line in lines for p in points(line)])
        self.assertTrue(np.any(spots[:, 1] < -100) and np.any(spots[:, 1] > 100))
        self.assertTrue(np.all(zones[grid.cells(spots)] < navigation.HIKE_OUT))

    def test_a_ledge_in_a_cliff_does_not_turn_the_cliff_into_a_trap(self):
        """The steepness layer marks cliffs. A cut-back line around one would only hide the real ones."""
        flags = np.zeros(X.shape, "u1")
        flags[(np.abs(X - 500) < 155) & (np.abs(Z) < 55)] = 8
        flags[(np.abs(X - 500) < 15) & (np.abs(Z) < 15)] = 0
        found = navigate(valley(X, Z), flags=flags)
        self.assertGreaterEqual(at(found["zones"], 500, 0), navigation.HIKE_OUT)
        self.assertEqual(at(found["zones"], 600, 40), navigation.CLEAR)
        self.assertFalse([p for line in found["cutback"] for p in points(line) if p[0] > 200][:3])

    def test_a_line_warns_of_the_steepest_ground_beside_it(self):
        # A step of 41 degrees, too short for the search to notice between its cells.
        height = valley(X, Z) - 9 * (X > 500)
        slope = np.rad2deg(np.arctan(np.hypot(*np.gradient(height, SPACING))))
        for line in navigate(height, np.full(X.shape, GLADED))["corridors"]:
            steepest = max(at(slope, *p) for p in points(line["path"]))
            self.assertGreaterEqual(line["steepest"], steepest)


class Glide(unittest.TestCase):
    def bench(self, width, **more):
        """The slope below the lift levels off for `width` meters, then drops to a second base."""
        x = X + 1000
        flat = np.clip(x - 800, 0, width)
        return navigate(2000 - 0.35 * (x - flat), lifts=[[[1300, 0], [-1000, 0]]], **more)

    def test_speed_carries_across_a_short_flat(self):
        self.assertEqual(at(self.bench(60)["zones"], -500, 0), navigation.CLEAR)

    def test_a_long_flat_is_a_trap(self):
        self.assertNotEqual(at(self.bench(500)["zones"], -500, 0), navigation.CLEAR)

    def test_a_groomed_run_can_cross_a_long_flat(self):
        run = [[-900, 0], [1300, 0]]
        self.assertEqual(at(self.bench(500, runs=[run])["zones"], -500, 0), navigation.CLEAR)

    def test_dense_woods_stop_a_glide_that_open_snow_allows(self):
        height = 1000 - 0.35 * np.clip(X, -1500, -800) - 0.052 * np.maximum(X, -800)
        lift = [[[1300, 0], [-1400, 0]]]
        open_snow = navigate(height, lifts=lift)
        dense = navigate(height, np.full(height.shape, DENSE), lifts=lift)
        self.assertEqual(at(open_snow["zones"], -1000, 500), navigation.CLEAR)
        self.assertNotEqual(at(dense["zones"], -1000, 500), navigation.CLEAR)

    def test_a_cliff_band_cannot_be_skied(self):
        flags = np.zeros(X.shape, "u1")
        flags[:, SIZE // 2 + 40:SIZE // 2 + 43] = 8
        found = navigate(valley(X, Z), flags=flags)
        self.assertNotEqual(at(found["zones"], 200, 0), navigation.CLEAR)


class Corridors(unittest.TestCase):
    def forest(self, **more):
        """Dense woods with one open lane that starts at z = 300."""
        cover = np.full(X.shape, DENSE)
        cover[np.abs(Z - 300) < 45] = OPEN
        return navigate(valley(X, Z), cover, **more)

    def test_the_best_line_follows_the_open_lane(self):
        best = self.forest()["corridors"][0]
        lane = [abs(z - 300) < 60 for x, z in points(best["path"]) if 250 < x < 750]
        self.assertGreater(sum(lane) / len(lane), 0.9)

    def test_lines_descend_to_a_way_back_and_never_enter_a_trap(self):
        height = valley(X, Z)
        found = navigate(height, np.full(X.shape, GLADED))
        self.assertTrue(found["corridors"])
        for line in found["corridors"]:
            heights = [at(height, *p) for p in points(line["path"])]
            self.assertGreater(heights[0] - heights[-1], 100)
            self.assertLess(max(b - a for a, b in zip(heights, heights[1:])), 4)
            zones = {int(at(found["zones"], *p)) for p in points(line["path"])}
            self.assertLessEqual(zones, {navigation.CLEAR, navigation.HIKE_IN})

    def test_lines_avoid_excluded_land_even_in_an_open_lane(self):
        parcel = [[420, 210], [580, 210], [580, 390], [420, 390], [420, 210]]
        found = self.forest(exclusions=[parcel])
        self.assertTrue(found["corridors"])
        for line in found["corridors"]:
            self.assertFalse(any(420 <= x <= 580 and 210 <= z <= 390 for x, z in points(line["path"])))

    def test_lines_go_around_cliffs(self):
        flags = np.zeros(X.shape, "u1")
        flags[(np.abs(X - 500) < 25) & (np.abs(Z - 300) < 60)] = 8
        found = self.forest(flags=flags)
        self.assertTrue(found["corridors"])
        for line in found["corridors"]:
            self.assertFalse(any(at(flags, *p) for p in points(line["path"])))

    def test_lines_cross_a_brook_at_most_once_and_stay_off_mapped_runs(self):
        brook = [[100, 300], [900, 300]]
        found = self.forest(streams=[brook], runs=[[[0, 0], [1000, 0]]])
        self.assertTrue(found["corridors"])
        for line in found["corridors"]:
            wet = [110 < x < 890 and abs(z - 300) < 12 for x, z in points(line["path"])]
            self.assertLess(sum(wet) * 5, 60)
            self.assertTrue(all(abs(z) > 15 for _, z in points(line["path"])[:-12]))

    def test_lines_keep_apart(self):
        found = navigate(valley(X, Z), np.full(X.shape, GLADED))
        lines = [np.array(points(c["path"])) for c in found["corridors"]]
        self.assertGreater(len(lines), 2)
        for i, a in enumerate(lines):
            for b in lines[:i]:
                gap = np.hypot(*(a[:, None] - b[None]).transpose(2, 0, 1)).min(1)
                # Lines may meet at the end, where both reach the way back.
                self.assertLess((gap < 40).mean(), 0.25)

    def test_a_small_rise_on_the_way_home_does_not_hide_a_line(self):
        # A knoll of 2 m runs along the whole slope, above the lift base.
        height = valley(X, Z) + 2 * np.exp(-((X - 880) / 12) ** 2) + 0.33 * np.clip(X - 840, 0, 60)
        self.assertTrue(navigate(height, np.full(X.shape, GLADED))["corridors"])

    def test_lines_go_down_and_do_not_traverse(self):
        height, steepest = valley(X, Z), math.hypot(0.35, 0.08)
        for line in navigate(height, np.full(X.shape, GLADED))["corridors"]:
            across = sum(math.dist(a, b) for a, b in zip(line["path"], line["path"][1:]))
            self.assertGreater(line["drop"], 0.85 * steepest * across)

    def test_a_line_may_end_on_gentle_ground_that_has_a_way_back(self):
        """The slope runs out 600 m short of the lift, on ground that still glides."""
        height = 1000 - 0.35 * np.minimum(X, 300) - 0.06 * np.maximum(X - 300, 0) + 0.02 * np.abs(Z)
        found = navigate(height, np.full(X.shape, OPEN))
        self.assertGreater(len(found["corridors"]), 3)
        self.assertTrue(all(line["path"][-1][0] < 700 for line in found["corridors"] if abs(line["path"][0][1]) > 400))

    def test_a_line_runs_the_whole_slope_beside_a_run(self):
        """The nearest way home is a few steps to the side, and still not the point of the line."""
        run = [[0, 0], [500, 200], [1000, 0]]
        lines = navigate(valley(X, Z), np.full(X.shape, GLADED), runs=[run])["corridors"]
        self.assertGreater(max(line["drop"] for line in lines), 200)

    def test_flat_and_extreme_ground_gets_no_line(self):
        for grade in (0.1, 1.2):
            found = navigate(3000 - grade * X, lifts=[[[1400, 0], [-1400, 0]]])
            self.assertEqual(found["corridors"], [], grade)


class Trees(unittest.TestCase):
    def classes(self, meters):
        heights = np.zeros((240, 240), "u1")
        heights[meters(*np.indices(heights.shape))] = 14
        return navigation.classify(navigation.tree_cover(heights, 8))

    def test_open_snow_spaced_trees_and_closed_forest(self):
        self.assertTrue((self.classes(lambda r, c: r < 0) == navigation.OPEN).all())
        spaced = self.classes(lambda r, c: (r % 8 < 5) & (c % 8 < 6))
        self.assertTrue((spaced == navigation.GLADED).all())
        self.assertTrue((self.classes(lambda r, c: r >= 0) == navigation.DENSE).all())

    def test_a_low_thicket_is_dense_and_not_open(self):
        brush = np.full((240, 240), 3, "u1")
        self.assertTrue((navigation.classify(navigation.tree_cover(brush, 8)) == navigation.DENSE).all())


if __name__ == "__main__":
    unittest.main()

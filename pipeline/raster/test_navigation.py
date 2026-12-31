import math
import unittest
from unittest import mock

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


def away(point, paths):
    """Meters from a point to the nearest of some lines."""
    return min(math.dist(point, p) for path in paths for p in points(path, 1))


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
        """Dense woods with one open lane that starts on the ridge at z = 300."""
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

    def test_lift_access_only_keeps_ski_lines_out_of_hike_in_cells(self):
        found = navigate(valley(X, Z), np.full(X.shape, GLADED), liftAccessOnly=True)
        self.assertTrue(found["corridors"])
        self.assertIn(navigation.HIKE_IN, found["zones"])
        for line in found["corridors"]:
            cells = navigation.Grid(SIZE, SPACING).crossed(line["path"])
            self.assertTrue(np.all(found["zones"][cells] == navigation.CLEAR))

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
            # Only its first and last steps may touch the run.
            self.assertTrue(all(abs(z) > 15 for _, z in points(line["path"])[12:-12]))

    def test_lines_keep_apart_or_share_one_trunk(self):
        found = navigate(valley(X, Z), np.full(X.shape, GLADED))
        lines = [np.array(points(c["path"])) for c in found["corridors"]]
        self.assertGreater(len(lines), 2)
        for i, a in enumerate(lines):
            for b in lines[:i]:
                gap = np.hypot(*(a[:, None] - b[None]).transpose(2, 0, 1)).min(1)
                # Side by side but not together, two lines read as one smudge.
                self.assertLess(((gap > 6) & (gap < 40)).mean(), 0.2)

    def test_a_small_rise_on_the_way_home_does_not_hide_a_line(self):
        # A knoll of 2 m runs along the whole slope, above the lift base.
        height = valley(X, Z) + 2 * np.exp(-((X - 880) / 12) ** 2) + 0.33 * np.clip(X - 840, 0, 60)
        self.assertTrue(navigate(height, np.full(X.shape, GLADED))["corridors"])

    def test_lines_go_down_and_do_not_traverse(self):
        height, steepest = valley(X, Z), math.hypot(0.35, 0.08)
        for line in navigate(height, np.full(X.shape, GLADED))["corridors"]:
            # Beyond, the only way to the lift is along the floor of the valley.
            slope = [p for p in line["path"] if p[0] < 900]
            across = sum(math.dist(a, b) for a, b in zip(slope, slope[1:]))
            self.assertGreater(at(height, *slope[0]) - at(height, *slope[-1]), 0.85 * steepest * across)

    def test_a_long_gentle_way_out_is_drawn_all_the_way_to_the_lift(self):
        """The slope runs out 700 m short of the lift, on ground that still glides."""
        height = 1000 - 0.35 * np.clip(X, 0, 300) - 0.06 * np.maximum(X - 300, 0) + 0.02 * np.abs(Z) + 0.35 * np.minimum(X, 0)
        found = navigate(height, np.full(X.shape, OPEN))
        self.assertTrue(found["corridors"])
        for line in found["corridors"]:
            self.assertLessEqual(math.dist(line["path"][-1], LIFT[0]), 1, line["path"][-1])

    def test_a_line_runs_the_whole_slope_beside_a_run(self):
        """The nearest way home is a few steps to the side, and still not the point of the line."""
        run = [[0, 0], [500, 200], [1000, 0]]
        lines = navigate(valley(X, Z), np.full(X.shape, GLADED), runs=[run])["corridors"]
        self.assertGreater(max(line["drop"] for line in lines), 200)

    def test_flat_and_extreme_ground_gets_no_line(self):
        for grade in (0.1, 1.2):
            found = navigate(3000 - grade * X, lifts=[[[1400, 0], [-1400, 0]]])
            self.assertEqual(found["corridors"], [], grade)


class Anchors(unittest.TestCase):
    """Every line starts where a skier can really be, and ends on a way home."""

    RUN = [[0, 0], [300, 500], [700, 500], [1000, 0]]

    def test_a_line_that_a_glide_reaches_starts_at_a_lift_or_on_a_run(self):
        found = navigate(valley(X, Z), np.full(X.shape, GLADED), runs=[self.RUN])
        beside = [line for line in found["corridors"] if not line["hike"]]
        self.assertTrue(beside)
        for line in beside:
            top = line["path"][0]
            self.assertLessEqual(min(math.dist(top, LIFT[1]), away(top, [self.RUN])), 1.5, top)

    def test_every_line_ends_on_a_run_or_at_the_lift_base(self):
        found = navigate(valley(X, Z), np.full(X.shape, GLADED), runs=[self.RUN])
        self.assertTrue(found["corridors"])
        for line in found["corridors"]:
            end = line["path"][-1]
            self.assertLessEqual(min(math.dist(end, LIFT[0]), away(end, [self.RUN])), 1.5, end)

    def test_a_road_near_the_lift_is_a_way_home_but_not_a_start(self):
        low, high = [[600, -900], [650, 0], [650, 900], [1000, 0]], [[60, 60], [200, 700]]
        found = navigate(valley(X, Z), np.full(X.shape, GLADED), roads=[low])
        self.assertTrue(any(away(line["path"][-1], [low]) <= 1.5 for line in found["corridors"]))
        for name in "roads", "runs":
            lines = navigate(valley(X, Z), np.full(X.shape, GLADED), **{name: [high]})["corridors"]
            starts = [line["path"][0] for line in lines if away(line["path"][0], [high]) <= 1.5]
            self.assertEqual(bool(starts), name == "runs", starts)

    def test_a_hike_starts_on_the_crest_and_not_partway_down(self):
        hikes = [c for c in navigate(valley(X, Z), np.full(X.shape, GLADED))["corridors"] if c["hike"]]
        self.assertTrue(hikes)
        for line in hikes:
            self.assertLessEqual(abs(line["path"][0][0]), 40, line["path"][0])

    def test_an_even_slope_or_a_small_bump_is_no_place_to_hike_to(self):
        """The slope goes on above the lift, without a top that anybody would climb to."""
        slope = 2000 - 0.4 * X + 0.05 * np.abs(Z)
        bump = 5 * np.exp(-((X + 500) ** 2 + Z ** 2) / 40 ** 2)
        for height in (slope, slope + bump):
            found = navigate(height, np.full(X.shape, GLADED))
            self.assertEqual(at(found["zones"], -500, 300), navigation.HIKE_IN)
            self.assertFalse([c["path"][0] for c in found["corridors"] if c["hike"]])

    def test_a_mapped_gate_is_a_place_to_start(self):
        # Only a lane below the gate can be skied, and no run touches it.
        cover = np.full(X.shape, DENSE)
        cover[(np.abs(Z - 150) < 45) & (X > 120)] = OPEN
        gate = [150, 150]
        starts = [c["path"][0] for c in navigate(valley(X, Z), cover, gates=[gate])["corridors"]]
        self.assertTrue(any(math.dist(p, gate) <= 1.5 for p in starts), starts)
        # A gate that takes a climb is not a place that a line can start from without one.
        above = [200, 900]
        found = navigate(valley(X, Z), np.full(X.shape, GLADED), gates=[above])
        self.assertEqual(at(found["zones"], *above), navigation.HIKE_IN)
        self.assertFalse([c["path"][0] for c in found["corridors"] if math.dist(c["path"][0], above) <= 1.5])

    def test_the_last_steps_onto_a_run_stay_off_cliffs_buildings_and_closed_land(self):
        """Something lies beside the run, right where the lines would turn onto it."""
        height = 1000 - 0.35 * np.abs(np.minimum(X, 1000)) + 0.35 * np.maximum(X - 1000, 0) + 0.03 * np.abs(Z - 450)
        cover, run = np.full(X.shape, GLADED), [[1000, 900], [1000, 0]]
        strip = [[970, 300], [988, 300], [988, 600], [970, 600], [970, 300]]
        flags = np.zeros(X.shape, "u1")
        flags[(X >= 970) & (X <= 988) & (Z >= 300) & (Z <= 600)] = 8

        def crossing(**change):
            found = navigate(height, cover, runs=[run], **change)["corridors"]
            self.assertTrue(found)
            return [p for c in found for p in points(c["path"], 2) if 970 <= p[0] <= 988 and 300 <= p[1] <= 600]

        self.assertTrue(crossing())
        for change in dict(flags=flags), dict(exclusions=[strip]), dict(buildings=[strip]):
            self.assertFalse(crossing(**change), list(change))

    def test_a_run_that_no_lift_leads_to_is_no_start(self):
        """It lies on ground that needs a climb, but a skier could glide home from it."""
        lonely = [[60, 900], [400, 1100]]
        found = navigate(valley(X, Z), np.full(X.shape, GLADED), runs=[self.RUN, lonely])
        self.assertTrue(found["corridors"])
        for line in found["corridors"]:
            if not line["hike"]:
                self.assertGreater(away(line["path"][0], [lonely]), 30, line["path"][0])

    def test_a_run_that_is_out_of_service_is_no_start_no_way_home_and_no_way_across(self):
        shut = [[200, 80], [200, 1200]]
        runs = [self.RUN, shut]
        cover = np.full(X.shape, GLADED)
        crosses = lambda found: [c for c in found["corridors"] for path in (c["path"], c["approach"])
                                 if path is not None and min(away(p, [shut]) for p in points(path)) < 20]
        self.assertTrue(crosses(navigate(valley(X, Z), cover, runs=runs)))
        found = navigate(valley(X, Z), cover, runs=runs, closed=[shut])
        self.assertTrue(found["corridors"])
        self.assertFalse([c["path"] for c in crosses(found)])

    def test_a_hike_comes_with_a_way_up_from_the_lift(self):
        flags = np.zeros(X.shape, "u1")
        flags[(np.abs(X) < 60) & (np.abs(Z - 250) < 25)] = 8  # across the ridge, on the direct way
        found = navigate(valley(X, Z), np.full(X.shape, GLADED), flags=flags)
        far = [c for c in found["corridors"] if c["hike"] and c["path"][0][1] > 300]
        self.assertTrue(far)
        for line in found["corridors"]:
            if not line["hike"]:
                self.assertIsNone(line["approach"])
                continue
            self.assertLessEqual(math.dist(line["approach"][0], LIFT[1]), 1.5)
            self.assertEqual(list(line["approach"][-1]), list(line["path"][0]))
            self.assertFalse(any(at(flags, *p) for p in points(line["approach"], 2)))

    def test_a_way_up_avoids_slopes_that_avalanche_and_says_how_steep_it_is(self):
        # The crest itself is a steep fin past z = 200, with a gentle bench beside it.
        height = valley(X, Z) + 30 * np.exp(-(X / 25) ** 2) * (np.abs(Z) > 200) * (np.abs(Z) < 600)
        slope = np.rad2deg(np.arctan(np.hypot(*np.gradient(height, SPACING))))
        hikes = [c for c in navigate(height, np.full(X.shape, GLADED))["corridors"] if c["hike"]]
        self.assertTrue(hikes)
        for line in hikes:
            # Rounded to cells as the map does.
            steepest = slope[navigation.Grid(SIZE, SPACING).cells(points(line["approach"], 2))].max()
            self.assertLessEqual(steepest, 36)
            self.assertGreaterEqual(line["climb"], int(steepest))

    def test_nobody_is_sent_up_a_steep_band(self):
        """Past z = 200 the ridge steps up at 40 degrees, all the way across. It can be skied, but not climbed."""
        height = valley(X, Z) + 0.68 * np.clip(np.abs(Z) - 200, 0, 60)
        found = navigate(height, np.full(X.shape, GLADED))
        self.assertTrue(found["corridors"])
        self.assertEqual(at(found["zones"], 100, 500), navigation.HIKE_IN)
        self.assertFalse([c["path"][0] for c in found["corridors"] if abs(c["path"][0][1]) > 200])

    def test_a_way_up_stays_out_of_closed_land_and_traps(self):
        parcel = [[-60, 200], [120, 200], [120, 300], [-60, 300], [-60, 200]]
        found = navigate(valley(X, Z), np.full(X.shape, GLADED), exclusions=[parcel])
        ways = [c["approach"] for c in found["corridors"] if c["hike"]]
        self.assertTrue(ways)
        for way in ways:
            for x, z in points(way, 2):
                self.assertFalse(-60 <= x <= 120 and 200 <= z <= 300, (x, z))
                self.assertLess(at(found["zones"], x, z), navigation.HIKE_OUT)


class Choice(unittest.TestCase):
    """Few lines, each worth its place on the map."""

    HOME = [[1000, 900], [1000, 0]]

    def fork(self):
        """Two open lanes from the ridge that meet halfway down in dense woods."""
        cover = np.full(X.shape, DENSE)
        for z in (200, 700):
            cover[(np.abs(Z - (z + (450 - z) * np.clip(X / 450, 0, 1))) < 40) & (X < 520)] = OPEN
        cover[(np.abs(Z - 450) < 40) & (X > 440)] = OPEN
        height = 1000 - 0.35 * np.abs(np.minimum(X, 1000)) + 0.35 * np.maximum(X - 1000, 0) + 0.03 * np.abs(Z - 450)
        return navigate(height, cover, runs=[self.HOME])["corridors"]

    def test_two_lines_merge_into_one_way_down(self):
        lines = [c["path"] for c in self.fork()]
        tops = [min((200, 700), key=lambda z: abs(z - path[0][1])) for path in lines]
        self.assertEqual(sorted(set(tops)), [200, 700])
        a, b = (next(p for p, top in zip(lines, tops) if top == z) for z in (200, 700))
        self.assertEqual(list(a[-1]), list(b[-1]))
        trunk = [p for p in points(a) if p[0] > 620]
        self.assertGreater(len(trunk), 50)
        # The same line on the map, and not a second one beside it.
        self.assertLess(max(away(p, [b]) for p in trunk), 1.5)

    def test_a_shared_way_down_does_not_count_as_a_line_of_its_own(self):
        """Every line adds a descent that no other line has."""
        lines = [c["path"] for c in self.fork()]
        height = lambda p: 1000 - 0.35 * abs(p[0])
        for i, line in enumerate(lines):
            others = [p for j, p in enumerate(lines) if j != i]
            own = [p for p in points(line, 10) if away(p, others) > 30] if others else points(line, 10)
            self.assertGreater(max(map(height, own)) - min(map(height, own)), 60)

    def hill(self, *more):
        """A ridge of 140 m with a road along its foot, below a slope of 1,100 m."""
        height = np.where(X < -600, 140 - 0.35 * np.abs(X + 1000), 0.8 * np.maximum(X, 0)) + 200
        foot = [[-600, -1000], [-600, 1000]]
        return navigate(height, np.full(X.shape, GLADED), lifts=[[[-600, 0], [-1000, 0]], *more],
                        runs=[foot])["corridors"]

    def test_the_least_descent_grows_with_the_mountain(self):
        self.assertTrue(self.hill())
        self.assertEqual(self.hill([[0, 0], [1400, 0]]), [])

    def test_a_short_pitch_before_a_long_flat_is_no_line(self):
        height = 1000 - 0.35 * np.clip(X, -1500, 340) - 0.045 * np.maximum(X - 340, 0) + 0.02 * np.abs(Z)
        height = np.where(X < 0, 1000 + 0.35 * X + 0.02 * np.abs(Z), height)
        lift = [[[1400, 0], [0, 0]]]
        self.assertEqual(navigate(height, np.full(X.shape, OPEN), lifts=lift)["corridors"], [])

    def test_lines_that_branch_and_merge_match_what_the_map_draws(self):
        """However much they share, each keeps its own top, foot and drop."""
        ridge = valley(X, Z)
        lumps = 6 * np.sin(X / 90) * np.sin(Z / 130)
        cover = 0.5 + 0.5 * np.sin(X / 70 + Z / 110) * np.sin(Z / 60)
        for height in (ridge + lumps, ridge - lumps):
            for line in navigate(height, np.clip(cover, 0, 1))["corridors"]:
                fall = at(height, *line["path"][0]) - at(height, *line["path"][-1])
                self.assertAlmostEqual(fall, line["drop"], delta=6)
                if line["hike"]:
                    self.assertEqual(list(line["approach"][-1]), list(line["path"][0]))

    def test_no_line_begins_partway_along_another_on_a_ridge_with_two_knobs(self):
        """A line can run over a second knob, which is also a place to hike to."""
        height = valley(X, Z) + 15 * np.cos(X / 200) * np.sin(Z / 130)
        lines = [c["path"] for c in navigate(height, np.full(X.shape, GLADED))["corridors"]]
        self.assertGreater(len(lines), 1)
        for i, line in enumerate(lines):
            for other in lines[:i] + lines[i + 1:]:
                if away(line[0], [other]) <= 1.5:
                    self.assertEqual(list(line[0]), list(other[0]))

    def test_no_line_ends_where_another_begins_between_winding_runs(self):
        """A run can be the end of one line and the start of the next. Short lines on a busy hill find such places."""
        rng = np.random.default_rng(90)
        height = valley(X, Z) + 8 * np.sin(X / rng.uniform(60, 200)) * np.sin(Z / rng.uniform(60, 200))
        runs = [np.c_[np.linspace(20, 1000, 12), np.linspace(rng.uniform(-900, 900), 0, 12)
                      + np.r_[0, rng.uniform(-120, 120, 10), 0]].tolist() for _ in range(3)]
        with mock.patch.multiple(navigation, LEAST_DROP=(0.02, 15, 15), APART=20, MOST_LINES=60):
            lines = [c["path"] for c in navigate(height, np.full(X.shape, GLADED), runs=runs)["corridors"]]
        self.assertGreater(len(lines), 1)
        tops = {tuple(line[0]) for line in lines}
        self.assertFalse(tops & {tuple(line[-1]) for line in lines})

    def test_even_a_wide_open_mountain_gets_a_short_list(self):
        found = navigate(valley(X, Z) + 0.2 * np.minimum(X, 0), np.full(X.shape, OPEN))
        self.assertTrue(2 <= len(found["corridors"]) <= 18, len(found["corridors"]))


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

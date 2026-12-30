import unittest

import numpy as np
from rasterio.transform import from_bounds

import terrain


class Hazards(unittest.TestCase):
    def test_slope_in_degrees_on_2m_cells(self):
        plane = np.tile(np.arange(10) * 2.0, (8, 1))
        self.assertTrue(np.allclose(terrain.pitch(plane), 45))

    def test_cliff_across_gentle_terrain(self):
        dem = np.full((12, 12), 100.0)
        dem[:, 6:] += 8
        cliffs = terrain.cliff_bands(dem)
        self.assertTrue(cliffs[:, 5:7].all())
        self.assertFalse(cliffs[:, :5].any() or cliffs[:, 7:].any())

    def test_small_cliffs_need_24_square_meters(self):
        dem = np.zeros((3, 10))
        dem[:, 5:] = 8
        self.assertFalse(terrain.cliff_bands(dem[:2]).any())
        self.assertTrue(terrain.cliff_bands(dem)[:, 4:6].all())

    def test_spikes_and_low_scarps_are_not_cliffs(self):
        dem = np.zeros((12, 12))
        dem[2, 2] = 12
        dem[:, 7:] = 3
        self.assertFalse(terrain.cliff_bands(dem).any())

    def test_a_convex_lip_is_a_rollover_and_a_runout_is_not(self):
        x = np.arange(-15, 16) * 10.0
        lip = np.tile(1000 - 0.65 * x - 0.008 * x * x, (31, 1))
        runout = np.tile(1000 - 0.65 * x + 0.008 * x * x, (31, 1))
        self.assertTrue(terrain.rollovers(lip, 10)[15, 15])
        self.assertFalse(terrain.rollovers(runout, 10)[15, 15])

    def test_a_steep_ramp_is_not_a_cliff(self):
        ramp = np.tile(np.arange(20) * 2.0 * np.tan(np.radians(46)), (20, 1))
        self.assertFalse(terrain.cliff_bands(ramp).any())

    def test_gentle_rolls_are_not_rollovers(self):
        x = np.arange(-15, 16) * 10.0
        roll = np.tile(1000 - 0.3 * x - 0.008 * x * x, (31, 1))
        self.assertFalse(terrain.rollovers(roll, 10)[15, 15])

    def test_an_even_slope_has_no_rollover(self):
        x = np.arange(31) * 10.0
        self.assertFalse(terrain.rollovers(np.tile(x * np.tan(np.radians(40)), (31, 1)), 10).any())


class Canopy(unittest.TestCase):
    def test_forest_density_classes(self):
        meters = np.repeat([[0.0, 6.0, 15.0]], 30, 0).repeat(30, 1)
        classes = terrain.classify(meters)
        self.assertEqual([classes[15, c] for c in (15, 45, 75)], [0, 1, 2])


class FalsePits(unittest.TestCase):
    """Lidar under dense trees can hold narrow holes tens of meters deep."""

    def setUp(self):
        x, y = np.meshgrid(np.arange(200) * 2.0, np.arange(200) * 2.0)
        self.slope = (1000 - 0.5 * y).astype("f4")
        self.far = np.hypot(x - 200, y - 200)

    def test_a_narrow_deep_hole_in_a_slope_becomes_a_gap(self):
        hole = np.where(self.far < 16, self.slope - 40, self.slope)
        found = terrain.without_pits(hole)
        self.assertTrue(np.isnan(found[self.far < 16]).all())
        away = self.far > 60
        self.assertTrue(np.array_equal(found[away], self.slope[away]))

    def test_two_holes_side_by_side_both_become_gaps(self):
        x, y = np.meshgrid(np.arange(200) * 2.0, np.arange(200) * 2.0)
        holes = [np.hypot(x - center, y - 200) < 16 for center in (180, 216)]
        found = terrain.without_pits(np.where(holes[0] | holes[1], self.slope - 40, self.slope))
        for hole in holes:
            self.assertTrue(np.isnan(found[hole]).all())

    def test_a_ravine_a_wide_quarry_and_a_shallow_dip_are_ground(self):
        ravine = self.slope.copy()
        ravine[60:, 95:105] -= 30
        quarry = np.where(self.far < 100, self.slope - 40, self.slope)
        dip = np.where(self.far < 16, self.slope - 8, self.slope)
        for ground in (ravine, quarry, dip):
            self.assertTrue(np.array_equal(terrain.without_pits(ground), ground))

    def test_a_gap_in_the_survey_stays_a_gap_and_spoils_nothing(self):
        torn = self.slope.copy()
        torn[50:70, 50:70] = np.nan
        self.assertTrue(np.array_equal(terrain.without_pits(torn), torn, equal_nan=True))


class Projection(unittest.TestCase):
    grid = from_bounds(600000, 5100000, 600144, 5100144, 48, 48)
    crs = "EPSG:26910"
    shape = (48, 48)

    def test_ned_fills_only_gaps_and_skips_bad_pixels_near_voids(self):
        sheet = np.full((48, 48), 1650.0, "f4")
        sheet[:, :5] = np.nan
        sheet[:, 5:7] = 1200.0
        ground = np.full_like(sheet, np.nan)
        ground[18, 19] = 1653.0
        terrain.fill_ned(ground, sheet, self.grid, "EPSG:26910", self)
        self.assertTrue(np.isnan(ground[:, :7]).all())
        self.assertEqual(ground[18, 19], 1653)
        self.assertEqual(ground[18, 20], 1650)

    def test_the_horizon_prefers_the_national_model_and_fills_its_gaps(self):
        national = np.full((48, 48), 2000.0, "f4")
        national[:, 24:] = np.nan
        world = np.full((48, 48), 1900.0, "f4")
        far = terrain.horizon([(national, self.grid, self.crs), (world, self.grid, self.crs)],
                              self.grid, self.crs, self.shape)
        self.assertEqual(far[24, 5], 2000)
        self.assertEqual(far[24, 40], 1900)
        self.assertTrue(np.isfinite(far).all())

    def test_zones_for_vermont_maine_and_new_zealand(self):
        self.assertEqual(terrain.utm(-72.8, 43.6), "EPSG:26918")
        self.assertEqual(terrain.utm(-70.3, 45.0), "EPSG:26919")
        self.assertEqual(terrain.utm(170.2, -43.6), "EPSG:32759")

    def test_undeclared_nodata_is_removed(self):
        block = np.ma.masked_array([[-999999.0, 500.0, -3.4e38]], mask=False)
        self.assertEqual(np.isnan(terrain.clean(block)).tolist(), [[True, False, True]])

    def test_a_sheet_outline_removes_false_zeros_and_the_blended_edge(self):
        west = dict(type="Polygon", coordinates=[[[0, 0], [50, 0], [50, 100], [0, 100], [0, 0]]])
        found = terrain.within(np.ones((100, 100), "f4"), west, from_bounds(0, 0, 100, 100, 100, 100), "EPSG:4326")
        kept = np.isfinite(found)
        self.assertTrue(kept[:, :47].all())
        # Resampling mixes the zeros into the last cells before the outline.
        self.assertFalse(kept[:, 48:].any())


class Heights(unittest.TestCase):
    def test_a_survey_in_feet_becomes_meters_before_impossible_heights_are_dropped(self):
        feet = np.ma.masked_array([[10000.0, 3000.0, -999999.0, 3000.0]], mask=[[0, 0, 0, 1]])
        meters = terrain.clean(feet, "feet")
        self.assertTrue(np.allclose(meters[0, :2], [3048.006, 914.402], atol=1e-3))
        self.assertTrue(np.isnan(meters[0, 2:]).all())

    def test_a_survey_in_meters_keeps_its_heights(self):
        self.assertEqual(terrain.clean(np.ma.masked_array([[914.5]]))[0, 0], 914.5)


if __name__ == "__main__":
    unittest.main()

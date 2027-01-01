import unittest

import numpy as np
from rasterio.warp import Resampling

import detail
import terrain


class Detail(unittest.TestCase):
    def setUp(self):
        self.frame = terrain.Frame(
            dict(origin=[44.0, -72.0], metersPerDegree=[111112.0, 80210.0], radius=600, spacing=10), cell=1)
        rows, columns = np.mgrid[:self.frame.shape[0], :self.frame.shape[1]]
        # Ground that climbs 0.1 m per meter to the east and 0.2 m to the south.
        self.ground = (1000 + 0.1 * columns + 0.2 * rows).astype("f4")

    def test_a_tile_keeps_the_slope_and_a_node_beyond_each_edge(self):
        tile = detail.cut(self.frame, self.ground, 0, 1)
        self.assertEqual(tile.shape, (detail.SIDE, detail.SIDE))
        east = np.diff(tile[200, 20:-20]).mean()
        south = np.diff(tile[20:-20, 200]).mean()
        self.assertAlmostEqual(east, 0.1, delta=0.01)
        self.assertAlmostEqual(south, 0.2, delta=0.01)

    def test_nodes_lie_where_the_elevation_grid_has_them(self):
        coarse = self.frame.render(self.ground, Resampling.bilinear)
        for i, j in ((0, 0), (1, 1)):
            # Both grids have a node every 10 m. The tile starts one node early.
            west, north = i * detail.TILE, j * detail.TILE
            rows, columns = (range(-start % 10, detail.TILE, 10) for start in (north, west))
            tile = detail.cut(self.frame, self.ground, i, j)
            for r in rows:
                for c in columns:
                    self.assertAlmostEqual(float(tile[r + 1, c + 1]), float(coarse[(north + r) // 10, (west + c) // 10]),
                                           delta=0.05)

    def test_neighbors_share_their_edge(self):
        west, east = (detail.cut(self.frame, self.ground, i, 0) for i in (0, 1))
        self.assertTrue(np.allclose(west[:, -2:], east[:, :2], atol=0.01))

    def test_small_bumps_survive(self):
        columns = np.arange(self.frame.shape[1])
        moguls = self.ground + np.sin(columns * 2 * np.pi / 6).astype("f4")
        tile = detail.cut(self.frame, moguls, 0, 0) - detail.cut(self.frame, self.ground, 0, 0)
        self.assertGreater(np.ptp(tile[300, 100:200]), 1.6)

    def test_holes_in_a_survey_show(self):
        ground = self.ground.copy()
        ground[: ground.shape[0] // 2] = np.nan
        share = detail.measured(self.frame, ground, 0, 0)
        self.assertLess(share, 0.95)
        self.assertEqual(detail.measured(self.frame, self.ground, 0, 0), 1)

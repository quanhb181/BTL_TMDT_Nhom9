import unittest
from shapely.geometry import box, Polygon, MultiPolygon, LineString, MultiLineString, mapping
from market_roads import aggregate, GROUPS, EXCLUDED


def ward(code, g, area=2):
    return dict(geometry=mapping(g), properties=dict(ward_code=code, area_km2=area))


def line(g, group=GROUPS[0]):
    return dict(geometry=mapping(g), properties=dict(road_group=group))


class Roads(unittest.TestCase):
    wards = [ward('B', box(1, -1, 2, 1)), ward('A', box(0, -1, 1, 1))]

    def test_inside_outside_crossing(self):
        for x, y, a, b in [(0, .5, .5, 0), (0, 2, 1, 1), (3, 4, 0, 0)]:
            rows, report = aggregate(self.wards, [line(LineString([(x,0), (y,0)]))])
            self.assertAlmostEqual(rows['A']['road_length_km'], 111.319491*a, places=5)
            self.assertAlmostEqual(rows['B']['road_density_km_km2'], 111.319491*b/2, places=5)
            self.assertAlmostEqual(report['delta_km'], 0)

    def test_border_and_duplicates(self):
        g = LineString([(1, 0), (1, 1)])
        data = [line(g), line(g.reverse()), line(LineString([(1,.25),(1,.75)])),
                line(LineString([(1.000001,0),(1.000001,1)]))]
        rows, report = aggregate(self.wards, data)
        self.assertEqual((rows, report), aggregate(self.wards[::-1], data))
        for row in rows.values():
            self.assertAlmostEqual(row['road_length_km'], 110.57439, places=4)

    def test_hole_and_island(self):
        outer = box(0,-1,1,1)
        g = MultiPolygon([Polygon(outer.exterior,[box(.3,-.5,.7,.5).exterior]),box(2,-1,3,1)])
        roads = [line(MultiLineString([[(0,0),(1,0)],[(2,0),(3,0)]]))]
        rows, _ = aggregate([ward('A', g)], roads)
        self.assertAlmostEqual(rows['A']['road_length_km'], 111.319491*1.6, places=5)

    def test_excluded_unknown_invalid_and_area(self):
        road = LineString([(0,0),(1,0)])
        for area in [None, 0]:
            rows, report = aggregate([ward('A', box(0,-1,1,1), area)],
                                     [line(road, g) for g in EXCLUDED] + [line(road), line(LineString([(0,0),(0,0)]))])
            self.assertIsNone(rows['A']['road_density_km_km2'])
            self.assertEqual(report['invalid_roads'], 1)
            self.assertEqual(report['eligible'], 1)
            self.assertEqual(sum(report['excluded'].values()), 3)
        with self.assertRaises(ValueError):
            aggregate(self.wards, [line(road, 'unclassified_group')])


if __name__ == '__main__':
    unittest.main()

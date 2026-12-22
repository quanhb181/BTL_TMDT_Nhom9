import copy
import unittest

from shapely.geometry import Point, box
import thu_thap_du_lieu as t


class TestPOI(unittest.TestCase):
    def setUp(self):
        self.city = box(106, 20, 108, 21)
        self.codes = {"10001": ("A", box(106, 20, 107, 21)),
                      "10002": ("B", box(107, 20, 108, 21))}
        self.f = t.feature("node", 1, Point(106.5, 20.5), {
            "ma_xa": "10001", "ten_xa": "A", "longitude": 106.5, "latitude": 20.5,
            "ten": "Test", "loai": "school", "dia_chi": None})

    def check(self, *features):
        t.verify(features, self.city, {"Point"}, self.codes)

    def test_valid(self):
        self.check(self.f)

    def test_empty(self):
        with self.assertRaises(RuntimeError):
            self.check()

    def test_commune(self):
        for code, name, error in [(None, "A", "ma_xa"), ("00000", "A", "ma_xa"),
                                  ("10001", "B", "ten_xa"), ("10002", "B", "outside")]:
            with self.subTest(code=code, name=name):
                self.f["properties"].update(ma_xa=code, ten_xa=name)
                with self.assertRaisesRegex(RuntimeError, error):
                    self.check(self.f)

    def test_coordinate(self):
        self.assertFalse(t.valid_coord(float("nan"), 20))
        self.assertFalse(t.valid_coord(20, 106))
        self.f["properties"]["longitude"] = 106.6
        with self.assertRaises(RuntimeError):
            self.check(self.f)

    def test_geometry(self):
        for geom in (Point(), Point(105, 20), t.LineString([(106, 20)] * 2)):
            self.f["geometry"] = t.mapping(geom)
            with self.assertRaises(RuntimeError):
                self.check(self.f)

    def test_duplicate_id(self):
        with self.assertRaisesRegex(RuntimeError, "ID"):
            self.check(self.f, self.f)

    def test_nearby(self):
        other = copy.deepcopy(self.f)
        other["id"] = "node/2"
        other["geometry"] = t.mapping(Point(106.5001, 20.5))
        self.assertEqual(len(t.suspect_pairs([self.f, other])), 1)
        other["properties"]["loai"] = "cafe"
        self.assertFalse(t.suspect_pairs([self.f, other]))

    def test_distinct_platforms(self):
        a = self.f
        a["properties"].update(loai="platform", ref="1")
        b = copy.deepcopy(a)
        b["id"] = "node/2"
        b["properties"]["ref"] = "2;3"
        self.assertEqual(t.suspect_pairs([a, b])[0]["trang_thai"], "khac_ma_osm")
        b["properties"]["ref"] = "1;2"
        self.assertEqual(t.suspect_pairs([a, b])[0]["trang_thai"], "chua_xac_minh")

    def test_reviewed_tags(self):
        tags = {"craft": "handicraft"}
        self.assertEqual(t.poi_type(tags, "way/1594989187"), ("dich_vu", "handicraft"))
        self.assertIsNone(t.poi_type({"craft": "closed"}, "way/1594989187"))
        self.assertIsNone(t.poi_type(tags, "way/1"))

    def test_status(self):
        for key in ("healthcare", "shop", "historic"):
            for state in ("closed", "DISUSED", "vacant", "abandoned", "proposed"):
                self.assertIsNone(t.poi_type({key: state}))
        self.assertIsNone(t.poi_type({"closed": "yes", "amenity": "school"}))
        self.assertEqual(t.poi_type({"amenity": "veterinary"}), ("dich_vu", "veterinary"))


class TestReviewDecisions(unittest.TestCase):
    def setUp(self):
        self.rules = t.read_json(t.REVIEW_FILE)["quyet_dinh"]
        self.evidence = {}
        self.pois = {}
        for rule in self.rules:
            self.evidence.update(copy.deepcopy(rule["nguon"]))
            for key in (rule["giu"], rule["tach"]):
                kind, number = key.split("/")
                self.pois[key] = t.feature(kind, int(number), Point(*rule["xy"]), {
                    "ma_xa": rule["ma_xa"], "ten": rule["ten"].upper(),
                    "nhom": "du_lich", "loai": rule["loai"]})

    def review(self):
        return t.apply_reviews(self.pois, self.rules, self.evidence)

    def test_garden_outer(self):
        kept, audit = self.review()
        self.assertIn("way/240539265", kept)
        self.assertNotIn("relation/19474639", kept)
        self.assertEqual(self.evidence["relation/19474639"]["members"], [["w", 240539265, "outer"]])
        self.assertFalse(audit["can_ra_soat_lai"])

    def test_hospital_cave_pending(self):
        kept, audit = self.review()
        self.assertIn("way/1461311678", kept)
        self.assertNotIn("way/1461311679", kept)
        self.assertEqual(audit["cho_xac_minh"], [self.pois["way/1461311679"]])

    def test_changed_source(self):
        self.evidence["relation/19474639"]["members"][0][2] = "inner"
        self.evidence["node/13401697973"]["xy"][0] += 0.001
        kept, audit = self.review()
        self.assertEqual(kept, self.pois)
        self.assertEqual(set(audit["can_ra_soat_lai"]), {"relation/19474639", "way/1461311679"})
        self.assertFalse(audit["cho_xac_minh"])

    def test_missing_partner_and_changed_label(self):
        del self.pois["way/240539265"]
        self.pois["way/1461311679"]["properties"]["ten"] = "Changed"
        self.assertEqual(self.review()[0], self.pois)

    def test_unrelated_id(self):
        other = copy.deepcopy(self.pois["way/1461311679"])
        other["id"] = "way/1"
        other["properties"]["osm_id"] = 1
        self.pois["way/1"] = other
        self.assertIn("way/1", self.review()[0])


if __name__ == "__main__":
    unittest.main()

"""Cấu hình và hàm dùng chung cho các script dữ liệu doanh nghiệp Hải Phòng."""
import csv
import json
import os
import re
import unicodedata
from datetime import date
from pathlib import Path

# ---------------------------------------------------------------- Đường dẫn
DATA = Path(__file__).resolve().parents[1]          # thư mục data/Doanh nghiệp
REPO_DATA = DATA.parent
RAW = DATA / "raw"
INTERIM = DATA / "interim"
PROCESSED = DATA / "processed"
CACHE = DATA / "cache"
for _d in (RAW, INTERIM, PROCESSED, CACHE):
    _d.mkdir(parents=True, exist_ok=True)

# File ranh giới do Quang Anh cung cấp (GeoJSON, WGS84)
BOUNDARY_CITY = REPO_DATA / "Địa giới hành chính và dân số" / "01_thanh_pho.geojson"
BOUNDARY_WARDS = REPO_DATA / "Địa giới hành chính và dân số" / "02_cap_xa.geojson"
# Ranh giới tạm lấy từ OSM (00_fetch_boundary.py) - dùng khi chưa có file của Quang Anh
BOUNDARY_CITY_OSM = CACHE / "haiphong_boundary_osm.geojson"
# Tên thuộc tính chứa tên xã/phường trong file ranh giới (sửa nếu khác)
WARD_NAME_FIELDS = ("ten_don_vi", "ten", "name", "ten_xa", "TEN_XA", "Name")

# Relation OSM của "Thành phố Hải Phòng" (đã gồm Hải Dương cũ sau sáp nhập 7/2025)
OSM_RELATION_ID = 1902682
# Khung bao của ranh giới trên (gồm cả đảo). Thứ tự: south, west, north, east
BBOX = (19.90, 106.12, 21.24, 107.96)

# ---------------------------------------------------------------- API
WEMAP_KEY = os.getenv("WEMAP_API_KEY", "")
# Endpoint geocoding của WeMap - kiểm tra lại với Cường / tài liệu WeMap.
WEMAP_GEOCODE_URL = os.getenv(
    "WEMAP_GEOCODE_URL", "https://apis.wemap.asia/geocode-1/search"
)
USER_AGENT = "business-data-collector/1.0"

# ---------------------------------------------------------------- Định dạng
FIELDS = [
    "id", "ten", "mst", "dia_chi_goc", "dia_chi_chuan", "nganh_nghe",
    "nhom_nganh", "phuong_xa", "lat", "lon", "nguon", "geocoder",
    "do_tin_cay", "ngay_thu_thap",
]

# Từ khóa -> nhóm ngành (kiểm tra theo thứ tự, khớp đầu tiên thắng)
NHOM_NGANH_RULES = [
    ("Logistics - Vận tải", ["van tai", "logistic", "kho bai", "cang", "hang hai",
                             "giao nhan", "shipping", "forwarding", "container", "xe tai"]),
    ("Sản xuất - Công nghiệp", ["san xuat", "che bien", "nha may", "co khi", "dien tu",
                                "det may", "may mac", "nhua", "thep", "xi mang", "industrial",
                                "factory", "manufactur", "lap rap"]),
    ("Xây dựng - Bất động sản", ["xay dung", "bat dong san", "kien truc", "noi that",
                                 "construction", "real estate", "vat lieu"]),
    ("Thương mại - Bán lẻ", ["thuong mai", "ban buon", "ban le", "xuat nhap khau",
                             "sieu thi", "trading", "shop", "cua hang"]),
    ("Tài chính - Ngân hàng", ["ngan hang", "bao hiem", "tai chinh", "chung khoan",
                               "bank", "insurance", "finance"]),
    ("Công nghệ - Viễn thông", ["phan mem", "cong nghe thong tin", "vien thong",
                                "software", "it ", "telecom", "tin hoc"]),
    ("Du lịch - Lưu trú - Ăn uống", ["du lich", "khach san", "nha hang", "luu tru",
                                     "hotel", "travel", "resort"]),
    ("Giáo dục - Y tế", ["giao duc", "dao tao", "y te", "duoc", "benh vien",
                         "education", "pharma", "clinic"]),
    ("Năng lượng - Môi trường", ["dien luc", "nang luong", "moi truong", "nuoc sach",
                                 "xang dau", "energy", "power", "petrol"]),
    ("Nông nghiệp - Thủy sản", ["nong nghiep", "thuy san", "chan nuoi", "trong trot",
                                "agri", "seafood"]),
    ("Dịch vụ chuyên môn", ["cong chung", "phap ly", "luat", "tu van", "ke toan", "kiem toan",
                            "quang cao", "bao ve", "viec lam", "chuyen phat", "consult"]),
    ("Sản xuất - Công nghiệp", ["xuong", "moc", "do go", "ket cau"]),  # dự phòng
]


def today():
    return date.today().isoformat()


def strip_accents(text):
    """'Hải Phòng' -> 'hai phong' (dùng để so khớp, không dùng để hiển thị)."""
    text = unicodedata.normalize("NFD", text or "")
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    return text.replace("đ", "d").replace("Đ", "D").lower().strip()


def norm_space(text):
    return re.sub(r"\s+", " ", (text or "").strip())


def classify(*texts):
    blob = " " + strip_accents(" ".join(t for t in texts if t)) + " "
    for group, kws in NHOM_NGANH_RULES:
        if any(kw in blob for kw in kws):
            return group
    return "Khác"


# ---------------------------------------------------------------- CSV I/O
def read_csv(path):
    if not Path(path).exists():
        return []
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def write_csv(path, rows, fields=FIELDS):
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in fields})


def load_json(path, default):
    if Path(path).exists():
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    return default


def save_json(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)

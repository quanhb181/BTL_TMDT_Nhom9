"""Đối chiếu mã số thuế qua API công khai của VietQR (tên, địa chỉ, tình trạng doanh nghiệp).

Đầu vào : mã số thuế trong 06_doanh_nghiep.csv, hoặc các mã truyền ở dòng lệnh
Đầu ra  : raw/_doi_chieu_mst.csv   (mã đã tra rồi thì không gọi lại)
API giới hạn 10 lượt/phút nên script nghỉ 6,5 giây giữa hai lượt.
Chạy: python thu_thap/05_doi_chieu_mst.py [mst ...]
"""
import sys
import time

import requests

from common import DATA, RAW, USER_AGENT, read_csv, today, write_csv

SRC = DATA / "06_doanh_nghiep.csv"
OUT = RAW / "_doi_chieu_mst.csv"
COLS = ["mst", "ten_dang_ky", "dia_chi_dang_ky", "tinh_trang", "nguon", "ngay_tra"]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    done = {r["mst"]: r for r in read_csv(OUT)}
    want = sys.argv[1:] or [r["mst"] for r in read_csv(SRC) if r["mst"]]
    todo = [m for m in dict.fromkeys(want) if m not in done]
    for i, mst in enumerate(todo):
        if i:
            time.sleep(6.5)
        url = "https://api.vietqr.io/v2/business/" + mst
        for attempt in range(2):
            r = requests.get(url, timeout=15, headers={"User-Agent": USER_AGENT})
            if r.status_code != 429:
                break
            time.sleep(60)
        if r.status_code == 429:
            print("Bị giới hạn lượt gọi, dừng lại. Chạy lại sau để tra tiếp.")
            break
        x = r.json().get("data") or {}
        done[mst] = {"mst": mst, "ten_dang_ky": x.get("name") or "", "dia_chi_dang_ky": x.get("address") or "",
                     "tinh_trang": x.get("status") or "không tìm thấy", "nguon": url, "ngay_tra": today()}
        write_csv(OUT, done.values(), COLS)
        print(mst, "|", x.get("name"), "|", x.get("address"), "|", x.get("status"), flush=True)


if __name__ == "__main__":
    main()

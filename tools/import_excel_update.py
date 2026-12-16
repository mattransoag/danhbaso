#!/usr/bin/env python3
"""Nhập Excel cơ sở gửi về, đối chiếu và cập nhật danh bạ cấp xã.

Mặc định chỉ xuất báo cáo thay đổi, không ghi dữ liệu.
Thêm --apply để ghi data/contacts.json và assets/contacts-data.js.
Chỉ cập nhật cấp xã/phường/đặc khu, giữ nguyên MTTQ tỉnh.
"""
import argparse, json, re, sys
from collections import Counter
from pathlib import Path

try:
    import openpyxl
except ImportError:
    sys.exit("Thiếu openpyxl. Cài bằng: pip install openpyxl")

BASE = Path(__file__).resolve().parent.parent
LEVEL_XA = "Cấp xã, phường, đặc khu"
STATUSES = {"Giữ nguyên", "Sửa", "Thêm", "Xóa"}

def norm_phone(v):
    s = re.sub(r"\D", "", str(v or ""))
    if s.startswith("84") and len(s) == 11:
        s = "0" + s[2:]
    if len(s) == 9 and s[0] in "35789":
        s = "0" + s
    return s

def key(c):
    return (c.get("unit", "").strip(), c.get("name", "").strip().lower(), c.get("title", "").strip().lower(), c.get("phone", ""))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("excel", help="File Excel cơ sở gửi về")
    ap.add_argument("--apply", action="store_true", help="Ghi dữ liệu sau khi đối chiếu")
    ap.add_argument("--report", default="bao-cao-thay-doi-danh-ba.txt")
    args = ap.parse_args()

    data = json.loads((BASE / "data/contacts.json").read_text(encoding="utf-8"))
    contacts = data["contacts"]
    tinh = [c for c in contacts if c["level"] != LEVEL_XA]
    xa_old = [c for c in contacts if c["level"] == LEVEL_XA]
    old_by_key = {key(c): c for c in xa_old}
    units = sorted({c["unit"] for c in xa_old})

    wb = openpyxl.load_workbook(args.excel, data_only=True)
    ws = wb["Cập nhật danh bạ"] if "Cập nhật danh bạ" in wb.sheetnames else wb.active
    rows = list(ws.iter_rows(values_only=True))
    header_i = next((i for i, r in enumerate(rows) if r and "Họ tên" in [str(x).strip() for x in r if x]), None)
    if header_i is None:
        sys.exit("Không tìm thấy dòng tiêu đề có cột Họ tên.")
    header = [str(x).strip() if x else "" for x in rows[header_i]]
    idx = {h: i for i, h in enumerate(header) if h}

    def get(r, name):
        i = idx.get(name)
        return str(r[i]).strip() if i is not None and r[i] is not None else ""

    changes, errors, seen = [], [], set()
    xa_new = {key(c): dict(c) for c in xa_old}
    for n, r in enumerate(rows[header_i + 1:], header_i + 2):
        unit, name = get(r, "Đơn vị"), get(r, "Họ tên")
        if not unit and not name:
            continue
        status = get(r, "Trạng thái cập nhật") or "Giữ nguyên"
        phone = norm_phone(get(r, "Số điện thoại"))
        k = (unit, name.lower(), get(r, "Chức vụ").lower(), phone)
        if unit not in units:
            errors.append(f"Dòng {n}: đơn vị không thuộc 102 xã/phường/đặc khu: {unit}")
            continue
        if status not in STATUSES:
            errors.append(f"Dòng {n}: trạng thái không hợp lệ: {status}")
            continue
        if k in seen:
            errors.append(f"Dòng {n}: trùng đơn vị + họ tên: {unit} — {name}")
            continue
        seen.add(k)
        if status != "Xóa" and not re.fullmatch(r"0\d{9}", phone):
            errors.append(f"Dòng {n}: số điện thoại không đủ 10 chữ số: {unit} — {name}: {phone or '(trống)'}")
        if status == "Xóa":
            if k in xa_new:
                del xa_new[k]
                changes.append(f"XÓA: {unit} — {name}")
            else:
                errors.append(f"Dòng {n}: xóa người không có trong danh bạ: {unit} — {name}")
        elif status == "Thêm":
            if k in xa_new:
                errors.append(f"Dòng {n}: thêm trùng người đã có: {unit} — {name}")
            else:
                xa_new[k] = {"name": name, "title": get(r, "Chức vụ"), "unit": unit,
                             "level": LEVEL_XA, "phone": phone, "email": get(r, "Email"),
                             "note": get(r, "Ghi chú"), "source": "Excel cơ sở cập nhật"}
                changes.append(f"THÊM: {unit} — {name} — {phone}")
        elif status == "Sửa":
            match = [kk for kk in xa_new if kk[:3] == k[:3]]
            if not match:
                errors.append(f"Dòng {n}: sửa người không có trong danh bạ: {unit} — {name}")
            else:
                if len(match) > 1:
                    errors.append(f"Dòng {n}: nhiều bản ghi cùng người/chức vụ, cần rà soát số đúng: {unit} — {name}")
                c = xa_new[match[0]]
                for field, col in [("title", "Chức vụ"), ("email", "Email"), ("note", "Ghi chú")]:
                    if get(r, col):
                        c[field] = get(r, col)
                if phone:
                    c["phone"] = phone
                changes.append(f"SỬA: {unit} — {name} — {phone}")

    report = [f"Tổng hiện tại: {len(contacts)} (tỉnh {len(tinh)}, cấp xã {len(xa_old)})",
              f"Sau cập nhật: {len(tinh) + len(xa_new)} (tỉnh {len(tinh)}, cấp xã {len(xa_new)})",
              "", f"THAY ĐỔI ({len(changes)}):", *(changes or ["(không có)"]),
              "", f"LỖI/CẦN RÀ SOÁT ({len(errors)}):", *(errors or ["(không có)"])]
    Path(args.report).write_text("\n".join(report), encoding="utf-8")
    print("\n".join(report))
    print(f"\nBáo cáo: {args.report}")

    if not args.apply:
        print("Chưa ghi dữ liệu. Thêm --apply để cập nhật.")
        return
    if errors:
        sys.exit("Có lỗi cần rà soát, chưa ghi dữ liệu.")
    merged = tinh + list(xa_new.values())
    for i, c in enumerate(merged, 1):
        c["id"] = i
    data["contacts"] = merged
    data["totalContacts"] = len(merged)
    data["levels"] = [{"name": l, "count": sum(c["level"] == l for c in merged)}
                      for l in ["Cấp tỉnh", LEVEL_XA]]
    unit_list = []
    for l in ["Cấp tỉnh", LEVEL_XA]:
        names = []
        for c in merged:
            if c["level"] == l and c["unit"] not in names:
                names.append(c["unit"])
        for n in names:
            unit_list.append({"name": n, "level": l,
                              "count": sum(c["level"] == l and c["unit"] == n for c in merged)})
    data["units"] = unit_list
    (BASE / "data/contacts.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    (BASE / "assets/contacts-data.js").write_text(
        "window.CONTACTS_DATA = " + json.dumps(data, ensure_ascii=False) + ";\n", encoding="utf-8")
    print("Đã ghi data/contacts.json và assets/contacts-data.js.")

if __name__ == "__main__":
    main()

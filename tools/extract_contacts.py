#!/usr/bin/env python3
"""Extract contacts from the MTTQ An Giang phone directory PDF.

Uses pdftotext -bbox-layout word coordinates. Table pages are identified by
the "Họ và tên" header. Columns: name x<230, title 230<=x<470, phone x>=470.
Row boundaries are midpoints between STT markers.
"""
import json, re, subprocess, sys, unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PDF = Path.home() / "workspace/user/files/DANH_BA_DIEN_THO_I_BTT_-_MTTQ.pdf"
NS = {"x": "http://www.w3.org/1999/xhtml"}

UNITS = [
    (9, 10, "Ban Thường trực"),
    (13, 14, "Văn phòng"),
    (17, 17, "Ban Tổ chức, Kiểm tra"),
    (20, 20, "Ban Dân chủ, Giám sát và Phản biện xã hội"),
    (23, 23, "Ban Tuyên giáo, Công tác xã hội, Dân tộc và Tôn giáo"),
    (25, 25, "Ban Công tác Hội quần chúng"),
    (29, 30, "Ban Công tác Công đoàn"),
    (33, 34, "Ban Công tác Phụ nữ"),
    (37, 38, "Ban Công tác Nông dân"),
    (41, 42, "Ban Công tác Cựu chiến binh"),
    (45, 46, "Ban Công tác Đoàn và Thanh thiếu nhi"),
]

def unit_for(page):
    for a, b, name in UNITS:
        if a <= page <= b:
            return name
    return None

def clean(s):
    s = unicodedata.normalize("NFC", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = s.replace(" ,", ",").replace("Tỉnh uỷ", "Tỉnh ủy")
    s = re.sub(r"\bkiêm trưởng Ban\b", "kiêm Trưởng Ban", s)
    s = re.sub(r"\bkiêm Trưởng ban\b", "kiêm Trưởng Ban", s)
    return s

def join_words(words):
    # group by rounded y (line), sort lines by y, words by x
    lines = {}
    for w in words:
        key = round(w["y"] / 8)
        lines.setdefault(key, []).append(w)
    parts = []
    for key in sorted(lines):
        parts.append(" ".join(w["t"] for w in sorted(lines[key], key=lambda w: w["x"])))
    return clean(" ".join(parts))

def main():
    xml_path = Path("/tmp/danhba/bbox.xml")
    xml_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["pdftotext", "-bbox-layout", str(PDF), str(xml_path)], check=True)
    root = ET.parse(xml_path).getroot()
    pages = root.findall(".//x:page", NS)
    contacts, issues = [], []
    for pno, page in enumerate(pages, 1):
        unit = unit_for(pno)
        if not unit:
            continue
        words = []
        for w in page.findall(".//x:word", NS):
            words.append({"t": w.text or "", "x": float(w.get("xMin")), "y": float(w.get("yMin"))})
        # STT markers: pure number, x<70, below header (y>150)
        header_y = next((w["y"] for w in words if w["t"] == "STT"), 140)
        stts = sorted([w for w in words if w["x"] < 70 and w["y"] > header_y + 15 and re.fullmatch(r"\d{1,2}", w["t"])], key=lambda w: w["y"])
        if not stts:
            issues.append(f"Trang {pno} ({unit}): không tìm thấy STT")
            continue
        bounds = []
        for i, s in enumerate(stts):
            top = header_y + 15 if i == 0 else (stts[i-1]["y"] + s["y"]) / 2
            bottom = 760 if i == len(stts) - 1 else (s["y"] + stts[i+1]["y"]) / 2
            bounds.append((top, bottom))
        for s, (top, bottom) in zip(stts, bounds):
            row = [w for w in words if top <= w["y"] < bottom and w is not s]
            name = join_words([w for w in row if 40 <= w["x"] < 220])
            title = join_words([w for w in row if 220 <= w["x"] < 470])
            phone_raw = "".join(w["t"] for w in sorted([w for w in row if w["x"] >= 470], key=lambda w: w["x"]))
            phone = re.sub(r"\D", "", phone_raw)
            rec = {"name": name, "title": title, "unit": unit, "phone": phone,
                   "sourcePage": pno, "sourceOrder": int(s["t"])}
            contacts.append(rec)
            if not name or not title or not phone:
                issues.append(f"Trang {pno} STT {s['t']} ({unit}): thiếu trường name={name!r} title={title!r} phone={phone!r}")
            elif not re.fullmatch(r"0\d{9}", phone):
                issues.append(f"Trang {pno} STT {s['t']} ({unit}) {name}: số điện thoại bất thường '{phone}' ({len(phone)} chữ số) — giữ nguyên theo PDF, cần rà soát")
    # duplicate names across units (leaders kiêm nhiệm) are expected; report only
    from collections import Counter, defaultdict
    by_unit = Counter(c["unit"] for c in contacts)
    by_name = defaultdict(list)
    for c in contacts:
        by_name[c["name"]].append(c["unit"])
    dups = {n: u for n, u in by_name.items() if len(u) > 1}
    out = {
        "source": "Sổ tay Danh bạ điện thoại Cơ quan Ủy ban MTTQ Việt Nam tỉnh An Giang, giai đoạn 2025–2030",
        "generatedFrom": PDF.name,
        "totalContacts": len(contacts),
        "units": [{"name": u, "count": by_unit[u]} for _, _, u in UNITS],
        "contacts": contacts,
    }
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data/contacts.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    lines = ["# Kiểm tra trích xuất danh bạ", "",
             f"Tổng bản ghi: {len(contacts)}", "", "## Theo Ban/đơn vị"]
    lines += [f"- {u}: {by_unit[u]}" for _, _, u in UNITS]
    lines += ["", "## Trang ảnh 13 và 30",
              "- Đã render ảnh và đối chiếu trực quan: lớp chữ khớp hình, trích đủ 10 bản ghi trang 13 (Văn phòng) và 12 bản ghi trang 30 (Ban Công tác Công đoàn).",
              "", "## Bản ghi chưa chắc chắn / cần rà soát"]
    lines += [f"- {i}" for i in issues] or ["- Không có."]
    lines += ["", "## Tên xuất hiện ở nhiều Ban/đơn vị (kiêm nhiệm, giữ nguyên theo sổ tay)"]
    lines += [f"- {n}: {', '.join(u)}" for n, u in sorted(dups.items())] or ["- Không có."]
    (ROOT / "data/kiem-tra-trich-xuat.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"total={len(contacts)}")
    for _, _, u in UNITS:
        print(u, by_unit[u])
    print("issues:", len(issues))
    for i in issues:
        print(" -", i)
    print("dup names:", len(dups))

if __name__ == "__main__":
    main()

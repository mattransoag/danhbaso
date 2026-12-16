#!/usr/bin/env python3
"""Gộp danh bạ PDF cấp tỉnh (data/contacts-pdf.json) với Excel 102 xã/phường/đặc khu.

Chạy: python3 tools/merge_excel_contacts.py [đường-dẫn-file-excel]
Mặc định đọc ~/workspace/user/files/DANH_B___I_N_THO_I_L_NH___O_MTTQ_V__C_C_C__S__TR_C_THU_C.xlsx
Xuất: data/contacts.json, assets/contacts-data.js, data/kiem-tra-trich-xuat.md
Cần: openpyxl (pip install openpyxl)
"""
import json, re, sys, unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_XLSX = Path.home() / "workspace/user/files/DANH_B___I_N_THO_I_L_NH___O_MTTQ_V__C_C_C__S__TR_C_THU_C.xlsx"
PROV = "Cấp tỉnh"
COMM = "Cấp xã, phường, đặc khu"

def clean(s):
    if s is None: return ""
    s = unicodedata.normalize("NFC", str(s))
    s = re.sub(r"\s+", " ", s).strip()
    return s.replace("Tỉnh uỷ", "Tỉnh ủy").replace("Đảng uỷ", "Đảng ủy").replace("uỷ", "ủy")

def fold(s):
    s = unicodedata.normalize("NFD", clean(s).lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", s.replace("đ", "d")).strip()

def phones(raw):
    """Trả list (số hiển thị, cảnh báo). Chuẩn hóa 9 số đầu 3/5/7/8/9 -> thêm 0.
    Số bất thường giữ nguyên chữ số gốc và gắn cảnh báo, không tự sửa."""
    if raw is None or clean(raw) == "": return [("", "chưa có số điện thoại trong nguồn")]
    parts = re.split(r"[\n;/]+", str(raw)) if isinstance(raw, str) else [raw]
    out = []
    for part in parts:
        if isinstance(part, float) and part.is_integer(): part = int(part)
        digits = re.sub(r"\D", "", str(part))
        if not digits: continue
        if len(digits) == 9 and digits[0] in "35789":
            out.append(("0" + digits, ""))
        elif re.fullmatch(r"0\d{9}", digits):
            out.append((digits, ""))
        else:
            out.append((digits, f"số bất thường '{digits}' ({len(digits)} chữ số), giữ nguyên theo nguồn, cần rà soát"))
    return out or [("", "chưa có số điện thoại trong nguồn")]

stats = {}          # sheet -> dict(raw, kept, dup, skipped)
anomalies = []      # (sheet, row, name, warning)
skipped = []        # (sheet, row, reason)
raw_contacts = []
overrides_applied = []  # (sheet, row, name, rejected_phone, approved_phone)

# Quyết định rà soát của anh Khánh (16/12/2026): Ngô Phương Vũ dùng số trong
# PDF Sổ tay MTTQ tỉnh. Ghi đè tại đây để chạy lại bộ gộp không đưa số Excel
# 0913994860 trở lại website; thẻ trùng sau ghi đè sẽ bị khử trùng như thường.
PHONE_OVERRIDES = {
    fold("Ngô Phương Vũ"): {
        "approved": "0889666833",
        "rejected": {"0913994860"},
        "reason": "anh Khánh chốt lấy số trong file PDF",
    },
}

def add(sheet, row, name, title, unit, level, raw_phone, note=""):
    name, title, unit = clean(name), clean(title), clean(unit)
    st = stats.setdefault(sheet, Counter())
    if not name:
        st["skipped"] += 1; skipped.append((sheet, row, "thiếu họ tên")); return
    for phone, warn in phones(raw_phone):
        st["raw"] += 1
        override = PHONE_OVERRIDES.get(fold(name))
        if override and phone in override["rejected"]:
            overrides_applied.append((sheet, row, name, phone, override["approved"]))
            phone, warn = override["approved"], ""
        if warn: anomalies.append((sheet, row, name, warn))
        raw_contacts.append({
            "name": name, "title": title, "unit": unit, "level": level,
            "phone": phone, "note": clean(note),
            "source": sheet, "sourceRow": row,
            **({"phoneWarning": warn} if warn else {}),
        })

# ---------- canonical commune names from UBND sheet ----------
def commune_map(wb):
    ws = wb["UBND xã "]
    names = []
    for i in range(6, ws.max_row + 1):
        u = clean(ws.cell(i, 2).value)
        if u: names.append(u)
    return {fold(u): u for u in names}, names

def canon(unit, cmap):
    u = clean(unit)
    u = re.sub(r"^\d+\s*[-.]\s*", "", u)
    # title-case the administrative prefix, keep the rest as in canonical list
    return cmap.get(fold(u), u[:1].upper() + u[1:])

def unit_suffix(unit):  # "Xã An Phú" -> "xã An Phú"
    return unit[:1].lower() + unit[1:]

MTTQ_TITLES = {
    "CT": "Chủ tịch Ủy ban MTTQ {u}",
    "PCT": "Phó Chủ tịch Ủy ban MTTQ {u}",
    "PCTTT": "Phó Chủ tịch Thường trực Ủy ban MTTQ {u}",
    "PCT-PN": "Phó Chủ tịch Ủy ban MTTQ {u}, Chủ tịch Hội Liên hiệp Phụ nữ {u}",
    "PCTTT-PN": "Phó Chủ tịch Thường trực Ủy ban MTTQ {u}, Chủ tịch Hội Liên hiệp Phụ nữ {u}",
    "PCT-HPN": "Phó Chủ tịch Ủy ban MTTQ {u}, Chủ tịch Hội Liên hiệp Phụ nữ {u}",
    "PCT-ĐTN": "Phó Chủ tịch Ủy ban MTTQ {u}, Bí thư Đoàn Thanh niên {u}",
    "PCT-TN": "Phó Chủ tịch Ủy ban MTTQ {u}, Bí thư Đoàn Thanh niên {u}",
    "PCT-CCB": "Phó Chủ tịch Ủy ban MTTQ {u}, Chủ tịch Hội Cựu chiến binh {u}",
    "PCT-ND": "Phó Chủ tịch Ủy ban MTTQ {u}, Chủ tịch Hội Nông dân {u}",
    "PCTTT-ND": "Phó Chủ tịch Thường trực Ủy ban MTTQ {u}, Chủ tịch Hội Nông dân {u}",
    "PCT-HND": "Phó Chủ tịch Ủy ban MTTQ {u}, Chủ tịch Hội Nông dân {u}",
    "PCT-CĐ": "Phó Chủ tịch Ủy ban MTTQ {u}, Chủ tịch Liên đoàn Lao động {u}",
    "PCT-LĐLĐ": "Phó Chủ tịch Ủy ban MTTQ {u}, Chủ tịch Liên đoàn Lao động {u}",
}

def parse_mttq(wb, cmap):
    sheet = "Mặt trận tỉnh - Ban Công tác xã"
    ws = wb[sheet]; unit = None; province = False
    for i in range(5, ws.max_row + 1):
        a, b, c, d = (ws.cell(i, j).value for j in range(1, 5))
        if clean(b) == "Tỉnh An Giang":
            province, unit = True, "Ban Thường trực"; continue
        if isinstance(a, (int, float)) and clean(b) and not clean(c):
            province, unit = False, canon(b, cmap); continue
        if not clean(b):
            if clean(c) == "VP":
                stats.setdefault(sheet, Counter())["skipped"] += 1
                skipped.append((sheet, i, "dòng VP trống tên/số"))
            continue
        code = re.sub(r"\s+", "", clean(c)).upper()
        if province:
            title = {"CT": "Chủ tịch Ủy ban MTTQ Việt Nam tỉnh An Giang",
                     "PCTTT": "Phó Chủ tịch Thường trực Ủy ban MTTQ Việt Nam tỉnh An Giang"}.get(
                         code, "Phó Chủ tịch Ủy ban MTTQ Việt Nam tỉnh An Giang")
            add(sheet, i, b, title, unit, PROV, d)
        else:
            tpl = MTTQ_TITLES.get(code)
            title = tpl.format(u=unit_suffix(unit)) if tpl else f"{clean(c)} Ủy ban MTTQ {unit_suffix(unit)}"
            add(sheet, i, b, title, unit, COMM, d)

def parse_chu_tich(wb, cmap):
    sheet = "Chủ tịch Mặt trận xã"; ws = wb[sheet]
    for i in range(4, ws.max_row + 1):
        name, title, unit, phone = (ws.cell(i, j).value for j in (3, 4, 5, 6))
        if not clean(unit): continue
        u = canon(unit, cmap)
        add(sheet, i, name, f"Chủ tịch Ủy ban MTTQ {unit_suffix(u)}", u, COMM, phone)

def parse_ubnd(wb, cmap):
    sheet = "UBND xã "; ws = wb[sheet]
    roles = [(3, 4, "Chủ tịch UBND {u}"), (5, 6, "Giám đốc Trung tâm Phục vụ hành chính công {u}"),
             (7, 8, "Chánh Văn phòng UBND {u}")]
    for i in range(6, ws.max_row + 1):
        if not clean(ws.cell(i, 2).value): continue
        u = canon(ws.cell(i, 2).value, cmap)
        for nc, pc, tpl in roles:
            add(sheet, i, ws.cell(i, nc).value, tpl.format(u=unit_suffix(u)), u, COMM, ws.cell(i, pc).value)

def parse_dang_uy(wb, cmap):
    sheet = "Đảng ủy xã - Phường - Đặc khu"; ws = wb[sheet]; unit = None
    for i in range(5, ws.max_row + 1):
        a, name, title, phone, note = (ws.cell(i, j).value for j in (1, 2, 3, 5, 6))
        if clean(a) and not clean(name) and re.match(r"^\d+\s*[-.]", clean(a)):
            unit = canon(a, cmap); continue
        if not clean(name) or unit is None: continue
        t = clean(title)
        if t.upper() == "CVP": t = "Chánh Văn phòng Đảng ủy"
        if "Đảng ủy" not in t and "HĐND" not in t and "UBND" not in t:
            t = f"{t} Đảng ủy {unit_suffix(unit)}"
        elif t.endswith(("Đảng ủy", "HĐND", "UBND")):
            t = f"{t} {unit_suffix(unit)}"
        add(sheet, i, name, t, unit, COMM, phone, note or "")

def agency_unit(title, section):
    if section != "SỞ, BAN, NGÀNH TỈNH":
        return {"HỘI ĐỒNG NHÂN DÂN TỈNH": "Hội đồng nhân dân tỉnh",
                "LÃNH ĐẠO UBND TỈNH": "Lãnh đạo UBND tỉnh"}[section]
    t = re.sub(r"^Tỉnh ủy viên,\s*", "", clean(title))
    t = re.sub(r"^(Phó\s+)?(Giám đốc|Hiệu trưởng|Chánh|Phó Chánh|Trưởng [Bb]an|Phó Trưởng [Bb]an)(\s+phụ trách)?\s+", "", t)
    t = t.replace("Ủy ban nhân dân tỉnh", "UBND tỉnh")
    return t[:1].upper() + t[1:]

def parse_so_ban_nganh(wb):
    sheet = "Sở - Ban - Ngành"; ws = wb[sheet]; section = ""
    for i in range(5, ws.max_row + 1):
        a, name, title, phone, note = (ws.cell(i, j).value for j in range(1, 6))
        if clean(a) in ("I", "II", "III"):
            section = clean(name); continue
        if not clean(name): continue
        add(sheet, i, name, title, agency_unit(title, section), PROV, phone, note or "")

def parse_tinh_uy(wb):
    sheet = "Tỉnh ủy (Các ban Đảng)"; ws = wb[sheet]
    for i in range(5, ws.max_row + 1):
        if clean(ws.cell(i, 2).value):
            add(sheet, i, ws.cell(i, 2).value, ws.cell(i, 3).value,
                "Tỉnh ủy và các Ban Đảng", PROV, ws.cell(i, 4).value)

def parse_vp_ubnd(wb):
    sheet = "Văn phòng UBND"; ws = wb[sheet]
    for i in range(5, ws.max_row + 1):
        if clean(ws.cell(i, 2).value):
            t = clean(ws.cell(i, 3).value)
            if "UBND" not in t: t = f"{t} UBND tỉnh"
            add(sheet, i, ws.cell(i, 2).value, t, "Văn phòng UBND tỉnh", PROV,
                ws.cell(i, 4).value, ws.cell(i, 5).value or "")

def main():
    import openpyxl
    xlsx = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_XLSX
    wb = openpyxl.load_workbook(xlsx, data_only=True)
    cmap, communes = commune_map(wb)

    # PDF provincial base first (richer titles win on dedupe)
    pdf = json.loads((ROOT / "data/contacts-pdf.json").read_text(encoding="utf-8"))
    for c in pdf["contacts"]:
        stats.setdefault("PDF Sổ tay MTTQ tỉnh", Counter())["raw"] += 1
        raw_contacts.append({
            "name": re.sub(r"\s+Ủy$", "", clean(c["name"])), "title": clean(c["title"]), "unit": clean(c["unit"]),
            "level": PROV, "phone": c["phone"], "note": "",
            "source": "PDF Sổ tay MTTQ tỉnh", "sourceRow": c.get("sourcePage"),
            **({"phoneWarning": "số bất thường, giữ nguyên theo PDF, cần rà soát"}
               if not re.fullmatch(r"0\d{9}", c["phone"]) else {}),
        })
        if not re.fullmatch(r"0\d{9}", c["phone"]):
            anomalies.append(("PDF Sổ tay MTTQ tỉnh", c.get("sourcePage"), c["name"],
                              f"số bất thường '{c['phone']}', giữ nguyên theo PDF, cần rà soát"))

    parse_dang_uy(wb, cmap)
    parse_mttq(wb, cmap)
    parse_chu_tich(wb, cmap)
    parse_ubnd(wb, cmap)
    parse_so_ban_nganh(wb)
    parse_tinh_uy(wb)
    parse_vp_ubnd(wb)

    # dedupe: same person + phone + unit (title variants from two sources = one card);
    # different unit/title kiêm nhiệm or different phone are kept.
    seen, contacts = {}, []
    for c in raw_contacts:
        key = (fold(c["name"]), c["phone"], fold(c["unit"]))
        if c["phone"] and key in seen:
            stats[c["source"]]["dup"] += 1
            continue
        seen[key] = c
        stats[c["source"]]["kept"] += 1
        contacts.append(c)

    # order: provincial units (PDF order first), then communes in UBND sheet order
    pdf_units = [u["name"] for u in pdf["units"]]
    unit_order = {}
    for idx, u in enumerate(pdf_units): unit_order[(PROV, u)] = idx
    prov_extra = []
    for c in contacts:
        if c["level"] == PROV and (PROV, c["unit"]) not in unit_order and c["unit"] not in prov_extra:
            prov_extra.append(c["unit"])
    for idx, u in enumerate(prov_extra): unit_order[(PROV, u)] = 100 + idx
    for idx, u in enumerate(communes): unit_order[(COMM, u)] = idx
    contacts.sort(key=lambda c: (0 if c["level"] == PROV else 1,
                                 unit_order.get((c["level"], c["unit"]), 999)))
    for n, c in enumerate(contacts, 1):
        c2 = {"id": n}
        c2.update(c); contacts[n - 1] = c2

    units = []
    for level in (PROV, COMM):
        cnt = Counter(c["unit"] for c in contacts if c["level"] == level)
        for u in sorted(cnt, key=lambda u: unit_order.get((level, u), 999)):
            units.append({"name": u, "level": level, "count": cnt[u]})

    out = {
        "source": "Sổ tay Danh bạ điện thoại Cơ quan Ủy ban MTTQ Việt Nam tỉnh An Giang 2025–2030 (PDF) "
                  "+ Danh bạ điện thoại lãnh đạo MTTQ và các cơ quan trực thuộc (Excel, cập nhật 09/7/2025 ở một số sheet)",
        "generatedFrom": ["DANH_BA_DIEN_THO_I_BTT_-_MTTQ.pdf", xlsx.name],
        "totalContacts": len(contacts),
        "levels": [{"name": lv, "count": sum(1 for c in contacts if c["level"] == lv)}
                   for lv in (PROV, COMM)],
        "units": units,
        "contacts": contacts,
    }
    (ROOT / "data/contacts.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    (ROOT / "assets/contacts-data.js").write_text(
        "window.CONTACTS_DATA = " + json.dumps(out, ensure_ascii=False) + ";\n", encoding="utf-8")

    # conflicts: same person + unit, multiple phones
    by_person = defaultdict(set)
    for c in contacts:
        if c["phone"]: by_person[(c["name"], c["unit"])].add(c["phone"])
    conflicts = {k: sorted(v) for k, v in by_person.items() if len(v) > 1}
    no_phone = [c for c in contacts if not c["phone"]]

    lines = ["# Kiểm tra trích xuất danh bạ", "",
             f"Tổng bản ghi sau khử trùng: {len(contacts)} "
             f"(Cấp tỉnh: {out['levels'][0]['count']}; Cấp xã, phường, đặc khu: {out['levels'][1]['count']})",
             f"Đơn vị cấp xã/phường/đặc khu: {len(communes)}", "",
             "## Theo nguồn (trước → sau khử trùng)", "",
             "| Nguồn | Bản ghi trích | Trùng đã bỏ | Giữ lại | Dòng bỏ qua |",
             "|---|---:|---:|---:|---:|"]
    for sheet, st in stats.items():
        lines.append(f"| {sheet} | {st['raw']} | {st['dup']} | {st['kept']} | {st['skipped']} |")
    lines += ["", "Khử trùng: cùng họ tên + cùng số điện thoại + cùng đơn vị chỉ giữ 1 thẻ "
              "(ưu tiên nguồn ghi trước: PDF cấp tỉnh, Đảng ủy xã, Mặt trận xã, Chủ tịch Mặt trận xã, "
              "UBND xã, Sở-Ban-Ngành, Tỉnh ủy, Văn phòng UBND). Kiêm nhiệm khác đơn vị/chức vụ hoặc khác số được giữ riêng.",
              "", "## Theo cấp và đơn vị", ""]
    for level in (PROV, COMM):
        lines.append(f"### {level} ({sum(u['count'] for u in units if u['level'] == level)})")
        lines += [f"- {u['name']}: {u['count']}" for u in units if u["level"] == level]
        lines.append("")
    lines += ["## Ghi đè số điện thoại theo quyết định rà soát", ""]
    lines += [
        f"- {n}: loại số Excel {rejected}, dùng số PDF {approved} "
        f"(nguồn bị ghi đè: {s} dòng {r}; anh Khánh chốt lấy số trong file PDF)."
        for s, r, n, rejected, approved in overrides_applied
    ] or ["- Không có."]
    lines += ["", "## Số điện thoại bất thường / chưa có số (giữ nguyên, không tự sửa)", ""]
    lines += [f"- {s} dòng {r}: {n} — {w}" for s, r, n, w in anomalies] or ["- Không có."]
    lines += ["", "## Cùng người, cùng đơn vị nhưng nhiều số khác nhau (giữ cả, cần rà soát)", ""]
    lines += [f"- {n} ({u}): {', '.join(v)}" for (n, u), v in sorted(conflicts.items())] or ["- Không có."]
    lines += ["", f"## Liên hệ chưa có số điện thoại: {len(no_phone)}", ""]
    lines += [f"- {c['name']} — {c['title']} ({c['unit']})" for c in no_phone] or ["- Không có."]
    lines += ["", "## Dòng bỏ qua", ""]
    lines += [f"- {s} dòng {r}: {why}" for s, r, why in skipped] or ["- Không có."]
    (ROOT / "data/kiem-tra-trich-xuat.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"total={len(contacts)} prov={out['levels'][0]['count']} comm={out['levels'][1]['count']} "
          f"units={len(units)} communes={len(communes)} anomalies={len(anomalies)} conflicts={len(conflicts)}")
    for sheet, st in stats.items():
        print(sheet, dict(st))

if __name__ == "__main__":
    main()

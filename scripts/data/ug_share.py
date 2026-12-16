"""Underground share of each mixed mine's output, from the CIL production portal rows in the closure workbook.

A "Mixed" mine in the workbook is several portal units, some opencast and some underground. Only the underground
coal carries much methane, so the model needs the underground share. This reads the workbook's Portal Production Data
sheet, adds up FY2025-26 output by unit (the same year the closure timeline uses), and writes
src/generated/v3/ug_share.json: { mine id: { ugMt, totalMt, units } } for every mixed mine with output.

Run from the repo root: python3 scripts/data/ug_share.py
"""
import json
import os
import re

import openpyxl

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
WORKBOOK = os.path.join(ROOT, "data", "raw", "CIL_Mine_Closure_Timeline_v5.xlsx")
MAP = os.path.join(ROOT, "src", "generated", "mines_map.json")
OUT = os.path.join(ROOT, "src", "generated", "v3", "ug_share.json")

SHEET = "Portal Production Data"
COL_UNIT, COL_OUT_2526, COL_MATCH = 2, 9, 12  # 0-based: portal unit, output FY25-26, matched workbook id
UNDERGROUND = re.compile(r"(^|[^A-Z])UG([^A-Z]|$)|UNDERGROUND")


def main():
    mixed = {m["wbId"]: m["id"] for m in json.load(open(MAP))["mines"] if m["type"] == "Mixed" and m.get("wbId")}
    wb = openpyxl.load_workbook(WORKBOOK, read_only=True, data_only=True)
    rows = wb[SHEET].iter_rows(values_only=True)
    header = None
    acc = {}
    for r in rows:
        if header is None:
            if r and r[0] == "Company code":
                header = r
                assert str(r[COL_UNIT]).startswith("Portal unit") and "FY25-26" in str(r[COL_OUT_2526]), r
                assert str(r[COL_MATCH]).startswith("Matched"), r
            continue
        wb_id = r[COL_MATCH]
        if wb_id not in mixed or r[COL_UNIT] is None:
            continue
        unit = str(r[COL_UNIT]).strip()
        out = float(r[COL_OUT_2526] or 0.0)
        a = acc.setdefault(mixed[wb_id], dict(ugMt=0.0, totalMt=0.0, units=[]))
        is_ug = bool(UNDERGROUND.search(unit.upper()))
        a["totalMt"] += out
        a["ugMt"] += out if is_ug else 0.0
        a["units"].append(dict(unit=unit, underground=is_ug, outputMt=round(out, 4)))
    assert header is not None, f"no header row in {SHEET}"
    mines = {k: dict(ugMt=round(v["ugMt"], 4), totalMt=round(v["totalMt"], 4), units=v["units"])
             for k, v in sorted(acc.items()) if v["totalMt"] > 0}
    out = dict(
        note="Underground share of each mixed mine's FY2025-26 output: portal units whose name says UG are "
             "underground, the rest opencast. Source: CIL_Mine_Closure_Timeline_v5.xlsx, sheet Portal Production Data "
             "(CIL coal production portal, read 11 Oct 2026).",
        mines=mines,
    )
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as f:
        json.dump(out, f, indent=1)
        f.write("\n")
    for k, v in mines.items():
        print(f"{k:55s} ug {v['ugMt']:5.2f} of {v['totalMt']:5.2f} Mt")


if __name__ == "__main__":
    main()

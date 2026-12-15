"""Mines that are not Coal India's (PLAN_V3 data step), for scripts/data/build_data.py.

Inputs (read only):
  data/raw/CIL_Mine_Closure_Timeline_v5.xlsx, sheet "Non-CIL Mines"   reserve on 31 Mar 2024 (Lok Sabha Q.4259)
  data/raw/gem/Global-Coal-Mine-Tracker.xlsx, sheets "Non-closed mines" and "Closed mines"
  data/noncil_gem_overrides.csv                                       reserve-table row -> GEM ID, or "none"

The workbook has no output for these mines (the CIL portal does not report them mine by mine), so the output is
Global Energy Monitor's latest reported production. When one GEM mine covers several reserve-table rows (for
example Singareni's Kalyan Khani OC and its inclines), its production is split across them by reserve. The closure
year is then worked out the same way as the workbook does it for Coal India mines: reserve on 31 Mar 2024, minus two
years of output, divided by output, counted from 1 Apr 2026.

Closed mines: GEM's "Closed mines" rows in India whose owner is not Coal India (Coal India's closed mines come from
Lok Sabha Annexure II, so they are not repeated).
"""
import csv
import math
import os
import re
import sys
import unicodedata
import warnings

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
XLSX = os.path.join(ROOT, "data", "raw", "CIL_Mine_Closure_Timeline_v5.xlsx")
GEM_XLSX = os.path.join(ROOT, "data", "raw", "gem", "Global-Coal-Mine-Tracker.xlsx")
OVERRIDES_CSV = os.path.join(ROOT, "data", "noncil_gem_overrides.csv")

SHEET = "Non-CIL Mines"
FIRST_ROW = 5
GEM_OPEN_SHEET = "Non-closed mines"
GEM_CLOSED_SHEET = "Closed mines"
GEM_COUNTRY = "India"

# Same as scripts/data/v2/build_v2.py: owner text that marks a Coal India mine.
CIL_OWNER_MARKERS = (
    "coal india", "bharat coking coal", "eastern coalfields", "central coalfields", "western coalfields",
    "south eastern coalfields", "mahanadi coalfields", "northern coalfields", "north eastern coalfields",
)

# Matching a reserve-table row to a GEM mine: rapidfuzz token_set_ratio on names with generic words removed, and
# the same state. Below this score a row stays unmatched unless the overrides file names its GEM mine.
MIN_NAME_SCORE = 90
GENERIC = frozenset("colliery project mine mines ug oc ocp ocm incline pit coal opencast open cast block".split())

# Projection start, as in the workbook's Assumptions sheet: output is subtracted for FY2024-25 and FY2025-26.
RESERVE_YEARS_BEFORE_START = 2
START_YEAR_FRAC = 2026 + 3 / 12  # 1 Apr 2026
LONG_HORIZON_YEARS = 200          # the workbook writes "After 2225" past this

# Company codes in the reserve table, by the short name the site shows. Full names are in COMPANY_FULL_NAMES.
COMPANY_BY_CODE = {
    "SCCL": "SCCL", "JSMDCL": "JSMDC", "DVC_T": "DVC", "JKML": "JKML",
    "IISCOJ": "SAIL", "IISCOC": "SAIL", "IISCOR": "SAIL", "SAIL": "SAIL",
    "NTPC_PB": "NTPC", "NTPC_DG": "NTPC", "NTPC_TP": "NTPC", "NTPC_CB": "NTPC", "NTPC_KD": "NTPC",
    "CSPGCL": "CSPGCL", "TGGENCO": "TGGENCO",
    "WBPDCL_B": "WBPDCL", "WBPDCL_BN": "WBPDCL", "WBPDCL_PN": "WBPDCL", "WBPDCL_GB": "WBPDCL", "WBPDCL_T": "WBPDCL",
    "NLCL_II&III": "NLC India", "RRVUNL": "RRVUNL", "OCPL": "OPGC", "DPL": "DPL",
    "TSLWB": "Tata Steel", "TSLJH": "Tata Steel", "CESC": "CESC", "BALCO": "BALCO", "JPVL": "JPVL", "SPL": "Sasan Power",
    "TUML": "Topworth", "RCCPL": "RCCPL", "HIL_GP_IV/4": "Hindalco", "HIL_GP_IV/5": "Hindalco", "HIL_KOC": "Hindalco",
    "SIL": "Sunflag", "AMBUJA": "Ambuja", "BSIL": "BS Ispat", "APMDCL": "APMDC", "KPCL": "KPCL", "UTCL": "UltraTech",
    "SEML": "Sarda Energy", "PSPCL": "PSPCL", "Vedanta": "Vedanta", "THDC": "THDC", "BSMPL": "BSMPL",
    "JPL_IV/1": "Jindal Power", "JPL_IV/2 & 3": "Jindal Power", "AIPL": "AIPL", "JSPL_UC": "JSPL",
    "JSPL_GP IV/6": "JSPL", "NALCO": "NALCO",
}

# Coalfield clusters these mines add to build_data.C: (lat, lon, spread in degrees).
EXTRA_CLUSTERS = {
    "godavari": (18.70, 79.50, 0.35),
    "kashmir": (33.10, 74.80, 0.08),
    "kothagudem": (17.50, 80.70, 0.15),
    "auranga": (23.75, 84.55, 0.08),
    "kutch": (23.70, 68.90, 0.10),
}
EXTRA_COALFIELD_NAMES = {"godavari": "Godavari Valley", "kothagudem": "Godavari Valley (Kothagudem)",
                         "kashmir": "Jammu and Kashmir", "auranga": "Auranga", "kutch": "Kutch (lignite)"}

# State of each coalfield cluster. A mine only takes a cluster in its own state.
STATE_BY_CLUSTER = {
    "raniganj": "West Bengal", "mugma": "Jharkhand", "rajmahal": "Jharkhand", "chitra": "Jharkhand",
    "jharia": "Jharkhand", "s_karanpura": "Jharkhand", "ramgarh": "Jharkhand", "n_karanpura": "Jharkhand",
    "w_bokaro": "Jharkhand", "e_bokaro": "Jharkhand", "giridih": "Jharkhand", "daltonganj": "Jharkhand",
    "singrauli": "Madhya Pradesh", "chandrapur": "Maharashtra", "ballarpur": "Maharashtra", "wani": "Maharashtra",
    "nagpur": "Maharashtra", "umrer": "Maharashtra", "pench": "Madhya Pradesh", "pathakhera": "Madhya Pradesh",
    "sohagpur": "Madhya Pradesh", "johilla": "Madhya Pradesh", "chirimiri": "Chhattisgarh", "hasdeo": "Chhattisgarh",
    "bisrampur": "Chhattisgarh", "korba": "Chhattisgarh", "mand": "Chhattisgarh", "talcher": "Odisha",
    "ib_valley": "Odisha", "makum": "Assam", "godavari": "Telangana", "kothagudem": "Telangana",
    "kashmir": "Jammu and Kashmir", "auranga": "Jharkhand", "kutch": "Gujarat",
}

# Fallback cluster by state, for a mine with no GEM position.
CLUSTER_BY_STATE = {
    "Telangana": "godavari", "J & K": "kashmir", "Jharkhand": "jharia", "West Bengal": "raniganj",
    "Odisha": "talcher", "Chhattisgarh": "mand", "Madhya Pradesh": "singrauli", "Maharashtra": "wani",
    "Gujarat": "kutch",
}
STATE_NAMES = {"J & K": "Jammu and Kashmir"}
# A GEM point farther than this from every cluster centre gets the state fallback cluster.
MAX_CLUSTER_KM = 90.0
EARTH_RADIUS_KM = 6371.0088


def _tokens(text):
    t = unicodedata.normalize("NFKD", str(text or ""))
    t = "".join(ch for ch in t if not unicodedata.combining(ch)).lower()
    return re.sub(r"[^a-z0-9]+", " ", t).split()


def name_key(text):
    words = [w for w in _tokens(text) if w not in GENERIC]
    return " ".join(words or _tokens(text))


ROMAN = {"i": "1", "ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6", "vii": "7", "viii": "8", "ix": "9", "x": "10"}


def numbers_of(text):
    """The numbers in a name, roman numerals included: "Ramagundam-OC 3 & OC III" gives {"3"}."""
    out = set()
    for w in _tokens(text):
        out.update(re.findall(r"\d+", w))
        if w in ROMAN:
            out.add(ROMAN[w])
    return frozenset(out)


def state_key(text):
    return " ".join(_tokens(STATE_NAMES.get(text, text)))


def haversine_km(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def _num(x):
    return float(x) if isinstance(x, (int, float)) and not isinstance(x, bool) else None


def _is_cil(owner_text):
    t = (owner_text or "").lower()
    return any(m in t for m in CIL_OWNER_MARKERS)


def read_reserve_rows(path=XLSX):
    import openpyxl
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        ws = openpyxl.load_workbook(path, read_only=True, data_only=True)[SHEET]
        rows = list(ws.iter_rows(min_row=FIRST_ROW - 1, values_only=True))
    header = [str(c or "").strip() for c in rows[0]]
    if header[:3] != ["No.", "Company", "Mine"]:
        sys.exit(f"Unexpected header in sheet '{SHEET}': {header[:4]}")
    out = []
    for r in rows[1:]:
        if r[0] is None:
            continue
        out.append(dict(no=str(r[0]).strip(), code=str(r[1]).strip(), name=str(r[2]).strip(),
                        state=str(r[3]).strip(), type=str(r[4]).strip(), reserve2024=_num(r[5])))
    return out


def read_gem(path=GEM_XLSX):
    """Return (open, closed): GEM's India mines whose owner is not Coal India, one record per GEM ID."""
    import openpyxl
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        sheets = {s: list(wb[s].iter_rows(values_only=True)) for s in (GEM_OPEN_SHEET, GEM_CLOSED_SHEET)}

    def parse(rows, sheet):
        h = {str(k).strip(): i for i, k in enumerate(rows[0]) if k is not None}
        need = ["GEM Mine ID", "Country / Area", "Mine Name", "Mine Name AKAs", "Owners", "Parent Company",
                "State, Province", "Latitude", "Longitude", "Mine Type"]
        for k in need:
            if k not in h:
                sys.exit(f"GEM sheet '{sheet}': no column '{k}'")
        opt = {k: h.get(k) for k in ("Production (Mtpa)", "Year of Production", "Capacity (Mtpa)",
                                      "GEM Coal Mine Methane Emissions Estimate (MCM/yr)", "Prefecture, District")}
        best = {}
        rank = {"Operating": 0, "Mothballed": 1, "Proposed": 2, "Shelved": 3, "Cancelled": 4, "Retired": 5}
        for r in rows[1:]:
            if r[h["Country / Area"]] != GEM_COUNTRY:
                continue
            if _is_cil(f"{r[h['Owners']] or ''} {r[h['Parent Company']] or ''}"):
                continue
            lat, lon = _num(r[h["Latitude"]]), _num(r[h["Longitude"]])
            if lat is None or lon is None:
                continue
            gid = str(r[h["GEM Mine ID"]]).strip()
            status = r[h["Status"]] if "Status" in h else "Closed"  # the closed sheet has no Status column
            rk = rank.get(status, 9)
            if gid in best and best[gid]["rank"] <= rk:
                continue

            def o(k):
                return r[opt[k]] if opt[k] is not None else None
            akas = [a.strip() for a in re.split(r"[;,\n]", r[h["Mine Name AKAs"]] or "") if a.strip()]
            name = str(r[h["Mine Name"]]).strip()
            best[gid] = dict(
                id=gid, name=name, akas=akas, status=status, rank=rk, owner=(r[h["Owners"]] or "").strip(),
                state=(r[h["State, Province"]] or "").strip(), lat=lat, lon=lon, mineType=r[h["Mine Type"]],
                production=_num(o("Production (Mtpa)")), productionYear=_num(o("Year of Production")),
                methane=_num(o("GEM Coal Mine Methane Emissions Estimate (MCM/yr)")),
                district=(str(o("Prefecture, District")).strip() if o("Prefecture, District") else None),
                keys=sorted({name_key(n) for n in [name, *akas]}),
            )
        return best

    return parse(sheets[GEM_OPEN_SHEET], GEM_OPEN_SHEET), parse(sheets[GEM_CLOSED_SHEET], GEM_CLOSED_SHEET)


def read_overrides(path=OVERRIDES_CSV):
    if not os.path.exists(path):
        return {}
    out = {}
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            no = (row.get("reserve_row") or "").strip()
            if no and not no.startswith("#"):
                out[no] = (row.get("gem_id_or_none") or "").strip()
    return out


def match_rows(rows, gem, overrides):
    """Return {reserve row no: GEM record or None} and the report rows."""
    from rapidfuzz import fuzz
    out, report = {}, []
    for r in rows:
        if r["no"] in overrides:
            gid = overrides[r["no"]]
            g = None if gid.lower() in ("", "none") else gem.get(gid)
            if gid.lower() not in ("", "none") and g is None:
                sys.exit(f"noncil_gem_overrides.csv: row {r['no']} names {gid}, not a non-Coal India GEM mine in India")
            out[r["no"]] = g
            report.append((r, g, "override", ""))
            continue
        mk = name_key(r["name"])
        cands = []
        for g in gem.values():
            if state_key(g["state"]) != state_key(r["state"]):
                continue
            # "Kakatiya Khani-OC II" is not "Kakatiya Khani-5 &5A": the numbers in the names must agree.
            nums = numbers_of(r["name"])
            keys = [k for k in g["keys"] if numbers_of(k) == nums]
            if not keys:
                continue
            score = max(fuzz.token_set_ratio(mk, k) for k in keys)
            # token_set_ratio gives 100 when one name's words are a subset of the other's ("1" in "Gare Palma IV 1"),
            # so the plain ratio breaks ties and must also be fair.
            plain = max(fuzz.ratio(mk, k) for k in keys)
            cands.append((score, plain, g))
        cands.sort(key=lambda c: (-c[0], -c[1], c[2]["rank"], c[2]["id"]))
        if cands and cands[0][0] >= MIN_NAME_SCORE and cands[0][1] >= 50:
            out[r["no"]] = cands[0][2]
            report.append((r, cands[0][2], "name+state", f"{cands[0][0]:.0f}/{cands[0][1]:.0f}"))
        else:
            out[r["no"]] = None
            near = f"closest {cands[0][2]['id']} {cands[0][2]['name']} {cands[0][0]:.0f}/{cands[0][1]:.0f}" if cands else ""
            report.append((r, None, "none", near))
    return out, report


def cluster_for(lat, lon, state, clusters):
    """Nearest cluster centre within MAX_CLUSTER_KM, else the state's cluster, else the nearest centre."""
    st = STATE_NAMES.get(state, state)
    if lat is not None:
        same = {k: c for k, c in clusters.items() if STATE_BY_CLUSTER.get(k) == st} or clusters
        dist = sorted((haversine_km(lat, lon, c[0], c[1]), k) for k, c in same.items())
        if dist[0][0] <= MAX_CLUSTER_KM or state not in CLUSTER_BY_STATE:
            return dist[0][1]
    return CLUSTER_BY_STATE.get(state, "raniganj")


def runout(reserve2024, rate):
    """(reserve left on 31 Mar 2026, years left, run-out year or 'After 2225' or None, status) as in the workbook."""
    if reserve2024 is None:
        return None, None, None, "No reserve reported"
    if rate is None or rate <= 0:
        return reserve2024, None, None, "Not producing"
    left = reserve2024 - RESERVE_YEARS_BEFORE_START * rate
    if left <= 0:
        return round(left, 4), 0.0, int(START_YEAR_FRAC), "Past reported reserve"
    years = left / rate
    if years > LONG_HORIZON_YEARS:
        return round(left, 4), round(years, 2), f"After {int(START_YEAR_FRAC) + LONG_HORIZON_YEARS - 1}", "Producing"
    return round(left, 4), round(years, 2), int(START_YEAR_FRAC + years), "Producing"


def build(clusters, slug, proj, jitter, band_for, num):
    """Return (mines, timeline, closed, report). `clusters` is build_data.C plus EXTRA_CLUSTERS (updated in place)."""
    for k, v in EXTRA_CLUSTERS.items():
        if v is not None:
            clusters.setdefault(k, v)
    rows = read_reserve_rows()
    gem_open, gem_closed = read_gem()
    matched, report = match_rows(rows, gem_open, read_overrides())

    # Production split: a GEM mine matched by several rows shares its production by reserve.
    by_gem = {}
    for r in rows:
        g = matched[r["no"]]
        if g is not None:
            by_gem.setdefault(g["id"], []).append(r)

    def share_of(r):
        """This row's share of its GEM mine: 1, or its share of the group's reserve."""
        group = by_gem[matched[r["no"]]["id"]]
        if len(group) == 1:
            return 1.0
        total = sum((x["reserve2024"] or 0) for x in group)
        return (r["reserve2024"] or 0) / total if total > 0 else 1 / len(group)

    def rate_for(r):
        g = matched[r["no"]]
        if g is None or g["production"] is None or g["status"] != "Operating":
            return None, None
        return g["production"] * share_of(r), ("gem" if len(by_gem[g["id"]]) == 1 else "gem_split")

    base_counts = {}
    for r in rows:
        b = slug(COMPANY_BY_CODE.get(r["code"], r["code"]), r["name"])
        base_counts[b] = base_counts.get(b, 0) + 1

    mines, timeline = [], {}
    for r in rows:
        if matched[r["no"]] is None and r["reserve2024"] is None:
            # No position, reserve or output in any source (J&K Minerals' two mines): nothing to show, so left out.
            continue
        co = COMPANY_BY_CODE.get(r["code"], r["code"])
        mid = slug(co, r["name"])
        dup = base_counts[mid] > 1
        if dup:
            mid = slug(co, f"{r['name']} {r['type']}")
        g = matched[r["no"]]
        state = STATE_NAMES.get(r["state"], r["state"])
        rate, rate_src = rate_for(r)
        left, years, year, status = runout(r["reserve2024"], rate)
        if g is not None:
            cl = cluster_for(g["lat"], g["lon"], r["state"], clusters)
            # Rows that share one GEM mine are nudged up to 0.01 degrees (about 1 km) apart so their dots do not sit
            # on top of each other; lat and lon are the nudged point, so x and y stay their projection.
            dx, dy = jitter(f"noncil|{mid}", 0.01) if len(by_gem[g["id"]]) > 1 else (0.0, 0.0)
            lat, lon = round(g["lat"] + dy, 4), round(g["lon"] + dx, 4)
            x, y = proj(lon, lat)
        else:
            cl = cluster_for(None, None, r["state"], clusters)
            la, lo, spread = clusters[cl]
            dx, dy = jitter(f"noncil|{mid}", spread)
            x, y = proj(lo + dx, la + dy)
        label = str(year) if isinstance(year, int) else (year if isinstance(year, str) else "No date")
        mines.append(dict(
            id=mid, wbId=f"N{r['no']}", name=r["name"], company=co, state=state, type=r["type"],
            band=band_for(year, status), runoutYear=year if isinstance(year, int) else None, runoutLabel=label,
            status=status, field=cl, x=round(x, 1), y=round(y, 1), modelled=False, coalIndia=False,
            gemId=g["id"] if g else None, lat=lat if g else None, lon=lon if g else None,
            gemMethaneMm3=None if g is None or g["methane"] is None else round(g["methane"] * share_of(r), 3),
            district=g["district"] if g else None,
        ))
        timeline[mid] = dict(
            wbId=f"N{r['no']}", reserve2024Mt=num(r["reserve2024"]), reserveLeft2026Mt=num(left),
            outputMt=dict(fy2324=None, fy2425=None, fy2526=None), targetFy2627Mt=None,
            rateUsedMtPerYr=num(rate), yearsLeft=years, runoutYear=year if isinstance(year, int) else None,
            runoutLabel=label, status=status, yearAtTarget=None, ecCapacityMtPerYr=None, yearAtEc=None,
            note=_note(g, rate_src, len(by_gem[g["id"]]) if g else 0),
        )

    closed = []
    for g in sorted(gem_closed.values(), key=lambda g: g["id"]):
        if g["id"] in gem_open:
            continue
        cl = cluster_for(g["lat"], g["lon"], g["state"], clusters)
        x, y = proj(g["lon"], g["lat"])
        owner = re.sub(r"\s*\[[^\]]*\]", "", g["owner"]).split(";")[0].strip() or "Unknown owner"
        closed.append(dict(name=re.sub(r"\s+Coal Mines?$", "", g["name"]), company=_short_owner(owner), field=cl,
                           x=round(x, 1), y=round(y, 1), state=g["state"] or STATE_BY_CLUSTER.get(cl, "")))
    return mines, timeline, closed, report


def _short_owner(owner):
    for k, v in (("Singareni", "SCCL"), ("Tata Steel", "Tata Steel"), ("Steel Authority", "SAIL"), ("NTPC", "NTPC"),
                 ("NLC", "NLC India"), ("Gujarat", "Gujarat govt."), ("Adani", "Adani")):
        if k.lower() in owner.lower():
            return v
    return owner


def _note(g, rate_src, n_rows):
    if g is None:
        return "Not found in the Global Coal Mine Tracker; no output, so no closure year."
    yr = f" ({int(g['productionYear'])})" if g.get("productionYear") else ""
    if rate_src == "gem":
        return f"Output: GEM production{yr}, {g['id']} {g['name']}."
    if rate_src == "gem_split":
        return f"Output: GEM production{yr} for {g['id']} {g['name']}, split by reserve across {n_rows} rows."
    return f"GEM {g['id']} {g['name']} is {g['status']} with no reported production."


REPORT_COLUMNS = ["reserve_row", "company", "mine", "state", "type", "reserve_2024_mt", "matched", "gem_id", "gem_name",
                  "gem_status", "gem_production_mt", "rule", "note"]


def write_report(report, path):
    with open(path, "w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(REPORT_COLUMNS)
        for r, g, rule, note in report:
            w.writerow([r["no"], r["code"], r["name"], r["state"], r["type"], r["reserve2024"] if r["reserve2024"] is not None else "",
                        "yes" if g else "no", g["id"] if g else "", g["name"] if g else "", g["status"] if g else "",
                        g["production"] if g and g["production"] is not None else "", rule, note])

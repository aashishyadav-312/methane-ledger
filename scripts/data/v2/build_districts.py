"""Build src/generated/v2/districts_v2.json: district boundaries of the coal states, in map units (PLAN_V2_1 follow-up).

Input:  data/geo/coal_districts.geojson   one feature per district (properties st_nm, district), simplified.
Output: src/generated/v2/districts_v2.json  {states: {<state name>: [{name, d}]}}, paths projected with the v1 projection.

The state view loads this file on demand, so it is not part of the home's bundle.

To rebuild the GeoJSON from fresh per-state files (Census 2011 districts, one `<state>.geojson` per state, each
feature with `st_nm` and `district`): python3 scripts/data/v2/build_districts.py --from <dir>

Run from the repo root: python3 scripts/data/v2/build_districts.py
"""
import glob
import json
import os
import sys

from shapely.geometry import mapping, shape

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
sys.path.insert(0, os.path.join(ROOT, "scripts", "data"))

import build_data as v1  # noqa: E402  (projection and the path writer)

GEO = os.path.join(ROOT, "data", "geo", "coal_districts.geojson")
OUT = os.path.join(ROOT, "src", "generated", "v2", "districts_v2.json")
GEO_SIMPLIFY_DEG = 0.02   # the committed GeoJSON
PATH_SIMPLIFY_DEG = 0.02  # the map paths
MIN_RING_DEG2 = 0.004     # drop islets


def prepare(src_dir):
    feats = []
    for p in sorted(glob.glob(os.path.join(src_dir, "*.geojson"))):
        for f in json.load(open(p))["features"]:
            g = shape(f["geometry"]).simplify(GEO_SIMPLIFY_DEG, preserve_topology=True)
            feats.append({"type": "Feature",
                          "properties": {"st_nm": f["properties"]["st_nm"], "district": f["properties"]["district"]},
                          "geometry": mapping(g)})
    with open(GEO, "w") as fh:
        json.dump({"type": "FeatureCollection", "features": feats}, fh, separators=(",", ":"))
    print(f"{os.path.relpath(GEO, ROOT)}: {len(feats)} districts, {os.path.getsize(GEO)} bytes")


def build():
    states = {}
    for f in json.load(open(GEO))["features"]:
        d = v1.geom_path(shape(f["geometry"]), PATH_SIMPLIFY_DEG, MIN_RING_DEG2)
        if d:
            states.setdefault(f["properties"]["st_nm"], []).append({"name": f["properties"]["district"], "d": d})
    for items in states.values():
        items.sort(key=lambda x: x["name"])
    return {"note": "District boundaries of the coal states, Census 2011, DataMeet community maps.", "states": states}


def main():
    if len(sys.argv) == 3 and sys.argv[1] == "--from":
        prepare(sys.argv[2])
    out = build()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as fh:
        fh.write("{\n" + json.dumps({"note": out["note"]})[1:-1] + ",\n\"states\":{\n")
        fh.write(",\n".join(f"{json.dumps(k)}:{json.dumps(v, separators=(',', ':'))}" for k, v in sorted(out["states"].items())))
        fh.write("\n}}\n")
    print(f"{os.path.relpath(OUT, ROOT)}: {sum(len(v) for v in out['states'].values())} districts, {os.path.getsize(OUT)} bytes")


if __name__ == "__main__":
    main()

# Geography

- `india_outline.geojson`: the India composite boundary, as officially claimed, simplified at 0.02°.
- `coal_states.geojson`: the ten coal-bearing states (property `ST_NM`), simplified at 0.02°.

Source: DataMeet community maps (https://github.com/datameet/maps), based on Survey of India boundaries. Credit
"DataMeet" on the Sources page and check the licence in that repository before publishing.
- `coal_districts.geojson`: the districts of the ten coal states (properties `st_nm`, `district`), Census 2011 boundaries,
  simplified at 0.02°. Per-state files taken from https://github.com/udit-001/india-maps-data (a repackaging of the
  DataMeet district maps); built into `src/generated/v2/districts_v2.json` by `scripts/data/v2/build_districts.py`.
  Check the DataMeet licence before publishing, as for the other files.

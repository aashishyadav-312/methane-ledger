/*
 * District boundaries of a coal state, loaded when its view opens (the file is about 200 kB, so it is not in the
 * home's bundle). Built by scripts/data/v2/build_districts.py.
 */
import { useEffect, useState } from 'react';

export interface DistrictPath {
  name: string;
  d: string;
}

interface DistrictsFile {
  states: Record<string, DistrictPath[]>;
}

let loading: Promise<DistrictsFile> | null = null;

function loadFile(): Promise<DistrictsFile> {
  loading ??= import('../../generated/v2/districts_v2.json').then((m) => m.default as unknown as DistrictsFile);
  return loading;
}

/** The districts of a state (by its name in the map data), or an empty list while loading and for an unknown state. */
export function useDistricts(stateName: string | null): readonly DistrictPath[] {
  const [loaded, setLoaded] = useState<{ state: string; items: DistrictPath[] } | null>(null);
  useEffect(() => {
    if (stateName === null) return;
    let live = true;
    loadFile()
      .then((f) => {
        if (live) setLoaded({ state: stateName, items: f.states[stateName] ?? [] });
      })
      .catch(() => {
        // The lines are decoration: without them the view still works.
      });
    return () => {
      live = false;
    };
  }, [stateName]);
  return loaded !== null && loaded.state === stateName ? loaded.items : EMPTY;
}

const EMPTY: readonly DistrictPath[] = [];

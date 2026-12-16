import { useEffect, useState, useSyncExternalStore } from 'react';
import { getOverrides, subscribe as subscribeOverrides } from '../../state/session';
import type { MineV2 } from '../contracts';
import type { CaptureIndex } from './filters';

/**
 * Every mine's capture status and break-even, built after the first paint. The model loads in its own chunk, so the
 * home's first paint does not wait for it. Null until it is ready. It is rebuilt when uploaded values change.
 */
export function useCaptureIndex(mines: readonly MineV2[]): CaptureIndex | null {
  const overrides = useSyncExternalStore(subscribeOverrides, getOverrides, getOverrides);
  const [index, setIndex] = useState<CaptureIndex | null>(null);
  useEffect(() => {
    let live = true;
    void import('./model').then((m) => {
      if (live) setIndex(m.captureIndex(mines, overrides));
    });
    return () => {
      live = false;
    };
  }, [mines, overrides]);
  return index;
}

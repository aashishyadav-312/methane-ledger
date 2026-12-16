import { describe, expect, it } from 'vitest';
import { compareBase, modelMines } from '../../../src/v2/pages/compare/entries';
import {
  DEFAULT_PRICE_USD_PER_T,
  decodeFilters,
  encodeFilters,
  findHref,
  findMines,
  statesOf,
  summarySentence,
  type FindFilters,
} from '../../../src/v2/find/filters';
import { buildCaptureIndex } from '../../../src/v2/find/model';
import { forgetList, rememberList, returnHrefFor } from '../../../src/v2/find/returnTo';
import { listMinesV2 } from '../../../src/v2/map/data';

const mines = listMinesV2();
const states = statesOf(mines);
const index = buildCaptureIndex(mines, {});
const base = compareBase({});
const compare = modelMines(base, base.defaults, {});
const filters = (patch: Partial<FindFilters> = {}): FindFilters => ({
  show: 'works',
  priceUsdPerT: DEFAULT_PRICE_USD_PER_T,
  state: null,
  type: null,
  ...patch,
});

describe('find filters in the link', () => {
  it('round-trips through the query', () => {
    const f = filters({ show: 'pays', priceUsdPerT: 22.5, state: states[0], type: 'UG' });
    expect(decodeFilters(encodeFilters(f), states)).toEqual(f);
  });

  it('falls back to the defaults on unknown values', () => {
    const q = new URLSearchParams('show=nope&p=-4&state=Atlantis&type=XX');
    expect(decodeFilters(q, states)).toEqual(filters());
  });

  it('matches a state whatever its case, and keeps the price key the mine page reads', () => {
    expect(decodeFilters(new URLSearchParams(`state=${states[0].toUpperCase()}`), states).state).toBe(states[0]);
    expect(findHref({ show: 'pays', priceUsdPerT: 15 })).toBe('#/find?show=pays&p=15');
  });
});

describe('capture index', () => {
  it('gives every operating mine a status', () => {
    expect(index.byId.size).toBe(mines.length);
  });

  it('agrees with the Compare page on which mines work and their break-evens', () => {
    const works = [...index.byId.entries()].filter(([, c]) => c.kind === 'works');
    expect(works).toHaveLength(compare.rows.length);
    for (const row of compare.rows) {
      const c = index.byId.get(row.id);
      expect(c?.kind).toBe('works');
      if (c?.kind === 'works') expect(c.breakevenUsdPerT).toBe(row.breakevenUsdPerT);
    }
  });

  it('says opencast for every opencast mine the model cannot run', () => {
    for (const m of mines) {
      const c = index.byId.get(m.id)!;
      if (m.type === 'OC' && c.kind !== 'works' && c.kind !== 'no_output') expect(c.kind).toBe('opencast');
    }
  });
});

describe('findMines', () => {
  it('lists the mines that pay, cheapest first, all at or under the price', () => {
    const { rows, counts } = findMines(mines, index, filters({ show: 'pays' }));
    expect(rows).toHaveLength(counts.pays);
    const be = rows.map((r) => (r.capture.kind === 'works' ? r.capture.breakevenUsdPerT : NaN));
    expect(be).toEqual([...be].sort((a, b) => a - b));
    for (const b of be) expect(b).toBeLessThanOrEqual(DEFAULT_PRICE_USD_PER_T);
    // At the default settings AMP Colliery and Moonidih both pay without credits (break-even below zero).
    expect(rows.slice(0, 2).map((r) => r.mine.id)).toEqual(['bccl-amp-colliery', 'bccl-moonidih']);
  });

  it('lists more mines at a higher price', () => {
    const low = findMines(mines, index, filters({ show: 'pays', priceUsdPerT: 10 })).counts.pays;
    const high = findMines(mines, index, filters({ show: 'pays', priceUsdPerT: 40 })).counts.pays;
    expect(high).toBeGreaterThan(low);
  });

  it('keeps to the state and type, and counts within them', () => {
    const state = 'West Bengal';
    const { rows, counts } = findMines(mines, index, filters({ show: 'all', state, type: 'UG' }));
    expect(rows.length).toBe(mines.filter((m) => m.state === state && m.type === 'UG').length);
    expect(rows.every((r) => r.mine.state === state && r.mine.type === 'UG')).toBe(true);
    expect(counts.all).toBe(rows.length);
    expect(counts.works).toBeLessThanOrEqual(counts.all);
  });

  it('puts the mines where capture works first in the full list', () => {
    const { rows, counts } = findMines(mines, index, filters({ show: 'all' }));
    expect(rows.slice(0, counts.works).every((r) => r.capture.kind === 'works')).toBe(true);
    expect(rows.slice(counts.works).every((r) => r.capture.kind !== 'works')).toBe(true);
  });
});

describe('summarySentence', () => {
  it('reads as one plain sentence for each list', () => {
    const counts = { all: 311, works: 58, pays: 4 };
    expect(summarySentence(filters({ show: 'pays' }), counts, '$15')).toBe(
      '4 of the 58 mines where capture works pay at $15 a tonne.',
    );
    expect(summarySentence(filters({ show: 'works', state: 'Jharkhand' }), counts, '$15')).toBe(
      'Capture works at 58 of 311 operating mines in Jharkhand. 4 of them pay at $15 a tonne.',
    );
    expect(summarySentence(filters({ show: 'pays', state: 'Assam' }), { all: 2, works: 0, pays: 0 }, '$15')).toBe(
      'No mines in Assam can capture their methane.',
    );
    expect(summarySentence(filters({ show: 'all', type: 'OC' }), { all: 3, works: 0, pays: 0 }, '$15')).toBe(
      '3 operating opencast mines. Capture works at 0 of them.',
    );
  });
});

describe('return to the list', () => {
  it('only the mine the list opened goes back to it', () => {
    rememberList('#/find?show=pays&p=15', 'bccl-moonidih');
    expect(returnHrefFor('bccl-moonidih')).toBe('#/find?show=pays&p=15');
    expect(returnHrefFor('other')).toBeNull();
    forgetList();
    expect(returnHrefFor('bccl-moonidih')).toBeNull();
  });
});

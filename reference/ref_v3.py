"""Methane Ledger v3 reference: the cheapest project at a mine.

v2 treats every stream that qualifies, each with its rule-table technology and its own equipment. v3 asks what a
developer would build, because the question the tool answers is "what is the lowest credit price at which a project
at this mine breaks even?":

1. Equipment reuse. Drained gas stops at closure and gas from the sealed mine starts the year after, so when both go
   to the same technology the after-closure stream reuses the drained-gas engines (or flare) and pays only for
   capacity above it (`reuse_mm3`, read by ref_v1_1.flows_buildup).
2. Stream choice. Each stream is treated only if it lowers the break-even. Drained gas and after-closure gas may go to
   engines or a flare (where the gas is strong enough); ventilation air goes to an oxidiser or is left out. Every
   combination is costed and the lowest break-even wins; on a tie the earlier combination wins, and the first is the
   rule-table project with every stream in. A stream with a technology override stays in with that technology.

Run from the repo root: python3 reference/ref_v3.py  (writes tests/golden/design_v3.json)."""
import copy, itertools, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cmm_model as M
from cmm_model import Settings
import ref_v1 as R
import ref_v1_1 as C
import ref_v2 as V2
from ref_v1 import r6

OUT = os.path.join(HERE, '..', 'tests', 'golden', 'design_v3.json')


def options(s, fixed):
    """The choices for one stream; None leaves it out. Power offtake is assumed, as in v2."""
    if fixed or s.mandated_destruction:
        return [s.tech]
    if s.kind == 'vam':
        return [s.tech, None]
    other = 'flare' if s.tech == 'power' else 'power'
    alts = [other] if s.conc >= M.TECH[other]['min_conc'] else []
    return [s.tech] + alts + [None]


def apply(streams, choice):
    out = []
    for s, o in zip(streams, choice):
        if o is None:
            continue
        c = copy.copy(s); c.tech = o; c.reuse_mm3 = 0.0
        out.append(c)
    d = next((s for s in out if s.kind == 'drained'), None)
    for s in out:
        if s.kind == 'amm' and d is not None and d.tech == s.tech:
            s.reuse_mm3 = max(d.volumes) * d.capture_eff
    return out


def design(streams, st, Cp, fixed=()):
    combos = list(itertools.product(*[options(s, s.kind in fixed) for s in streams]))
    reference = apply(streams, combos[0])
    all_be = C.breakeven_buildup(reference, st, Cp)
    best, best_be = reference, all_be
    for ch in combos[1:]:
        ss = apply(streams, ch)
        if not ss:
            continue
        be = C.breakeven_buildup(ss, st, Cp)
        if be < best_be - 1e-9:
            best, best_be = ss, be
    return best, all_be


def case(streams, st, fixed=()):
    chosen, all_be = design(streams, st, C.COST_DEFAULT, fixed)
    s = C.summary(chosen, st, C.COST_DEFAULT)
    kinds = {x.kind: x.tech for x in chosen}
    return dict(breakeven=s['breakeven'], all_streams_breakeven=all_be, capex=s['capex'], er_total=s['er_total'],
                npv_at_15=s['npv_at_15'], streams={k: kinds.get(k) for k in ('drained', 'vam', 'amm')})


def main():
    st = Settings()
    cases = dict(
        moonidih_record_2034=case(R.moonidih_case(st, active=8), st),
        moonidih_record_2030=case(R.moonidih_case(st, active=4), st),
        moonidih_record_2027=case(R.moonidih_case(st, active=1), st),
    )
    for mine_id in ('bccl-amp-colliery', 'ecl-jhanjra-project-colliery', 'ecl-khottadih-ug', 'ccl-dhori-khas-ug',
                    'ecl-belbaid-colliery', 'bccl-maheshpur'):
        est, streams = V2.estimate(mine_id, st)
        if est['modelStatus'] == 'ok':
            cases[mine_id] = case(streams, st)
    years = list(range(st.start_year, st.start_year + st.crediting_years))
    curve = {tech: {y: case(R.moonidih_case(st, active=y - st.start_year + 1, tech=tech), st,
                            fixed=('drained', 'amm'))['breakeven'] for y in years} for tech in ('power', 'flare')}
    out = dict(note='The cheapest project at each mine (v3): equipment reuse after closure, and each stream treated only '
                    'if it lowers the break-even. India cost build-up defaults (ref_v1_1.COST_DEFAULT).',
               cases=cases, moonidih_record_curve=curve)
    json.dump(r6(out), open(OUT, 'w'), indent=1)
    for k, v in cases.items():
        print(f"{k:32s} be ${v['breakeven']:7.2f}  all streams ${v['all_streams_breakeven']:7.2f}  {v['streams']}")


if __name__ == '__main__':
    main()

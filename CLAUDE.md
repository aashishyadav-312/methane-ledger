# Methane Ledger

A static website (Vite, React, TypeScript, GitHub Pages) that shows India's coal mines on a map and answers one
question for each: at what carbon credit price does capturing its methane at least break even? Its readers are policy
and mine-planning people, not carbon traders.

## Branches

| Branch | What it is | Served at |
|---|---|---|
| `v3` | The live site. New work starts here and its PRs go here. | `/methane-ledger/` |
| `v2` | Older version, kept so its links still work | `/methane-ledger/v2/` |
| `main` | Version 1, kept the same way. It is also GitHub's default branch, so a fresh clone lands on it. | `/methane-ledger/v1/` |

- If you are on `main` or `v2` and the task is about the live site, switch to a branch cut from `origin/v3` first.
  The rest of this file describes `v3`.
- A merge into any of the three rebuilds the public site. Each push runs that branch's own
  `.github/workflows/deploy.yml`, so keep the three copies identical.
- Change these branches through PRs, not direct pushes. Merge when CI is green and the owner has given the go-ahead; a
  standing go-ahead counts.

## How to work

- Do what was asked. If you notice other work worth doing, list it at the end and leave it alone.
- Run the tests for what you changed, once, and `npm run check` once at the end. Don't benchmark, compare old and new,
  or re-run passing tests unless asked.
- For a bug that is hard to reproduce, or a risky change such as the deploy workflow or the break-even model, check as
  much as you need to.
- For visual work, look over the whole page at desktop and phone width and fix anything crowded, clipped or
  overlapping. Two rounds at most.
- Check what other agents, old plans and old notes claim against the code before relying on it.
- Ask before adding an npm dependency.

## Where things are

- `src/v2/`: the live site's interface (the folder kept its name when v3 began). `src/v2/contracts.ts` holds the types
  its folders share, so a changed signature needs every user updated in the same PR.
- `src/pages/` and `src/components/`: written for version 1, but `src/v2/` imports from them. Check for those imports
  before changing or deleting anything there.
- `src/model/`: the break-even model. It imports nothing from React or the browser.
- `reference/` (Python) and `tests/golden/`: the source of truth for the model. If a golden test fails, fix the
  TypeScript. Change these two only when the task is to change the model itself: edit the Python, then run
  `npm run golden`. `reference/ref_v3.py` and `tests/golden/design_v3.json` cover the v3 defaults (each mine gets its
  cheapest project).
- `data/raw/`: original source files, read only. The scripts in `scripts/data/` turn them into `src/generated/`, so
  change the script rather than the generated file.
- `docs/DESIGN.md` and `docs/DESIGN_V2.md`: colours, type, motion and copy rules. The site has moved on in places, such
  as the menu, so where they differ from the live site, the site is right. `design/` holds mockups, not app code.
- `docs/PLAN_V1.md`, `docs/PLAN_V2.md`, `docs/PLAN_V2_1.md` and `docs/SPEC_V1.md`: finished build plans, kept because
  code comments cite their appendices. Look up a cited section when you need it. Their steps, models, branch names and
  working rules no longer apply.
- `.claude/skills/huashu-art-motion/`: a third-party skill for animation, with only some of its reference files.

## Model and copy conventions

- Put units in names (`ch4Mm3`, `capexUsd`, `priceUsdPerT`).
- Every model number comes from `data/` or `src/model/constants.ts`, with its source.
- Numbers in site text are computed from the data, never typed in, so they stay right when the data changes.
- Site text uses sentence case, plain words and no em dashes, and spells out an acronym on first use on each page.
- Never present more or longer mining as a benefit.
- Call general figures "industry standard", never "dummy", and say that real mine data works best.

## Commands

- `npm run check`: typecheck, lint, unit tests and build
- `npx vitest run <path>`: chosen unit tests
- `npm run build && npx playwright test e2e/v2/<file>`: browser tests, which run against the built site. Only `e2e/v2`
  applies here; the specs directly in `e2e/` are for version 1.
- `npm run shots -- --step <name> --only a,b`: screenshots of views listed in `scripts/shots.config.json`, saved in
  `shots/step-<name>/`
- `npm run golden:check`: rerun the Python reference and confirm the golden files are unchanged
- `npm run data`: rebuild the base mine data and underground shares (run `npm run py:setup` once first). Then
  `.venv/bin/python scripts/data/v2/build_v2.py` rebuilds the mine list the live site reads.

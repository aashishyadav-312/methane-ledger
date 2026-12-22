# Methane Ledger v2.1: feedback fixes (phone, results, search, area view, map)

> **Finished.** Kept for reference because code comments cite its sections. Its steps, model and effort choices, branch
> names and working rules no longer apply; `CLAUDE.md` has the current ones.

v2 is live at `https://aashishyadav-312.github.io/methane-ledger/v2/`. This plan fixes the first round of owner feedback.
One Claude Code session (Sonnet 5.5, effort high) does it in three PRs, A, B and C, in that order. Each PR is merged
into `v2` after its CI is green, and each merge redeploys `/v2/`.

Start prompt:

```text
Read docs/PLAN_V2_1.md in full and do it: PRs A, B and C in order, each merged into v2 after green CI, then the final
check. Do not ask me anything. Report at the end in at most 20 lines.
```

## Rules

1. The PLAN_V2 Global rules still hold, with the changes below. Read `docs/PLAN_V2.md` Global rules only. Read
   `docs/DESIGN_V2.md` sections only where an item names them.
2. **No subagents. You own every path this plan names.** You may edit any file under `src/v2/**`, `e2e/v2/**`,
   `tests/ui/v2/**`, `tests/data/v2/**`, `scripts/data/v2/**`, `src/generated/v2/**`, `src/app/router.ts` and
   `src/app/App.tsx`. Do not touch `src/model/**` (except add-only to `types.ts`), `reference/**`, `tests/golden/**` or v1 pages.
3. **Environment facts, learnt in the v2 run:**
   - A branch named `v2/...` cannot exist next to `v2`. Use `v2-1-a-search`, `v2-1-b-results`, `v2-1-c-map`.
   - `gh pr create` and `gh pr merge` fail (GraphQL is blocked). Open PRs with
     `gh api repos/aashishyadav-312/methane-ledger/pulls -f title=... -f head=<branch> -f base=v2 -f body=...`.
   - Merge with the GitHub MCP tool `merge_pull_request` (squash, `expectedHeadSha` = the PR head) only when the PR's
     `check` run is `success`. Read check runs with `pull_request_read` `get_check_runs`; read a failed job with
     `get_job_logs` (`tail_lines` 40). Wait for CI with a `Monitor` until-loop on
     `gh api repos/aashishyadav-312/methane-ledger/commits/<sha>/check-runs --jq '.check_runs[0].conclusion'`, never with `sleep`.
   - `e2e/v2/map.spec.ts` "wheel zoom" is timing-sensitive on CI. If it alone fails, re-run the job once
     (`gh api -X POST repos/aashishyadav-312/methane-ledger/actions/runs/<run>/rerun-failed-jobs`). Do not loosen it further.
   - Never force-push. To sync a branch with `v2`, merge `origin/v2` into it.
4. **Budget:** at most 4 screenshots per PR (device scale 1, phone shots at 390×844). Run single specs while
   working; run `npm run check` and `npx playwright test e2e/v2` (wrap in `timeout 600`) once before each PR.
5. Copy rules: sentence case, no em dashes, no all-caps, no "→", every number computed (DESIGN_V2 "Copy").
   Every new timing, size and colour goes into `src/v2/motion/tokens.ts` or `src/styles/tokens.css`.

---

## PR A: data, search, and the state and company view (branch `v2-1-a-search`)

### A1. Data: district, expected closure
`scripts/data/v2/build_v2.py` adds two fields per mine to `src/generated/v2/mines_v2.json`, then re-runs (it is
allowed to read `data/raw/gem/**`):
- `district`: GEM column `Prefecture, District` of the matched GEM row; `null` when unmatched or blank.
- `expectedClosureYear`: `yearAtTarget` from `src/generated/closure_timeline.json` (reserve run-out at the FY2026-27
  target output); `null` when missing.
Add both as optional fields to `MineV2` in `src/v2/contracts.ts` (add-only). Raise the size test in
`tests/data/v2/**` to 235 kB if needed; the existing tests must still pass.

Definitions used in the UI:

| Term | Meaning (info icon text) |
|---|---|
| Run-out year | The year the mine's remaining coal runs out at its FY2025-26 output. |
| Expected closure | The year it runs out at Coal India's FY2026-27 target output. Faster mining closes it sooner. |

### A2. Search lists every match, in closing order
In `src/v2/search/rank.ts` and `MineSearch.tsx`:
- Drop the 8-result cap. The listbox shows every match and scrolls (max height 60vh, `overscroll-behavior: contain`).
- **Group rows first.** When the query matches a state name or a subsidiary code or name (BCCL, CCL, ECL, MCL, NCL,
  SECL, WCL, NEC, and their full names), show one group row on top for each: "Maharashtra, state, 44 mines" or
  "BCCL, Bharat Coking Coal, 31 mines". These are the first options.
- **Mine order:** if the best field matched is state, company or coalfield, sort those mines by run-out year,
  soonest first (null last), then by name. Name matches keep the Appendix G score order.
- The count reads "44 mines" for a group query and "N of 311" otherwise.
- Enter or a click on a group row goes to `#/state/<slug>` or `#/company/<code>`. Enter with no active option
  picks the first option (so "maharashtra" + Enter opens the state view).

### A3. The state and company view
New routes in `src/app/router.ts`: `#/state/:slug` and `#/company/:code`, both rendered by the home (map stays mounted).
New component `src/v2/area/AreaPanel.tsx` (desktop: a left panel 420px wide, same glass and radius as the mine panel; phone:
the existing `BottomSheet`):
- Header: the area name, the mine count, and a count by band ("12 close by 2031").
- A table: mine name, subsidiary, type, run-out year, expected closure. Column headers "Run-out year" and "Expected
  closure" carry an info button (A4) with the A1 definitions.
- Sort control (segmented): "Closing soonest" (default, by run-out year) and "A to Z".
- A row click or Enter opens `#/mine/:id`. × or Esc returns to `#/` and resets the map.
- **Map:** state view fits the map to that state's coal-state path bounds (from `mines_v2.json` `coalStates`) with
  the panel width as left inset; company view fits to the bounds of that company's mines, but does not move if those
  bounds are wider than half of India's width. Dots outside the area go to 30% opacity. Add `fitBounds(bounds,
  {insetLeft, insetBottom})` to `MapApi` (add-only in `contracts.ts`, implemented in `src/v2/map/controller.ts`
  with the fly-to path and reduced-motion jump).

### A4. One info tip component
`src/v2/shell/InfoTip.tsx`: a 20px circled "i" button, `aria-describedby` to a popover (`role="tooltip"`), opens on
click, focus and hover, closes on Esc and outside click. Used by A3, B4 and B5.

### A5. Tests
- `tests/ui/v2/search.test.ts`: "maharashtra" returns a state group row first, then all 44 mines in run-out order;
  "bccl" gives a company group row; "mo" still puts Moonidih first.
- `e2e/v2/area.spec.ts`: type "maharashtra", Enter: URL is `#/state/maharashtra`, the panel lists 44 rows sorted by run-out year,
  "A to Z" re-sorts, the info tip opens with the definition, a row opens the mine, Esc returns home.

---

## PR B: phone scrolling, the results page, project economics (branch `v2-1-b-results`)

### B1. Phone: the sheet must scroll, and results must be one tap away
Cause: in `src/v2/panel/panel.css` the sheet's head and foot have `touch-action: none` and the body has
`overscroll-behavior: contain`, so a thumb on the lower half of the sheet never scrolls to the results below it.
Fix in `BottomSheet.tsx` and `panel.css`:
- Only the grabber and the sheet's top 28px start a drag. Head, chips, body and foot use `touch-action: pan-y`.
- At the full snap point the body scrolls; when it is at its end, the scroll chains to the page (remove `contain`).
- After a run, the foot shows a second button under "Run the model again": "See the results" (primary). It snaps
  the sheet to peek and smooth-scrolls the page to the results (reduced motion: jump). On desktop the same button is a
  text link under the run button.
- e2e (phone project, 390×844): open Gopalichuck, Run, swipe up on the price chips area: the page reaches the
  results; "See the results" puts the results headline in view.

### B2. Opencast mines are not given underground gas
Today a grade override on an opencast mine models the whole output as underground (screenshot: "Opencast,
gassiest grade", $7.30). Opencast is not abatable (Appendix B). In `src/v2/panel/MinePanel.tsx`:
- Opencast mines: hide the grade control and show "Opencast mines have no drained gas or ventilation air to capture."
  with one input "Measured methane, Mm³ a year" (the total-methane override) that, when set, runs the model with
  it as drained gas. The type chip reads "Opencast" only.
- Mixed and underground mines keep the grade control.

### B3. A compact summary bar and a real mini map
Replace the docked full-India map card (Appendix E docking) with a small map inside the results' sticky summary bar:
- Set the home's `dockProgress` to 0 permanently and stop the smog's `docked` switch. The big map simply stays
  behind as the results sheet scrolls over it. Keep the dock code (unused) to keep this diff small.
- New `src/v2/results/MiniMineMap.tsx` (SVG, no zoom): the mine's state from `coalStates` filled `--ink-2` at 12% with a
  1.5px `--ink` outline, neighbouring coal states in `--line` only, the mine as a 5px `--accent` dot with a 2px
  ink ring, cropped to the state with 8% margin. Label beside it, two lines: district (if any) and state.
  Size: 72×72px desktop, 44×44px phone. The whole card is a link back to the map (scrolls to top).
- Summary bar height: at most 15% of the viewport on phone (target 104px at 844px tall), at most 96px on desktop.
  Phone layout: one row with the mine name (17px, one line, ellipsis) and the mini map, then one row of horizontally
  scrolling input chips with "Edit inputs" as the last chip. Desktop: name, chips, "Edit inputs", mini map in one row.
- Remove the 220px clear area at the top right of the results (Step 7 item 3), since nothing docks there now.

### B4. Negative break-even
A break-even below zero means the project pays without any credits: power sales already cover the costs.
- Never show a bare "−$0.91". Headline, panel peek, structures bars and Compare show "$0.00" with the label "Pays
  without credits", plus an InfoTip: "The break-even is below zero: power sales cover all costs with $0.91 a tonne
  to spare, so any credit price is extra margin." (the number is computed).
- A null break-even (`abatable` false, or no break-even inside the search range) shows "No break-even" plus an
  InfoTip with the model's reason from `result.warnings`.

### B5. Project economics in the panel and the results
Panel (`MinePanel.tsx`): add a group "Project economics" with segmented controls bound to `Settings`:
- discount rate (5%, 8%, 10%, 12%), with 10% the default
- crediting period: 10 or 15 years
- price escalation: flat or +3% a year
- GWP: the value is shown read-only, "GWP 28 (100-year, AR5)" with an InfoTip. Add a control only if the v1
  assumptions sheet already offers more than one value.
Use the existing settings flow, so the URL keeps them and the "Every assumption" sheet stays in sync.

Results (`ResultsV2.tsx`): replace the five tiles with a "Project economics" card. It has two columns of label and
value rows, all from `result` and `settings`:
- NPV at your price, IRR, payback year, build cost (capex), yearly running cost
- yearly revenue from credits and from power (year 1), credits over the crediting period
- CO2e avoided over the project life including after closure (`erTotalTco2e`)
- the discount rate, crediting period and GWP used

Add one new long-term chart, "What each credit price is worth over the project life": NPV (y) against credit
price $0 to $40 (x), computed with `evaluate` at 9 prices, crossing zero at the break-even. Mark $7, $11 and $15.

### B6. Desktop: less width, less air
In `src/v2/results/results.css`:
- The results content gets `max-width: 1180px`, centred. Body text is at most 64ch, and headline and sentence widths
  are at most 40ch.
- Section vertical padding is 32px on desktop and 20px on phone. Card padding is 20px on desktop and 16px on phone.
  The gap between cards is 16px.
- Desktop grid order, two columns:
  1. headline and ruler (full width)
  2. project economics, then the closure-year chart
  3. NPV by price, then credits each year
  4. what the break-even is made of, then who could pay
  5. what moves it most (full width)
  6. footnote

### B7. The closure-year chart must stay readable
Screenshot 3: every value is above $30, so both lines sit on the cap and a long "off the scale" list prints.
- The y max is the nice ceiling of max($30, 1.25 × the mine's break-even, the curves' 25th-percentile value), capped
  at $200. Values above that are clipped with a small arrow at the top edge.
- Replace the long off-scale sentence with one line: "Values above $Y are clipped; see the table." The full numbers
  stay in the hidden data table, and a "Show the numbers" toggle reveals it.

### B8. Tests
- `e2e/v2/results.spec.ts` keeps all current checks (A $3.37, crossover 2031 and the others) and adds:
  - Jharkhand OCP with grade III forced through the URL shows the B2 notice, not a result.
  - A negative structure shows "Pays without credits" and its tip.
  - The economics card shows the discount rate the panel set.
- `e2e/v2/home.spec.ts` (phone): the summary bar height is at most 15% of the viewport, and the mini map is visible and links to the top.

---

## PR C: home map, smog, state lines, final QA (branch `v2-1-c-map`)

### C1. The home map does not move by itself
- Remove the map part of the load sequence (`src/v2/home/motion.ts` `playLoad`: no scale or fade on the map;
  the headline and lede keep their fade). Frozen and reduced-motion paths stay.
- On the home overview the wheel scrolls the page. The map zooms only with the buttons, pinch, Ctrl/⌘ + wheel, and
  double-click. A one-finger drag at zoom 1 does nothing, so the page scrolls on a phone. Use `wheel="modifier"` always
  and gate drag-pan on `k > fit.k`.

### C2. A thicker smog
In `src/v2/motion/tokens.ts`, as a start, then judge by one overview still and one phone still:

| Token | Now | Change to |
|---|---|---|
| `SMOG_RATE_PER_STRENGTH` | 1.0 | 1.6 |
| `SMOG_ALPHA_BASE` | 0.05 | 0.08 |
| `SMOG_ALPHA_SPAN` | 0.04 | 0.06 |
| `SMOG_MAX_ALPHA` | 0.10 | 0.16 |
| `SMOG_BUDGET_DESKTOP` | 700 | 1100 |
| `SMOG_BUDGET_PHONE` | 220 | 360 |

The target is a visible brown-grey haze over the coal belt that dims the land but never hides dots, labels or
the headline. Constraints:
- The glass controls keep 4.5:1 contrast over the darkest smog (`e2e/v2/qa.spec.ts`).
- The smog keeps a median frame time under 4 ms (`?perf=1`).
- `tests/ui/v2/smog.test.ts` stays green (update only the numeric expectations that are derived from these tokens).

### C3. Darker state lines
In `src/styles/tokens.css` set `--state-line` to `#8a8170` and give the state paths a 1px non-scaling stroke.
Make the coal-state fill one step darker than the other land, so the coal belt reads at a glance. The ink
boundary stays.

### C4. Final QA and ship
- `npm run check`, `npx playwright test e2e/v2`, `npm run golden:check`: all green.
- Screenshots (4): `v2-home-1440` (smog and lines), `v2-home-390`, the phone results top (B3), desktop results (B6).
- After PR C merges, confirm the Deploy run for the merge commit is `success`, then run
  `curl -sI https://aashishyadav-312.github.io/methane-ledger/v2/` and expect 200.
- Final report: the three PRs with status, anything left undone and why, and the live URL.

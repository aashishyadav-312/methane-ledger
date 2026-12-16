import type { ReactNode } from 'react';
import type { ExplainTerm } from '../../model/explain';
import { inr, pct, tonnes, usdM, usdPerT } from '../../lib/format';
import { Eyebrow } from '../../ui';
import { mineHref } from '../../app/router';
import { COST_CATEGORIES } from '../../model';
import { MINE_ID, num, shareText, usdWhole, workedCase } from './worked';
import './doc.css';

const TECH_NAME = { power: 'Gas engines', flare: 'Enclosed flare', rto: 'Regenerative thermal oxidiser' } as const;

function termValue(t: ExplainTerm): string {
  if (t.unit === 'fraction') return pct(t.value, 0);
  if (t.unit === 'tCO2e') return tonnes(t.value);
  return usdM(t.value);
}

const CATEGORY_NAME = { equipment: 'equipment', materials: 'materials', labour: 'labour', civil: 'civil works' } as const;

export interface MethodPageProps {
  /**
   * v2 replaces the closing "Positions on the map are approximate" section with its own sections (how every mine
   * gets inputs, and where the map positions come from).
   */
  positionsSection?: ReactNode;
}

/** A break-even in words: below zero, power pays for the project before any credit is sold. */
function breakevenWords(be: number | null): ReactNode {
  if (be === null) return 'has no break-even';
  if (be < 0) {
    return (
      <>
        pays without credits: power sales cover every cost with <span className="num">{usdPerT(-be)}</span> a tonne to
        spare
      </>
    );
  }
  return (
    <>
      breaks even at <span className="num">{usdPerT(be)}</span> a tonne
    </>
  );
}

export function MethodPage({ positionsSection }: MethodPageProps = {}) {
  const w = workedCase();
  const { drained, thresholds: th, result, explanation, costs: c } = w;
  const moonidihHref = mineHref(MINE_ID);
  const closureYear = w.mine.closureYear;

  return (
    <div className="page-width doc-page">
      <header className="doc-head">
        <Eyebrow>Method</Eyebrow>
        <h1 className="t-h1">How the model works</h1>
        <p className="t-lede">
          One question, asked before a project starts: what is the lowest carbon credit price at which capturing and
          destroying a mine&rsquo;s methane pays for itself? This page shows how the model answers it, formula by formula.
        </p>
      </header>

      <div className="doc-body">
        <section className="doc-section" aria-labelledby="m-does">
          <h2 className="t-h2" id="m-does">
            The question it answers
          </h2>
          <p>
            The answer is the <strong>break-even credit price</strong>: the price per tonne of carbon dioxide equivalent
            (tCO2e) at which credits and power sales exactly repay the equipment and its running costs, in today&rsquo;s
            money. Compare it with the price a buyer offers. If a buyer offers{' '}
            <span className="num">{usdPerT(w.priceUsdPerT)}</span> and the break-even is lower, the project covers its
            costs; if it is higher, the project needs a better price, a grant or cheaper equipment.
          </p>
          <p>
            Results are for screening, at pre-feasibility level, and are not investment advice. The model works best with
            real data: values marked Industry standard on the Assumptions page are typical planning values, so replace
            them with the mine&rsquo;s gas measurements and vendor quotes before deciding.
          </p>
        </section>

        <section className="doc-section" aria-labelledby="m-formulas" data-testid="method-formulas">
          <h2 className="t-h2" id="m-formulas">
            Every formula, in order
          </h2>
          <ol className="doc-formulas">
            <li>
              <strong>Methane given off.</strong>
              <span className="doc-formula">methane (Mm&sup3; a year) = coal output (Mt) &times; methane per tonne (m&sup3;/t)</span>
              Boreholes drain part of it (the drained share); the rest leaves in the ventilation air. After closure the
              sealed mine keeps releasing gas: {shareText(w.fAmm)} of the last year&rsquo;s gas at first, then less each year,
              q<sub>k</sub> = q<sub>0</sub> &divide; (1 + {num(w.ammDeclinePerYr)} &times; k).
            </li>
            <li>
              <strong>Tonnes.</strong>
              <span className="doc-formula">tonnes of methane = Mm&sup3; &times; {num(w.tonnesPerMm3, 0)}</span>
            </li>
            <li>
              <strong>Credits.</strong>
              <span className="doc-formula">
                credits (tCO2e) = tonnes captured &times; destruction efficiency &times; (GWP &minus; {num(w.co2PerCh4)})
              </span>
              GWP is {num(w.gwp)}: a tonne of methane warms like {num(w.gwp)} tonnes of carbon dioxide over 100 years.
              Burning it releases {num(w.co2PerCh4)} tonnes of carbon dioxide, which is taken off.
            </li>
            <li>
              <strong>Power.</strong>
              <span className="doc-formula">
                MWh = tonnes burnt in engines &times; {num(w.lhvGjPerT)} GJ &times; {shareText(w.electricalEff)} &divide; 3.6
              </span>
            </li>
            <li>
              <strong>Cash each year.</strong>
              <span className="doc-formula">
                cash = credits &times; (price &times; (1 &minus; broker share) &minus; fee) + MWh &times; power price &minus;
                running costs &minus; verification
              </span>
            </li>
            <li>
              <strong>Today&rsquo;s money.</strong>
              <span className="doc-formula">
                net present value = &minus;build cost + each year&rsquo;s cash &divide; (1 + {shareText(w.discountRate)})
                <sup>year</sup>, added up
              </span>
            </li>
            <li>
              <strong>Break-even price.</strong> The credit price that makes the net present value zero:
              <span className="doc-formula">
                break-even = (build cost + running costs + verification + fees &minus; power sold) &divide; (credits &times;
                (1 &minus; broker share))
              </span>
              with every amount and every credit in today&rsquo;s money.
            </li>
          </ol>
        </section>

        <section className="doc-section" aria-labelledby="m-streams">
          <h2 className="t-h2" id="m-streams">
            Which gas, and what destroys it
          </h2>
          <div className="doc-table-wrap">
            <table className="doc-table">
              <caption className="sr-only">The three gas streams and how each is destroyed</caption>
              <thead>
                <tr>
                  <th scope="col">Gas</th>
                  <th scope="col">What it is</th>
                  <th scope="col">What destroys it</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Drained gas</th>
                  <td>Gas pulled from the seams by boreholes before it reaches the mine air.</td>
                  <td>
                    Gas engines that make power, from {shareText(th.powerMinConc)} methane, or an enclosed flare, from{' '}
                    {shareText(th.flareMinConc)}.
                  </td>
                </tr>
                <tr>
                  <th scope="row">Ventilation air</th>
                  <td>Methane carried out in the mine air, a fraction of a percent.</td>
                  <td>A thermal oxidiser, from {shareText(th.rtoMinConc)} methane. Weaker air cannot be treated.</td>
                </tr>
                <tr>
                  <th scope="row">Gas after closure</th>
                  <td>Gas that keeps seeping from the sealed mine, falling each year.</td>
                  <td>The same engines or flare as the drained gas.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            <strong>The model prices the project a developer would build.</strong> It tries every sensible combination,
            each stream treated or left out and drained gas to engines or a flare, and keeps the one with the lowest
            break-even. Engines bought for drained gas keep running on the gas after closure.
            {w.leftOutLabels.length > 0 && w.allStreamsBreakevenUsdPerT !== null ? (
              <>
                {' '}
                At Moonidih, treating the {w.leftOutLabels.join(' and ')} as well would raise the break-even to{' '}
                <span className="num">{usdPerT(w.allStreamsBreakevenUsdPerT)}</span>, so it is left out; the mine page
                shows both.
              </>
            ) : null}{' '}
            Gas between {shareText(th.explosiveLower)} and {shareText(th.explosiveUpper)} methane can explode, so the
            model never uses it.
          </p>
        </section>

        <section className="doc-section" aria-labelledby="m-breakeven">
          <h2 className="t-h2" id="m-breakeven">
            Worked example: Moonidih
          </h2>
          <p>
            Drained gas, first year: {num(drained.ch4Mm3)} Mm&sup3; &times; {shareText(drained.captureEff)} captured
            &times; {num(drained.tonnesPerMm3, 0)} t per Mm&sup3; &times; {shareText(drained.destructionEff)} destroyed
            &times; {num(drained.netTco2ePerTCh4)} = <span className="num">{tonnes(drained.erTco2e)}</span> of credits.
            Over {w.creditingYears} years the project earns <span className="num">{tonnes(result.erTotalTco2e)}</span>{' '}
            and costs <span className="num">{usdM(result.capexUsd)}</span> to build.
          </p>
          <div className="doc-table-wrap">
            <table className="doc-table">
              <caption className="sr-only">The terms of the Moonidih break-even formula</caption>
              <thead>
                <tr>
                  <th scope="col">Term, in today&rsquo;s money</th>
                  <th scope="col" className="num-col">
                    Moonidih
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...explanation.numerator, ...explanation.denominator].map((t) => (
                  <tr key={t.key}>
                    <th scope="row">{t.label}</th>
                    <td className="num-col num">{termValue(t)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Closing in {closureYear}, Moonidih {breakevenWords(explanation.breakevenUsdPerT)}.
            {w.targetClosureYear !== null && w.targetBreakevenUsdPerT !== null ? (
              <>
                {' '}
                At its FY2026-27 target output it would close in {w.targetClosureYear} and{' '}
                {breakevenWords(w.targetBreakevenUsdPerT)}: fewer years of gas to repay the same equipment.
              </>
            ) : null}{' '}
            Try your own inputs in the <a href={moonidihHref}>Moonidih model</a>.
          </p>
        </section>

        <section className="doc-section" aria-labelledby="m-cost-buildup">
          <h2 className="t-h2" id="m-cost-buildup">
            What the costs include
          </h2>
          <ul>
            <li>
              <strong>Build cost.</strong> Equipment sized for the busiest year, drainage where the mine has none, a
              monitoring kit, owner&rsquo;s costs and a {shareText(w.contingency)} contingency. International equipment
              prices are adjusted for Indian labour ({shareText(c.params.localFactor)} of the international rate) and for
              duty and freight on imports ({shareText(c.params.importMarkup)}).
            </li>
            <li>
              <strong>Running cost.</strong> Upkeep, staff at{' '}
              <span className="num">{inr(c.params.staffCostInr / c.usdToInr, c.usdToInr)}</span> a person a year,
              insurance, engine overhauls and, in the last year, decommissioning.
            </li>
            <li>
              <strong>Credits and power.</strong> The broker keeps {shareText(w.brokerShare)} of credit sales and the
              registry charges <span className="num">{usdPerT(w.issuanceFeeUsdPerT)}</span> a credit. Power is valued at{' '}
              <span className="num">{usdPerT(w.powerPriceUsdPerMwh)}</span> per MWh, the grid price the mine avoids.
            </li>
            <li>
              <strong>Verification.</strong> <span className="num">{usdWhole(w.validationCostUsd)}</span> once, then{' '}
              <span className="num">{usdWhole(w.verificationCostUsdPerYr)}</span> a year.
            </li>
          </ul>
        </section>

        <section className="doc-section" aria-labelledby="m-credit-rules">
          <h2 className="t-h2" id="m-credit-rules">
            What counts for credits
          </h2>
          <ul>
            <li>
              <strong>Only what the law does not require.</strong> Mines must drain gas for safety but need not destroy
              it, so destroying it earns credits. A rule requiring it would end those credits
              {w.mandatedBreakevenUsdPerT !== null ? (
                <>
                  : at Moonidih the break-even would move to{' '}
                  <span className="num">{usdPerT(w.mandatedBreakevenUsdPerT)}</span>.
                </>
              ) : (
                '.'
              )}
            </li>
            <li>
              <strong>Only projects that need the credits.</strong> A project that power sales already pay for may fail
              the additionality test and earn none. The ICVCM&rsquo;s April 2026 approval of ACM0008 covers drained gas
              and ventilation air, not gas from closed mines.
            </li>
            <li>
              <strong>Methodology.</strong> ACM0008, the UN method, is accepted by Verra; India&rsquo;s Carbon Credit
              Trading Scheme (CCTS) may become a second market.
            </li>
            <li>
              <strong>Benchmarks only.</strong> {w.benchmarkLabels.join(', ')} show prices elsewhere; Coal India cannot
              sell into them.
            </li>
          </ul>
        </section>

        <section className="doc-section" aria-labelledby="m-leaves-out">
          <h2 className="t-h2" id="m-leaves-out">
            What the model leaves out
          </h2>
          <ul>
            <li>Credits for grid power the engines replace (ACM0008 allows them).</li>
            <li>Gas sales, tax and depreciation.</li>
            <li>Downtime: engines are sized to run {shareText(0.9)} of the year, but all captured gas counts as burnt.</li>
            <li>Upkeep of new drainage is charged every year, after closure too.</li>
            <li>Measured gas data for most mines. Until it arrives, gas comes from each mine&rsquo;s gassiness grade.</li>
          </ul>
        </section>

        <section className="doc-section" aria-labelledby="m-closure">
          <h2 className="t-h2" id="m-closure">
            How closure years were estimated
          </h2>
          <p>
            The closure year is the year the mine&rsquo;s reserve runs out at today&rsquo;s output, not an announced date:
            the extractable reserve on 31 March 2024 (Lok Sabha reply), less the coal mined since, divided by the FY2025-26
            output.
            {w.workbook.reserve2024Mt !== null && w.workbook.rateMtPerYr !== null && w.workbook.runoutYear !== null ? (
              <>
                {' '}
                Moonidih: <span className="num">{num(w.workbook.reserve2024Mt)} Mt</span> at{' '}
                <span className="num">{num(w.workbook.rateMtPerYr)} Mt</span> a year runs out in{' '}
                <span className="num">{w.workbook.runoutYear}</span>.
              </>
            ) : null}{' '}
            The same sum at the FY2026-27 target output is offered as a check.
          </p>
        </section>

        {positionsSection ?? (
          <section className="doc-section" aria-labelledby="m-positions">
            <h2 className="t-h2" id="m-positions">
              Positions on the map are approximate
            </h2>
            <p>
              No source gives mine coordinates. The map places each of the {w.operatingMines} operating mines near the
              centre of its coalfield, with a small offset. A dot shows the coalfield, not the shaft.
            </p>
          </section>
        )}
      </div>

      <details className="doc-details">
        <summary>Technical detail</summary>
        <div className="doc-details-body">
          <div>
            <h3>Timeline</h3>
            <p>
              The project is built in the year before the first crediting year. Working years = closure year &minus;
              first crediting year + 1, held between zero and the crediting period; the rest of the period is after
              closure. Coal output is held flat until closure unless a yearly series is entered.
            </p>
          </div>
          <div>
            <h3>Gas after closure</h3>
            <p className="doc-formula">q(k) = q<sub>0</sub> &divide; (1 + b &middot; D &middot; k)<sup>1/b</sup></p>
            <p>
              k counts years after closure and q<sub>0</sub> is a share of the last working year&rsquo;s gas
              {w.mine.amm ? (
                <>
                  : {shareText(w.mine.amm.fAmm)} at Moonidih, with D = {num(w.mine.amm.declineD)} a year and b ={' '}
                  {num(w.mine.amm.hyperbolicB)}
                </>
              ) : null}
              . With b = 1 this is the simple form on the page above.
            </p>
          </div>
          <div>
            <h3>Sizing</h3>
            <p>
              Engines are sized on the busiest year&rsquo;s captured gas, running {shareText(0.9)} of the hours; a flare on
              the busiest year&rsquo;s volume; an oxidiser on the air it must treat, methane &divide; methane share. Gas after
              closure reuses the drained-gas engines or flare and buys only capacity above them.
            </p>
          </div>
          <div>
            <h3>The cheapest project</h3>
            <p>
              Each stream that qualifies has two or three options: ventilation air to an oxidiser or left out; drained gas
              and gas after closure to engines, to a flare where the gas is strong enough, or left out. The model costs
              every combination (at most 18) and keeps the lowest break-even; on a tie it keeps the one that treats more
              gas. A technology you pick on the mine page is kept as you set it.
            </p>
          </div>
          <div>
            <h3>Cost build-up</h3>
            <p>
              Moonidih&rsquo;s build cost of <span className="num">{usdM(c.capexUsd)}</span> splits into{' '}
              {COST_CATEGORIES.map((k, i) => (
                <span key={k}>
                  {i > 0 ? (i === COST_CATEGORIES.length - 1 ? ' and ' : ', ') : ''}
                  {CATEGORY_NAME[k]} <span className="num">{usdM(c.capexByCategoryUsd[k])}</span>
                </span>
              ))}
              . In year 1 it pays <span className="num">{usdWhole(c.year1OpexByTypeUsd.staff)}</span> for staff,{' '}
              <span className="num">{usdWhole(c.year1OpexByTypeUsd.insurance)}</span> for insurance ({shareText(c.params.insurance)} of
              the build cost) and <span className="num">{usdWhole(c.year1OpexByTypeUsd.overhaul)}</span> for overhauls (
              <span className="num">{usdWhole(c.params.overhaulUsdPerKw)}</span> per kW every{' '}
              <span className="num">{num(c.params.overhaulHours, 0)}</span> engine hours). Decommissioning,{' '}
              {shareText(c.params.decommissioning)} of the build cost, is{' '}
              <span className="num">{usdWhole(c.lastYearDecommissioningUsd)}</span> in the last year.
            </p>
          </div>
          <div>
            <h3>Return and payback</h3>
            <p>
              The internal rate of return is the discount rate at which the net present value is zero, found by scanning
              rates and then halving the interval. Payback is the first year that cumulative cash is not negative.
            </p>
          </div>
          <div>
            <h3>Moonidih streams</h3>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <caption className="sr-only">Technology, credits and break-even for each Moonidih stream</caption>
                <thead>
                  <tr>
                    <th scope="col">Stream</th>
                    <th scope="col">Technology</th>
                    <th scope="col" className="num-col">
                      Credits
                    </th>
                    <th scope="col" className="num-col">
                      Break-even
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.streams.map((s) => (
                    <tr key={s.kind}>
                      <th scope="row">{s.label}</th>
                      <td>
                        {s.status === 'left_out'
                          ? 'Left out: it would raise the break-even'
                          : s.tech === null
                            ? 'Too dilute to destroy'
                            : TECH_NAME[s.tech]}
                      </td>
                      <td className="num-col num">{s.status === 'ok' ? tonnes(s.erTotalTco2e) : '–'}</td>
                      <td className="num-col num">
                        {s.status === 'ok' && s.breakevenUsdPerT !== null ? usdPerT(s.breakevenUsdPerT) : '–'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="doc-note">
              A stream&rsquo;s own break-even leaves out the shared monitoring, verification and fees, so it is lower than
              the mine total.
            </p>
          </div>
        </div>
      </details>
    </div>
  );
}

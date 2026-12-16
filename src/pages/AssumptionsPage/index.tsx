import { useState, useSyncExternalStore } from 'react';
import { getCosts, getDefaultSettings, getPrices } from '../../data/load';
import { categoryFactors, COST_CATEGORIES } from '../../model';
import { getOverrides, reset, setOverride, subscribe, type Overrides } from '../../state/session';
import { Button, Chip, Eyebrow, Tag, type TagKind } from '../../ui';
import '../MethodPage/doc.css';
import { num } from '../MethodPage/worked';
import { EditableValue } from './EditableValue';
import { constantsTable, costsTables, settingsTable, techTables, type AssumptionRow, type AssumptionTable } from './rows';
import './AssumptionsPage.css';

function valueText(v: number | number[], unit = ''): string {
  if (unit === 'year') return String(v); // a year has no thousands separator
  return Array.isArray(v) ? v.map((x) => num(x, 6)).join(', ') : num(v, 6);
}

function ValueCell({ row, overrides, editing }: { row: AssumptionRow; overrides: Overrides; editing: boolean }) {
  const override = overrides[row.path];
  const current = typeof override === 'number' ? override : row.value;
  const changed = typeof override === 'number';
  const text = (v: number | number[]) => valueText(v, row.unit);
  if (editing && row.editable && typeof row.value === 'number' && typeof current === 'number') {
    return (
      <>
        <EditableValue path={row.path} label={row.label} unit={row.unit} defaultValue={row.value} value={current} />
        {changed ? <span className="assume-was">was {text(row.value)}</span> : null}
      </>
    );
  }
  return (
    <>
      <span className="num">{text(current)}</span>
      {changed && typeof row.value === 'number' ? <span className="assume-was">was {text(row.value)}</span> : null}
    </>
  );
}

function RowReset({ row, overrides }: { row: AssumptionRow; overrides: Overrides }) {
  if (typeof overrides[row.path] !== 'number') return null;
  return (
    <button
      type="button"
      className="assume-reset"
      aria-label={`Reset ${row.label} to ${valueText(row.value, row.unit)}`}
      onClick={() => setOverride(row.path, undefined)}
    >
      Reset
    </button>
  );
}

function AssumptionTableView({
  table,
  overrides,
  editing,
  captionHidden = false,
}: {
  table: AssumptionTable;
  overrides: Overrides;
  editing: boolean;
  /** Hide the caption when a heading above the table already says it. */
  captionHidden?: boolean;
}) {
  return (
    <div className="doc-table-wrap">
      <table className="doc-table assume-table">
        <caption className={captionHidden ? 'sr-only' : undefined}>{table.title}</caption>
        <thead>
          <tr>
            <th scope="col">Assumption</th>
            <th scope="col">Value</th>
            <th scope="col">Unit</th>
            <th scope="col">Where it comes from</th>
            <th scope="col">Basis</th>
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.path} data-changed={typeof overrides[row.path] === 'number' ? 'true' : undefined}>
              <th scope="row">{row.label}</th>
              <td className="assume-value">
                <ValueCell row={row} overrides={overrides} editing={editing} />
                {editing ? <RowReset row={row} overrides={overrides} /> : null}
              </td>
              <td>{row.unit}</td>
              <td className="assume-source">{row.source}</td>
              <td>
                <Tag kind={row.quality} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PriceTable() {
  const prices = getPrices();
  return (
    <div className="doc-table-wrap">
      <table className="doc-table assume-table">
        <caption>Credit price scenarios</caption>
        <thead>
          <tr>
            <th scope="col">Scenario</th>
            <th scope="col">Price</th>
            <th scope="col">Can Coal India sell here?</th>
            <th scope="col">As of</th>
            <th scope="col">Where it comes from</th>
            <th scope="col">Basis</th>
          </tr>
        </thead>
        <tbody>
          {prices.map((p) => (
            <tr key={p.id}>
              <th scope="row">
                {p.label}
                <span className="assume-was">{p.note}</span>
              </th>
              <td>
                {p.priceUsdPerT === null ? (
                  <span>Your own</span>
                ) : (
                  <>
                    <span className="num">{valueText(p.priceUsdPerT.value)}</span>
                    <span className="assume-was">{p.priceUsdPerT.unit}</span>
                  </>
                )}
              </td>
              <td>{p.badge === null ? 'Not applicable' : p.badge.kind === 'benchmark' ? 'Benchmark only' : p.badge.label}</td>
              <td>{p.asOf ?? 'Not applicable'}</td>
              <td className="assume-source">{p.priceUsdPerT === null ? 'Set on the mine page' : p.priceUsdPerT.source}</td>
              <td>{p.priceUsdPerT === null ? null : <Tag kind={p.priceUsdPerT.quality} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** What each basis tag means, in the order a reader should trust them. */
const LEGEND: { kind: TagKind; text: string }[] = [
  { kind: 'measured', text: 'Measured at the mine itself.' },
  { kind: 'literature', text: 'From a published standard, regulation or study, named in the row.' },
  { kind: 'dummy', text: 'A typical planning value used across the industry, not a quote for any one mine.' },
  { kind: 'estimated', text: 'Our estimate for a mine, from its coalfield and output, or a starting choice you can change.' },
];

/**
 * The inputs that move the break-even price most, from a sensitivity run on the gassiest mines (each input 20% up
 * and down, largest change first). Shown first, then left out of the full tables below.
 */
const KEY_INPUTS: { path: string; label: string }[] = [
  { path: 'settings.powerPriceUsdPerMwh', label: 'Power price' },
  { path: 'tech.power.capexUsdPerKw', label: 'Gas engine build cost per kW' },
  { path: 'tech.power.availability', label: 'Gas engine availability' },
  { path: 'settings.discountRate', label: 'Discount rate' },
  { path: 'settings.gwp', label: 'Global warming potential (GWP)' },
  { path: 'tech.power.electricalEff', label: 'Gas engine electrical efficiency' },
  { path: 'tech.rto.capexUsdPerM3s', label: 'Oxidiser build cost per m³ a second of air' },
  { path: 'settings.contingency', label: 'Contingency on build cost' },
];
const KEY_PATHS = new Set(KEY_INPUTS.map((k) => k.path));

/** Running costs of the old all-in cost basis. The India cost build-up, the default, does not read them. */
const UNUSED_ON_BUILDUP = new Set([
  'tech.power.opexUsdPerMwh',
  'tech.flare.opexFracOfCapex',
  'tech.rto.opexFracOfCapex',
  'tech.drainage.opexFracOfCapex',
]);

const COST_ITEM_NAME = { power: 'gas engines', flare: 'flares', rto: 'oxidisers', drainage: 'drainage' } as const;

/** One number per technology: what the India build-up multiplies the base build cost by. */
function netCostFactors(): { key: keyof typeof COST_ITEM_NAME; factor: number }[] {
  const costs = getCosts();
  const contingency = getDefaultSettings().contingency;
  return (Object.keys(COST_ITEM_NAME) as (keyof typeof COST_ITEM_NAME)[]).map((key) => {
    const f = categoryFactors(costs, key);
    const sum = COST_CATEGORIES.reduce((total, c) => total + f[c], 0);
    return { key, factor: sum * (1 + costs.ownersCost) * (1 + contingency) };
  });
}

function without(table: AssumptionTable, drop: (row: AssumptionRow) => boolean): AssumptionTable {
  return { ...table, rows: table.rows.filter((r) => !drop(r)) };
}

export function AssumptionsPage() {
  const overrides = useSyncExternalStore(subscribe, getOverrides, getOverrides);
  const [editing, setEditing] = useState(false);
  const changed = Object.keys(overrides).length;
  const allSettings = settingsTable();
  const allTech = techTables();
  const buildup = getDefaultSettings().costModel === 'buildup';
  const byPath = new Map([...allSettings.rows, ...allTech.flatMap((t) => t.rows)].map((r) => [r.path, r]));
  const key: AssumptionTable = {
    id: 'key',
    title: 'Inputs that matter most',
    rows: KEY_INPUTS.flatMap(({ path, label }) => {
      const row = byPath.get(path);
      return row ? [{ ...row, label }] : [];
    }),
  };
  const drop = (r: AssumptionRow) => KEY_PATHS.has(r.path) || (buildup && UNUSED_ON_BUILDUP.has(r.path));
  const settings = without(allSettings, drop);
  const tech = allTech.map((t) => without(t, drop)).filter((t) => t.rows.length > 0);
  const costs = costsTables();
  const costValues = costs.reduce((n, t) => n + t.rows.length, 0);
  const constants = constantsTable();
  const factors = netCostFactors();

  return (
    <div className="page-width doc-page">
      <header className="doc-head">
        <Eyebrow>Assumptions</Eyebrow>
        <h1 className="t-h1">What the model assumes</h1>
        <p className="t-lede">Every number behind a break-even price, where it comes from, and how far to trust it.</p>
        <aside className="assume-disclaimer" aria-label="About these values" data-testid="assume-disclaimer">
          <p>
            <strong>The model works best with real data.</strong> Values marked Industry standard are typical planning
            values, not quotes for any one mine. Before deciding on a project, replace them with gas measurements from
            the mine and prices from equipment vendors.
          </p>
        </aside>
        <dl className="assume-legend" aria-label="What the basis tags mean">
          {LEGEND.map((l) => (
            <div key={l.kind}>
              <dt>
                <Tag kind={l.kind} />
              </dt>
              <dd>{l.text}</dd>
            </div>
          ))}
        </dl>
        <div className="assume-toolbar">
          <Chip pressed={editing} onPressedChange={setEditing}>
            Change for this session
          </Chip>
          <span className="assume-hint">
            Changes apply to every mine and last only for this browser tab.
          </span>
        </div>
      </header>

      {changed > 0 ? (
        <div className="assume-banner" role="status">
          <p>
            {changed === 1 ? '1 assumption is' : `${changed} assumptions are`} changed for this session. Every mine
            uses the changed values.
          </p>
          <Button variant="secondary" onClick={reset}>
            Reset all
          </Button>
        </div>
      ) : null}

      <div className="assume-sections">
        <section className="doc-section" aria-labelledby="a-key">
          <h2 className="t-h2" id="a-key">
            The inputs that change the answer most
          </h2>
          <p className="doc-note">
            Moving any of these by a fifth moves the break-even price the most at the gassiest mines. A mine&rsquo;s own
            gas, how much it gives off and how strong it is, matters as much: change those in the mine&rsquo;s inputs.
          </p>
          <AssumptionTableView table={key} overrides={overrides} editing={editing} captionHidden />
        </section>

        <section className="doc-section" aria-labelledby="a-settings">
          <h2 className="t-h2" id="a-settings">
            Money and markets
          </h2>
          <p className="doc-note">
            The credit price and the number of crediting years have their own controls on each mine, so they are not
            changed here.
          </p>
          <AssumptionTableView table={settings} overrides={overrides} editing={editing} captionHidden />
        </section>

        <section className="doc-section" aria-labelledby="a-tech">
          <h2 className="t-h2" id="a-tech">
            Equipment
          </h2>
          <p className="doc-note">
            Gas engines make power from drained gas. A flare burns drained gas where power is not wanted. An oxidiser
            destroys the weak methane in ventilation air.
          </p>
          {tech.map((table) => (
            <AssumptionTableView key={table.id} table={table} overrides={overrides} editing={editing} />
          ))}
        </section>

        <section className="doc-section" aria-labelledby="a-costs">
          <h2 className="t-h2" id="a-costs">
            Indian cost build-up
          </h2>
          <p className="doc-note" data-testid="assume-cost-factors">
            The equipment prices above are international. The model adjusts them for India: cheaper local labour and
            civil works, duty and freight on imports, owner&rsquo;s costs and contingency. Together that multiplies the
            build cost of{' '}
            {factors.map((f, i) => (
              <span key={f.key}>
                {i > 0 ? (i === factors.length - 1 ? ' and ' : ', ') : ''}
                {COST_ITEM_NAME[f.key]} by <span className="num">{num(f.factor, 2)}</span>
              </span>
            ))}
            . It also adds staff, insurance, engine overhauls, a grid connection and decommissioning.
          </p>
          <details className="doc-details assume-details">
            <summary>Show all {costValues} cost build-up values</summary>
            <div className="doc-details-body">
              {costs.map((table) => (
                <AssumptionTableView key={table.id} table={table} overrides={overrides} editing={editing} />
              ))}
            </div>
          </details>
        </section>

        <section className="doc-section" aria-labelledby="a-constants">
          <h2 className="t-h2" id="a-constants">
            Physical constants
          </h2>
          <AssumptionTableView table={constants} overrides={overrides} editing={editing} captionHidden />
        </section>

        <section className="doc-section" aria-labelledby="a-prices">
          <h2 className="t-h2" id="a-prices">
            Credit prices for comparison
          </h2>
          <p className="doc-note">
            Coal mine methane credits have no single public price yet. These are reference points. Only the ones marked
            sellable are markets Coal India can sell into today; CCTS is India&rsquo;s Carbon Credit Trading Scheme. Set
            any price on a mine.
          </p>
          <PriceTable />
        </section>
      </div>
    </div>
  );
}

import { useId, useState, useSyncExternalStore, type ChangeEvent } from 'react';
import '../../../pages/DataPage/data.css';
import { SERIES_TEMPLATE_FILE } from '../../../pages/DataPage/templates';
import { applyReport } from '../../../pages/DataPage/upload';
import { getOverrides, subscribe as subscribeOverrides } from '../../../state/session';
import { Button, Card } from '../../../ui';
import '../pages.css';
import { INPUTS_TEMPLATE_DIR_V2, INPUTS_TEMPLATE_FILE_V2, TEMPLATE_ESTIMATE_MINE_ID } from './templates';
import { checkInputsCsvV2, checkSeriesCsvV2, clearUploadedV2, uploadedPathsV2, type UploadReport } from './upload';

const BASE = import.meta.env.BASE_URL;

type Kind = UploadReport['kind'];

interface Outcome {
  fileName: string;
  report: UploadReport;
  changed: number;
  unchanged: number;
}

const KIND_TEXT: Record<Kind, { title: string; help: string }> = {
  inputs: {
    title: 'Mine facts',
    help: 'One row for each mine. Fill in only what you know; empty cells keep our estimate.',
  },
  series: {
    title: 'Year-by-year forecast (optional)',
    help: 'One row for each year, up to the year mining stops. A year you leave out counts as zero.',
  },
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** The Data page inside v2 (under About): the v1 uploads, with the two optional columns that replace a mine's estimate. */
export function DataV2() {
  const overrides = useSyncExternalStore(subscribeOverrides, getOverrides, getOverrides);
  const [outcomes, setOutcomes] = useState<Partial<Record<Kind, Outcome>>>({});
  const uploaded = uploadedPathsV2(overrides);

  const handleFile = async (kind: Kind, event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    const report = kind === 'inputs' ? checkInputsCsvV2(text) : checkSeriesCsvV2(text);
    const { set, cleared } = applyReport(report);
    setOutcomes((prev) => ({ ...prev, [kind]: { fileName: file.name, report, changed: set, unchanged: cleared } }));
    input.value = ''; // so the same file can be chosen again after a fix
  };

  return (
    <div className="page-width data-page">
      <div className="data-title">
        <span className="eyebrow">Use your own data</span>
        <h1 className="t-h1">Get a more accurate answer with your mine&rsquo;s numbers</h1>
        <p className="t-lede data-lede">
          Most mines on this site run on estimates. If you know a mine&rsquo;s real figures, such as how much gas it
          drains or when mining stops, put them in a spreadsheet and upload it. Every result on the site updates.
        </p>
        <p className="data-session" data-testid="session-note">
          Your file stays in this browser. Nothing is sent to us or saved.
        </p>
      </div>

      <Card as="section" className="data-card">
        <h2 className="data-card-title">1. Download a spreadsheet</h2>
        <p className="control-note">
          Each file already has example rows, so you can see the format. Replace them with your own numbers.
        </p>
        <div className="data-downloads">
          <a className="btn btn-secondary" href={`${BASE}${INPUTS_TEMPLATE_DIR_V2}/${INPUTS_TEMPLATE_FILE_V2}`} download>
            Mine facts ({INPUTS_TEMPLATE_FILE_V2})
          </a>
          <a className="btn btn-secondary" href={`${BASE}templates/${SERIES_TEMPLATE_FILE}`} download>
            Year-by-year forecast ({SERIES_TEMPLATE_FILE})
          </a>
        </div>
        <ul className="data-notes">
          <li>
            <strong>Mine facts</strong>: one row for each mine, such as the year mining stops, coal output, drained gas
            and costs. Most people only need this file.
          </li>
          <li>
            <strong>Year-by-year forecast</strong>: coal output and methane for each year, if the mine has a forecast.
          </li>
        </ul>
        <details className="data-details">
          <summary>Column guide</summary>
          <ul className="data-notes">
            <li>
              The first column, <code>mine_id</code>, names the mine. Find a mine&rsquo;s id in the address bar when
              you open it, for example <code>bccl-moonidih</code>. The second row of the mine facts file gives the
              unit of each column. Yes or no cells take yes or no.
            </li>
            <li data-testid="optional-columns">
              Two columns help most for a mine without measured data: <code>degree</code>, its official gassiness grade
              (1, 2 or 3), and <code>methane_mm3</code>, the methane it releases in a year, in million cubic metres.
              The model also reads <code>closure_year</code> and <code>production_mt_per_yr</code> for such a mine.
            </li>
            <li>
              The forecast file has the columns <code>mine_id, year, production_mt, drained_mm3, vam_mm3</code>.
              Drained gas is methane pumped out before mining; VAM is the methane in ventilation air.
            </li>
            <li>
              The example rows are Moonidih and {TEMPLATE_ESTIMATE_MINE_ID}, filled in with the numbers the site
              already uses, so uploading a file unchanged changes nothing.
            </li>
          </ul>
        </details>
      </Card>

      <Card as="section" className="data-card">
        <h2 className="data-card-title">2. Upload the filled-in file</h2>
        <div className="data-uploads">
          {(['inputs', 'series'] as const).map((kind) => (
            <UploadBox key={kind} kind={kind} outcome={outcomes[kind]} onFile={(e) => handleFile(kind, e)} />
          ))}
        </div>
      </Card>

      <Card as="section" className="data-card">
        <h2 className="data-card-title">3. Check what changed</h2>
        {uploaded.length === 0 ? (
          <p className="t-body" data-testid="uploaded-count">
            Nothing uploaded yet. The site is using its own estimates.
          </p>
        ) : (
          <>
            <p className="t-body" data-testid="uploaded-count">
              {plural(uploaded.length, 'of your numbers is', 'of your numbers are')} in use in place of our estimates.
            </p>
            <div className="data-actions">
              <Button variant="secondary" onClick={clearUploadedV2}>
                Go back to our estimates
              </Button>
            </div>
          </>
        )}
        <div className="data-actions">
          <Button variant="link" href="#/compare">
            Compare mines
          </Button>
          <Button variant="link" href="#/mine/bccl-moonidih">
            See the Moonidih page
          </Button>
        </div>
      </Card>

      <p className="mine-footnote">
        Results are a first, pre-feasibility screen and not investment advice. We use your numbers as given and do not
        check them against any source.
      </p>
    </div>
  );
}

function UploadBox({
  kind,
  outcome,
  onFile,
}: {
  kind: Kind;
  outcome: Outcome | undefined;
  onFile: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const inputId = useId();
  const { title, help } = KIND_TEXT[kind];
  return (
    <div className="data-upload" data-testid={`upload-${kind}`}>
      <label className="data-upload-label" htmlFor={inputId}>
        {title}
      </label>
      <p className="control-note">{help}</p>
      <input id={inputId} className="data-file" type="file" accept=".csv,text/csv" onChange={onFile} />
      <div aria-live="polite">{outcome ? <Result outcome={outcome} /> : null}</div>
    </div>
  );
}

function Result({ outcome }: { outcome: Outcome }) {
  const { report, fileName } = outcome;
  return (
    <div className="data-result">
      <p className="data-summary" data-testid="upload-summary">
        <strong>{fileName}</strong>: {report.rowsUsed} of {plural(report.rowsRead, 'row', 'rows')} used.{' '}
        {report.rowsUsed > 0
          ? `${plural(outcome.changed, 'value differs', 'values differ')} from the defaults and ${
              outcome.unchanged === 1 ? 'is' : 'are'
            } now in use; ${outcome.unchanged} already matched.`
          : 'Nothing was changed.'}
      </p>
      {report.errors.length > 0 ? (
        <div className="data-errors" data-testid="upload-errors">
          <p className="data-errors-title">{plural(report.errors.length, 'problem', 'problems')} to fix</p>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Row</th>
                  <th scope="col">Column</th>
                  <th scope="col">Problem</th>
                </tr>
              </thead>
              <tbody>
                {report.errors.map((e, i) => (
                  <tr key={i}>
                    <td className="num">{e.row}</td>
                    <td className="num">{e.column ?? 'whole row'}</td>
                    <td>{e.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}

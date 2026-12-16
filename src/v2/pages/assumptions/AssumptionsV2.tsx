import { AssumptionsPage } from '../../../pages/AssumptionsPage';
import { Tag } from '../../../ui';
import '../pages.css';
import { estimationGroups, type EstimationGroup } from './estimationRows';

function GroupTable({ group }: { group: EstimationGroup }) {
  return (
    <div className="doc-table-wrap">
      <table className="doc-table assume-table">
        <caption>{group.title}</caption>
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
          {group.rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              <td className="assume-value">
                <span className="num">{r.valueText}</span>
              </td>
              <td>{r.unit}</td>
              <td className="assume-source">{r.source}</td>
              <td>
                <Tag kind={r.quality} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The estimation parameters: the inputs every mine without a record is given (PLAN_V2 Appendix B). */
function EstimationSection() {
  const groups = estimationGroups();
  return (
    <div className="page-width doc-page">
      <div className="doc-body">
        <section className="doc-section" aria-labelledby="a-estimation" data-testid="estimation-table">
          <h2 className="t-h2" id="a-estimation">
            Gas at mines without their own data
          </h2>
          <p className="doc-note">
            Most mines have no published gas measurements. For those, the model starts from the mine&rsquo;s real coal
            output and closure year, and takes its gas from these values for its gassiness grade. The grade comes from
            the coalfield until a mine-by-mine list from the Directorate General of Mines Safety (DGMS) is available.
            Enter your own figures in a mine&rsquo;s inputs and they replace these.
          </p>
          {groups.map((g) => (
            <GroupTable key={g.id} group={g} />
          ))}
        </section>
      </div>
    </div>
  );
}

/** The Assumptions page inside v2: the v1 tables, then the gas values for mines without their own data. */
export function AssumptionsV2() {
  return (
    <div className="v2-pages-stack">
      <AssumptionsPage />
      <EstimationSection />
    </div>
  );
}

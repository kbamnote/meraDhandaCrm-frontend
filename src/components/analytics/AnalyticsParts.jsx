/** The pieces every department dashboard is drawn with. */
import { useT } from '../../i18n/LanguageContext';
import { ANALYTICS_TEXT, figure } from './text';

const TONE = { red: 'var(--red)', amber: 'var(--amber)', green: 'var(--green)' };

export function Panel({ title, action, children, flush }) {
  return (
    <section className="card emp-panel">
      <div className="crm-panel-heading emp-panel-head"><h3>{title}</h3>{action}</div>
      <div className={flush ? '' : 'emp-panel-body'}>{children}</div>
    </section>
  );
}

/** Figures in ruled boxes. A colour is a warning, so a zero never carries one. */
export function Figures({ rows }) {
  const t = useT(ANALYTICS_TEXT);
  return (
    <dl className="figure-grid">
      {rows.map(({ key, value, unit, tone }) => (
        <div key={key}>
          <dt>{t(key)}</dt>
          <dd style={tone && value ? { color: TONE[tone] } : undefined} data-testid={`figure-${key}`}>{figure(value, unit)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Bars({ items }) {
  const t = useT(ANALYTICS_TEXT);
  if (!items.length) return <p style={{ color: 'var(--text2)' }}>{t('nothing')}</p>;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="bar-rows">
      {items.map((i) => {
        const label = i.key ? t(i.key) : i.label;
        return (
          <div key={label}>
            <span>{label}</span>
            <span className="bar-track"><span style={{ width: `${(i.value / max) * 100}%` }} /></span>
            <b>{figure(i.value)}</b>
          </div>
        );
      })}
    </div>
  );
}

/** `cols`: [heading, cell(row), right-aligned] */
export function DataTable({ cols, rows, empty, onRow }) {
  if (!rows.length) return <p style={{ color: 'var(--text2)', padding: 'var(--space-4)' }}>{empty}</p>;
  const side = (right) => (right ? { textAlign: 'right' } : undefined);
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="crm-table">
        <thead><tr>{cols.map(([h, , right]) => <th key={h} scope="col" style={side(right)}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={onRow ? () => onRow(r) : undefined} style={onRow ? { cursor: 'pointer' } : undefined}>
              {cols.map(([h, cell, right]) => <td key={h} style={side(right)}>{cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

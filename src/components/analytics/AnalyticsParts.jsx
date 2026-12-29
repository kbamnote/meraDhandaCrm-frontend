/** The pieces every department dashboard is drawn with. */
import { Section } from '../common/DashboardCharts';
import { Dots, Private, useHiddenBox, usePrivate } from '../common/PrivateFigures';
import { useT } from '../../i18n/LanguageContext';
import { ANALYTICS_TEXT, figure } from './text';

export { Section as Panel };

const TONE = { red: 'var(--red)', amber: 'var(--amber)', green: 'var(--green)' };

/** Figures in ruled boxes. A colour is a warning, so a zero never carries one. */
export function Figures({ rows }) {
  const t = useT(ANALYTICS_TEXT);
  return (
    <dl className="figure-grid">
      {rows.map((r) => <Figure key={r.key} {...r} id={r.key} label={t(r.key)} />)}
    </dl>
  );
}

function Figure({ id, label, value, unit, tone }) {
  const { hidden, eye } = usePrivate(label);
  return (
    <div className={eye ? 'private-box' : undefined}>
      <dt>{label}</dt>
      <dd style={tone && value && !hidden ? { color: TONE[tone] } : undefined}><span data-testid={`figure-${id}`}>{hidden ? <Dots /> : figure(value, unit)}</span>{eye}</dd>
    </div>
  );
}

export function Bars({ items }) {
  const t = useT(ANALYTICS_TEXT);
  const hidden = useHiddenBox();
  if (!items.length) return <p style={{ color: 'var(--text2)' }}>{t('nothing')}</p>;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="bar-rows">
      {items.map((i) => {
        const label = i.key ? t(i.key) : i.label;
        return (
          <div key={label}>
            <span>{label}</span>
            <span className="bar-track"><span style={{ width: hidden ? 0 : `${(i.value / max) * 100}%` }} /></span>
            <b><Private>{figure(i.value)}</Private></b>
          </div>
        );
      })}
    </div>
  );
}

/** `cols`: [heading, cell(row), right-aligned]. The right-aligned ones are figures. */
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
              {cols.map(([h, cell, right]) => <td key={h} style={side(right)}>{right ? <Private>{cell(r)}</Private> : cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

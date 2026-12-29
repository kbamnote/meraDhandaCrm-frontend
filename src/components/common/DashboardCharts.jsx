/**
 * Dependency-free dashboard primitives (no chart library) shared by all role
 * dashboards: KPI cards, a labeled horizontal bar list, and a vertical column
 * chart. All use the app's CSS variables so dark mode + branding apply.
 */
import { Link } from 'react-router-dom';
import Icon from './Icon';
import { Dots, HiddenBox, Private, useHiddenBox, usePrivate } from './PrivateFigures';
/**
 * Money, in full, with Indian grouping: ₹4,900 — never ₹4.9k.
 *
 * This used to abbreviate above a thousand, which is fine on a chart axis and
 * wrong everywhere money is being checked: ₹4.9k could be ₹4,850 or ₹4,949, and
 * an invoice line, a balance or a statement has to show the actual figure. The
 * rounding also made totals look like they didn't add up.
 *
 * Paise are shown only when there are any, so ₹28.98 keeps its paise while
 * ₹4,900 doesn't gain a pointless ".00".
 */
export function inr(n) {
  const v = Number(n) || 0;
  const hasPaise = Math.round(v * 100) % 100 !== 0;
  return '₹' + v.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

/**
 * Abbreviated form — ₹4.9k / ₹1.20 L / ₹1.05 Cr — for chart axes and tiles
 * where the exact figure is not the point and the space genuinely will not take
 * it. Never use it where someone might reconcile the number against a document.
 */
export function inrCompact(n) {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e7) return '₹' + (v / 1e7).toFixed(2) + ' Cr';
  if (Math.abs(v) >= 1e5) return '₹' + (v / 1e5).toFixed(2) + ' L';
  if (Math.abs(v) >= 1e3) return '₹' + (v / 1e3).toFixed(1) + 'k';
  return '₹' + v.toLocaleString('en-IN');
}

export function DashHeader({ title, subtitle }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <h2 className="crm-page-title">{title}</h2>
      {subtitle ? <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 2 }}>{subtitle}</div> : null}
    </div>
  );
}

// `onClick` is optional — pass it to make the tile a shortcut to the page that
// backs the number. Without it the card renders exactly as before.
// A figure shrinks rather than overflows. Indian grouping makes rupee amounts
// long — ₹96,66,550 is ten characters before the icon — and at a fixed 24px it
// ran straight out of a 150px card. Shrinking beats truncating: an ellipsis on a
// money figure hides exactly the digits someone is reading it for.
function kpiFontSize(value) {
  const n = String(value ?? '').length;
  if (n <= 10) return 21;
  if (n <= 14) return 17;
  return 15;
}

/** One figure in its own box: what it is, the figure, and a note under it. */
export function Kpi({ label, value, sub, color, icon, onClick, testId }) {
  const clickable = typeof onClick === 'function';
  const { hidden, eye } = usePrivate(label);
  const card = (
    <div
      className={`card kpi${clickable ? ' kpi-link' : ''}`}
      data-testid={testId}
      onClick={onClick}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
    >
      <div className="kpi-top">
        <span className="crm-stat-label">{label}</span>
        {icon ? <Icon glyph={icon} /> : null}
      </div>
      <div className="crm-stat-value kpi-figure" data-testid="kpi-value" title={hidden ? undefined : String(value ?? '')} style={hidden ? { fontSize: 21 } : { fontSize: kpiFontSize(value), color }}>
        {hidden ? <Dots /> : value}
      </div>
      {sub && !hidden ? <div className="kpi-note">{sub}</div> : null}
    </div>
  );
  // Beside the card, not in it: the card is itself a button.
  return eye ? <div className="private-box">{card}{eye}</div> : card;
}

export function KpiGrid({ children, min = 160 }) {
  return <div className="kpi-grid" style={{ '--kpi-min': `${min}px` }}>{children}</div>;
}

/** A titled box: the heading in a ruled strip, the contents under it.
 *  `flush` leaves the padding out, for tables and grids that bring their own.
 *  `figures` names what one eye hides in here, on a page that hides figures. */
export function Section({ title, action, children, flush, figures }) {
  const { hidden, eye } = usePrivate(figures);
  return (
    <HiddenBox value={Boolean(figures) && hidden}>
      <section className="card emp-panel report-section">
        <div className="crm-panel-heading emp-panel-head"><h3>{title}</h3>{figures && eye ? <span className="private-head">{action}{eye}</span> : action || null}</div>
        <div className={flush ? '' : 'emp-panel-body'}>{children}</div>
      </section>
    </HiddenBox>
  );
}

// items: [{ label, value, color? }]
export function BarList({ items, money }) {
  const hidden = useHiddenBox();
  if (!items || !items.length) return <div style={{ color: 'var(--text3)', fontSize: 13 }}>No data yet.</div>;
  const max = Math.max(1, ...items.map((i) => Number(i.value) || 0));
  return (
    <div>
      {items.map((it) => {
        const pct = Math.round(((Number(it.value) || 0) / max) * 100);
        return (
          <div key={it.label} style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
              <span style={{ textTransform: 'capitalize', color: 'var(--text2)' }}>{it.label}</span>
              <span style={{ fontWeight: 600 }}><Private>{money ? inr(it.value) : (Number(it.value) || 0)}</Private></span>
            </div>
            <div style={{ height: 9, background: 'var(--surface2)', borderRadius: 5, overflow: 'hidden' }}>
              <div style={{ width: hidden ? 0 : `${pct}%`, height: '100%', background: it.color || 'var(--blue)', borderRadius: 5 }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// data: [{ label, value, value2? }]. Pass `series` ([{ label, color }] × 2) to
// stand two figures side by side in each column, named under the chart.
export function ColumnChart({ data, color = 'var(--blue)', money, height = 150, series }) {
  const hidden = useHiddenBox();
  if (!data || !data.length) return <div style={{ color: 'var(--text3)', fontSize: 13 }}>No data yet.</div>;
  const num = (v) => Number(v) || 0;
  const parts = (d) => (series ? [[d.value, series[0]], [d.value2, series[1]]] : [[d.value, { color }]]);
  const max = Math.max(1, ...data.flatMap((d) => parts(d).map(([v]) => num(v))));
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 5, height }}>
        {data.map((d, i) => (
          <div key={i} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}
            title={hidden ? undefined : `${d.label}: ${parts(d).map(([v, p]) => `${p.label ? `${p.label} ` : ''}${money ? inr(v) : num(v)}`).join(', ')}`}>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 2, borderBottom: '1px solid var(--border)' }}>
              {parts(d).map(([v, p], n) => (
                <div key={n} style={{ width: series ? '38%' : '70%', height: hidden ? '45%' : `${Math.round((num(v) / max) * 100)}%`, minHeight: num(v) > 0 && !hidden ? 3 : 0, background: hidden ? 'var(--border)' : p.color, borderRadius: '3px 3px 0 0' }} />
              ))}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 4, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden' }}>{d.label}</div>
          </div>
        ))}
      </div>
      {series ? (
        <div style={{ display: 'flex', gap: 16, marginTop: 10, fontSize: 12, color: 'var(--text2)' }}>
          {series.map((p) => <span key={p.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: p.color }} />{p.label}</span>)}
        </div>
      ) : null}
    </div>
  );
}

export function QuickLinks({ links }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {links.map((l) => (
        <Link key={l.to} to={l.to} className="btn btn-outline btn-sm">{l.label}</Link>
      ))}
    </div>
  );
}

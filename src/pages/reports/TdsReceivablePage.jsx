/**
 * TDS Receivable Report — /reports/tds-receivable.
 * Lists all TDS deducted by customers on Sales Invoices & Payment In receipts,
 * with date range filter, search, KPIs, and Excel/CSV/PDF/Print export.
 */
import { useEffect, useMemo, useState } from 'react';
import { accountingApi } from '../../services/api';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';
import ExportButtons from '../../components/common/reportExport';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;
const today = () => new Date().toISOString().slice(0, 10);

export default function TdsReceivablePage() {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({ count: 0, totalTaxable: 0, totalTds: 0 });
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await accountingApi.tdsReceivable({
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
      });
      setRows(res?.rows || []);
      setSummary(res?.summary || { count: 0, totalTaxable: 0, totalTds: 0 });
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rows;
    return rows.filter((r) =>
      (r.partyName || '').toLowerCase().includes(s)
      || (r.docNo || '').toLowerCase().includes(s)
      || (r.pan || '').toLowerCase().includes(s)
      || (r.gstNo || '').toLowerCase().includes(s)
    );
  }, [rows, q]);

  const totals = useMemo(() => ({
    taxable: round2(filtered.reduce((s, r) => s + (r.taxableValue || 0), 0)),
    tds: round2(filtered.reduce((s, r) => s + (r.tdsAmount || 0), 0)),
  }), [filtered]);

  const grid = useMemo(() => ({
    headers: ['Date', 'Source', 'Document No', 'Party Name', 'PAN / GSTIN', 'Section', 'Taxable Value', 'TDS Rate %', 'TDS Receivable'],
    rows: filtered.map((r) => [
      r.date || '-',
      r.sourceType || '-',
      r.docNo || '-',
      r.partyName || '-',
      r.pan || r.gstNo || '-',
      r.section || '-',
      inr(r.taxableValue || 0),
      r.tdsRate ? `${r.tdsRate}%` : '-',
      inr(r.tdsAmount || 0),
    ]),
  }), [filtered]);

  const thStyle = { padding: '10px 12px', textAlign: 'left', fontSize: 12, fontWeight: 700, color: 'var(--text2)', background: 'var(--surface2, #f8fafc)', borderBottom: '1px solid var(--border)' };
  const tdStyle = { padding: '10px 12px', fontSize: 13, borderBottom: '1px solid var(--border)' };

  return (
    <div>
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>🧾 TDS Receivable</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 2 }}>
            TDS deducted by customers on Sales Invoices &amp; Payment Receipts
          </div>
        </div>
        <ExportButtons title="TDS Receivable" grid={grid} fileBase={`tds-receivable-${today()}`} />
      </div>

      <KpiGrid>
        <Kpi label="Entries" value={filtered.length} icon="📄" />
        <Kpi label="Total Taxable Value" value={inr(totals.taxable)} icon="₹" color="var(--blue)" />
        <Kpi label="Total TDS Receivable" value={inr(totals.tds)} icon="🧾" color="var(--green, #16A34A)" />
      </KpiGrid>

      <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14, alignItems: 'center' }}>
        <input type="text" className="input" placeholder="Search Party, Doc No, PAN, GSTIN…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 250 }} />
        <input type="date" className="input" style={{ width: 'auto' }} value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" className="input" style={{ width: 'auto' }} value={to} onChange={(e) => setTo(e.target.value)} />
        <button type="button" className="btn btn-primary btn-sm" onClick={load}>Apply</button>
        {(from || to || q) && (
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setFrom(''); setTo(''); setQ(''); }}>Clear</button>
        )}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {loading ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text3)' }}>Loading TDS Receivable…</div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text3)' }}>No TDS Receivable records found.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={thStyle}>Date</th>
                <th style={thStyle}>Source</th>
                <th style={thStyle}>Document No</th>
                <th style={thStyle}>Party Name</th>
                <th style={thStyle}>PAN / GSTIN</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Taxable Value</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>TDS %</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>TDS Receivable</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td style={tdStyle}>{r.date || '—'}</td>
                  <td style={tdStyle}>{r.sourceType}</td>
                  <td style={{ ...tdStyle, fontFamily: 'monospace', fontWeight: 600 }}>{r.docNo || '—'}</td>
                  <td style={{ ...tdStyle, fontWeight: 600 }}>{r.partyName}</td>
                  <td style={{ ...tdStyle, fontSize: 12, color: 'var(--text2)' }}>{r.pan || r.gstNo || '—'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>{inr(r.taxableValue)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>{r.tdsRate ? `${r.tdsRate}%` : '—'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 700, color: 'var(--green, #16A34A)' }}>{inr(r.tdsAmount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700, background: 'var(--surface2, #f8fafc)' }}>
                <td colSpan={5} style={tdStyle}>Total ({summary.count || filtered.length} entries)</td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>{inr(totals.taxable)}</td>
                <td style={tdStyle} />
                <td style={{ ...tdStyle, textAlign: 'right', color: 'var(--green, #16A34A)' }}>{inr(totals.tds)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>
    </div>
  );
}

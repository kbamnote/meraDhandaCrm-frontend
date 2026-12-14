/**
 * GST — /accounting/gst.
 *
 * GSTR-1 invoice-wise detail, a GSTR-3B-style summary, and the net liability
 * from the ledger (output tax less input credit). Exports to CSV, Excel, PDF,
 * print, and the GSTR-1 offline-tool JSON.
 *
 * ── What this screen is for ───────────────────────────────────────────
 *
 * Filing. GST is filed for a month or a quarter, never for "everything", so
 * the period is the first decision and the page opens on the current month
 * rather than on a blank range that quietly reports all time.
 *
 * The presets exist because a filing period is one of a handful of known
 * ranges, and typing two dates to get last month is a step that invites a
 * wrong date. The custom range is still there for the awkward cases.
 */
import { useEffect, useMemo, useState } from 'react';
import { accountingApi, ledgerApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';
import ExportButtons, { downloadJson } from '../../components/common/reportExport';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const money = (n) => inr(round2(n));

const S = {
  title:    { en: 'GST', hi: 'जीएसटी', hinglish: 'GST', gu: 'જીએસટી', mr: 'जीएसटी', mwr: 'जीएसटी' },
  from:     { en: 'From', hi: 'से', hinglish: 'From', gu: 'થી', mr: 'पासून', mwr: 'सूं' },
  to:       { en: 'To', hi: 'तक', hinglish: 'To', gu: 'સુધી', mr: 'पर्यंत', mwr: 'तांई' },
  run:      { en: 'Run', hi: 'चलाएँ', hinglish: 'Run', gu: 'ચલાવો', mr: 'चालवा', mwr: 'चलावो' },
  gstr1:    { en: 'GSTR-1 (Invoice-wise)', hi: 'GSTR-1', hinglish: 'GSTR-1' },
  gstr3b:   { en: 'GSTR-3B (Summary)', hi: 'GSTR-3B', hinglish: 'GSTR-3B' },
  taxable:  { en: 'Taxable', hi: 'कर योग्य', hinglish: 'Taxable', gu: 'કરપાત્ર', mr: 'करपात्र', mwr: 'कर जोग' },
  invoice:  { en: 'Invoice No', hi: 'इनवॉइस', hinglish: 'Invoice No' },
  date:     { en: 'Date', hi: 'दिनांक', hinglish: 'Date', gu: 'તારીખ', mr: 'दिनांक', mwr: 'तारीख' },
  client:   { en: 'Client', hi: 'ग्राहक', hinglish: 'Client', gu: 'ગ્રાહક', mr: 'ग्राहक', mwr: 'ग्राहक' },
  gstNo:    { en: 'GSTIN', hinglish: 'GSTIN' },
  total:    { en: 'Total', hi: 'कुल', hinglish: 'Total', gu: 'કુલ', mr: 'एकूण', mwr: 'कुल' },
  output:   { en: 'Output tax', hinglish: 'Output tax' },
  input:    { en: 'Input credit', hinglish: 'Input credit' },
  netPayable: { en: 'Net payable', hi: 'नेट देय', hinglish: 'Net payable' },
  due:      { en: 'Due to GST Dept.', hinglish: 'Due to GST Dept.' },
  credit:   { en: 'Excess credit c/f', hinglish: 'Excess credit c/f' },
  none:     { en: 'No invoices in this period.', hinglish: 'No invoices in this period.' },
  count:    { en: 'Invoices', hinglish: 'Invoices' },
  exportCsv: { en: 'CSV', hinglish: 'CSV' },
  exportExcel: { en: 'Excel', hinglish: 'Excel' },
  exportPdf: { en: 'PDF', hinglish: 'PDF' },
  print:    { en: 'Print', hi: 'प्रिंट', hinglish: 'Print' },
  exportGstr1: { en: 'Download GSTR-1 JSON', hi: 'GSTR-1 JSON डाउनलोड करें', hinglish: 'GSTR-1 JSON download karein' },
  busyExport:  { en: 'Building…', hinglish: 'Building…' },
  search:   { en: 'Search invoice or customer', hinglish: 'Search invoice or customer' },
  allRates: { en: 'All rates', hinglish: 'All rates' },
  b2b:      { en: 'B2B (has GSTIN)', hinglish: 'B2B (has GSTIN)' },
  b2c:      { en: 'B2C (no GSTIN)', hinglish: 'B2C (no GSTIN)' },
  allKinds: { en: 'B2B and B2C', hinglish: 'B2B and B2C' },
  showing:  { en: 'Showing', hinglish: 'Showing' },
  of:       { en: 'of', hinglish: 'of' },
  totalsRow:{ en: 'Total of the rows shown', hinglish: 'Total of the rows shown' },
  clear:    { en: 'Clear filters', hinglish: 'Clear filters' },
  loading:  { en: 'Loading…', hinglish: 'Loading…', gu: 'લોડ થઈ રહ્યું છે…', mr: 'लोड होत आहे…' },
  failed:   { en: 'Could not load the GST report.', hinglish: 'Could not load the GST report.' },
  retry:    { en: 'Try again', hinglish: 'Try again' },
};

const iso = (d) => d.toISOString().slice(0, 10);

/**
 * The ranges a GST return is actually filed for.
 *
 * The financial year runs April to March, so "this FY" is not the calendar
 * year — getting that wrong would silently report the wrong twelve months.
 */
function presets(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const monthStart = (yy, mm) => new Date(Date.UTC(yy, mm, 1));
  const monthEnd = (yy, mm) => new Date(Date.UTC(yy, mm + 1, 0));
  const q = Math.floor(m / 3);
  // April–March: before April we are still in the FY that began last April.
  const fyStart = m >= 3 ? new Date(Date.UTC(y, 3, 1)) : new Date(Date.UTC(y - 1, 3, 1));
  const fyEnd = m >= 3 ? new Date(Date.UTC(y + 1, 2, 31)) : new Date(Date.UTC(y, 2, 31));
  return [
    { key: 'this_month', label: 'This month', from: iso(monthStart(y, m)), to: iso(monthEnd(y, m)) },
    { key: 'last_month', label: 'Last month', from: iso(monthStart(y, m - 1)), to: iso(monthEnd(y, m - 1)) },
    { key: 'this_quarter', label: 'This quarter', from: iso(monthStart(y, q * 3)), to: iso(monthEnd(y, q * 3 + 2)) },
    { key: 'this_fy', label: 'This FY', from: iso(fyStart), to: iso(fyEnd) },
  ];
}

/** The slab a line was taxed at, worked back from the tax on it. */
const rateOf = (r) => {
  const taxable = Number(r.taxable) || 0;
  if (taxable <= 0) return null;
  const tax = (Number(r.cgst) || 0) + (Number(r.sgst) || 0) + (Number(r.igst) || 0);
  return Math.round((tax / taxable) * 100);
};

export default function GstPage() {
  const t = useT(S);
  const P = useMemo(() => presets(), []);
  // Opens on the current month. A blank range reports all time, which is
  // never what a GST page is being opened for.
  const [from, setFrom] = useState(P[0].from);
  const [to, setTo] = useState(P[0].to);
  const [preset, setPreset] = useState('this_month');
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading');   // loading | ready | failed
  const [accounts, setAccounts] = useState([]);
  const [exporting, setExporting] = useState(false);

  const [q, setQ] = useState('');
  const [rate, setRate] = useState('');
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState({ col: 'date', dir: 'asc' });

  const run = (f = from, tt = to) => {
    setState('loading');
    return accountingApi.gstReport({ from: f || undefined, to: tt || undefined })
      .then((d) => { setData(d); setState('ready'); })
      .catch(() => { setData(null); setState('failed'); });
  };

  const applyPreset = (p) => {
    setPreset(p.key); setFrom(p.from); setTo(p.to);
    run(p.from, p.to);
  };

  const downloadGstr1Json = () => {
    const sameMonth = from && to && from.slice(0, 7) === to.slice(0, 7);
    setExporting(true);
    accountingApi.gstExport({
      period: sameMonth ? from.slice(0, 7) : undefined,
      from: from || undefined,
      to: to || undefined,
    })
      .then((json) => downloadJson(`gstr1-${json.fp || 'period'}.json`, json))
      .catch(() => {})
      .finally(() => setExporting(false));
  };

  useEffect(() => {
    run();
    ledgerApi.accounts().then(setAccounts).catch(() => setAccounts([]));
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);

  const acct = (k) => accounts.find((a) => a.key === k)?.balance || 0;
  const output = round2(acct('cgst_payable') + acct('sgst_payable') + acct('igst_payable'));
  const input = round2(acct('cgst_input') + acct('sgst_input') + acct('igst_input'));
  const net = round2(output - input);

  const rates = useMemo(() => {
    if (!data) return [];
    return [...new Set(data.rows.map(rateOf).filter((r) => r !== null))].sort((a, b) => a - b);
  }, [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    let out = data.rows.filter((r) => {
      if (needle && !`${r.invoiceNo} ${r.clientName} ${r.gstNo || ''}`.toLowerCase().includes(needle)) return false;
      if (rate !== '' && String(rateOf(r)) !== String(rate)) return false;
      if (kind === 'b2b' && !r.gstNo) return false;
      if (kind === 'b2c' && r.gstNo) return false;
      return true;
    });
    const dir = sort.dir === 'asc' ? 1 : -1;
    out = [...out].sort((a, b) => {
      const x = a[sort.col]; const y = b[sort.col];
      if (typeof x === 'number' || typeof y === 'number') return ((Number(x) || 0) - (Number(y) || 0)) * dir;
      return String(x ?? '').localeCompare(String(y ?? '')) * dir;
    });
    return out;
  }, [data, q, rate, kind, sort]);

  /*
   * Totalled from the filtered rows, not from the API summary — a total that
   * ignores the filter above it is worse than no total, because it looks
   * authoritative while describing a different set of invoices.
   */
  const shownTotals = useMemo(() => rows.reduce((a, r) => ({
    taxable: a.taxable + (Number(r.taxable) || 0),
    cgst: a.cgst + (Number(r.cgst) || 0),
    sgst: a.sgst + (Number(r.sgst) || 0),
    igst: a.igst + (Number(r.igst) || 0),
    total: a.total + (Number(r.total) || 0),
  }), { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 }), [rows]);

  const filtered = !!(q || rate !== '' || kind);

  const grid = useMemo(() => ({
    headers: [t('invoice'), t('date'), t('client'), t('gstNo'), 'Rate %', t('taxable'), 'CGST', 'SGST', 'IGST', t('total')],
    // Numbers go out as numbers — a spreadsheet cannot sum "₹1,234.00".
    rows: rows.map((r) => [
      r.invoiceNo, r.date, r.clientName, r.gstNo || '', rateOf(r) ?? '',
      round2(r.taxable), round2(r.cgst), round2(r.sgst), round2(r.igst), round2(r.total),
    ]),
  }), [rows, t]);

  const sortBy = (col) => setSort((s) => ({ col, dir: s.col === col && s.dir === 'asc' ? 'desc' : 'asc' }));
  const caret = (col) => (sort.col === col ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : '');

  const TH = ({ col, children, right }) => (
    <th
      onClick={() => sortBy(col)}
      data-testid={`sort-${col}`}
      style={{ textAlign: right ? 'right' : 'left', cursor: 'pointer', whiteSpace: 'nowrap', userSelect: 'none' }}
    >
      {children}{caret(col)}
    </th>
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-4" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>{t('title')}</h2>
          <div style={{ fontSize: 12, color: 'var(--text3)' }} data-testid="period-caption">
            {from || '—'} → {to || '—'}
          </div>
        </div>
        {data && (
          <ExportButtons title={t('gstr1')} grid={grid} fileBase={`gstr1-${from}-to-${to}`}
            labels={{ csv: t('exportCsv'), excel: t('exportExcel'), pdf: t('exportPdf'), print: t('print') }}>
            <button className="btn btn-sm btn-primary" onClick={downloadGstr1Json} disabled={exporting}>
              {exporting ? t('busyExport') : t('exportGstr1')}
            </button>
          </ExportButtons>
        )}
      </div>

      {/* Period — the first decision on a filing screen, so it comes first. */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          {P.map((p) => (
            <button key={p.key} data-testid={`preset-${p.key}`}
              className={`btn btn-sm ${preset === p.key ? 'btn-primary' : ''}`}
              onClick={() => applyPreset(p)}>{p.label}</button>
          ))}
          <div style={{ width: 1, height: 28, background: 'var(--border)', margin: '0 4px' }} />
          <div className="form-group" style={{ margin: 0 }}>
            <label>{t('from')}</label>
            <input className="input" type="date" data-testid="gst-from" value={from}
              onChange={(e) => { setFrom(e.target.value); setPreset('custom'); }} />
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label>{t('to')}</label>
            <input className="input" type="date" data-testid="gst-to" value={to}
              onChange={(e) => { setTo(e.target.value); setPreset('custom'); }} />
          </div>
          <button className="btn btn-primary btn-sm" data-testid="gst-run" onClick={() => run()}>{t('run')}</button>
        </div>
      </div>

      {state === 'loading' && (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }} data-testid="gst-loading">
          {t('loading')}
        </div>
      )}

      {state === 'failed' && (
        <div className="card" style={{ textAlign: 'center', padding: 32 }} data-testid="gst-failed">
          <div style={{ marginBottom: 10 }}>{t('failed')}</div>
          <button className="btn btn-primary btn-sm" onClick={() => run()}>{t('retry')}</button>
        </div>
      )}

      {state === 'ready' && data && (
        <>
          <KpiGrid>
            <Kpi label={t('taxable')} value={money(data.summary.taxable)} icon="🧾" color="var(--text)" />
            <Kpi label="CGST" value={money(data.summary.cgst)} icon="🧮" color="var(--blue)" />
            <Kpi label="SGST" value={money(data.summary.sgst)} icon="🧮" color="var(--blue)" />
            <Kpi label="IGST" value={money(data.summary.igst)} icon="🧮" color="var(--blue)" />
            <Kpi label={t('total')} value={money(data.summary.total)} icon="💳" color="var(--green)" />
            <Kpi label={t('count')} value={data.summary.count} icon="📄" color="var(--text)" />
          </KpiGrid>

          <div className="card" style={{ marginBottom: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{t('gstr3b')}</h3>
            <Row label={t('output')} value={money(output)} />
            <Row label={t('input')} value={'− ' + money(input)} />
            <div style={{ borderTop: '1px solid var(--border)', marginTop: 6, paddingTop: 6 }}>
              <Row label={t('netPayable')} value={money(net)} bold color={net > 0 ? 'var(--red)' : 'var(--green)'} />
            </div>
            <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 6 }}>
              {net > 0 ? `⚠ ${t('due')} ${money(net)}` : `✅ ${t('credit')} ${money(Math.abs(net))}`}
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)' }}>
              <div className="flex" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 15 }}>{t('gstr1')}</strong>
                <span style={{ fontSize: 12, color: 'var(--text3)' }} data-testid="row-count">
                  {t('showing')} {rows.length} {t('of')} {data.rows.length}
                </span>
              </div>
              <div className="flex" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                <input className="input" data-testid="gst-search" placeholder={t('search')}
                  value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 220, flex: '1 1 220px' }} />
                <select className="input" data-testid="gst-kind" value={kind} onChange={(e) => setKind(e.target.value)} style={{ width: 170 }}>
                  <option value="">{t('allKinds')}</option>
                  <option value="b2b">{t('b2b')}</option>
                  <option value="b2c">{t('b2c')}</option>
                </select>
                <select className="input" data-testid="gst-rate" value={rate} onChange={(e) => setRate(e.target.value)} style={{ width: 130 }}>
                  <option value="">{t('allRates')}</option>
                  {rates.map((r) => <option key={r} value={r}>{r}%</option>)}
                </select>
                {filtered && (
                  <button className="btn btn-sm" data-testid="gst-clear"
                    onClick={() => { setQ(''); setRate(''); setKind(''); }}>{t('clear')}</button>
                )}
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table className="table table-sm" style={{ minWidth: 820, margin: 0 }}>
                <thead>
                  <tr>
                    <TH col="invoiceNo">{t('invoice')}</TH>
                    <TH col="date">{t('date')}</TH>
                    <TH col="clientName">{t('client')}</TH>
                    <th style={{ textAlign: 'left' }}>{t('gstNo')}</th>
                    <th style={{ textAlign: 'right' }}>Rate</th>
                    <TH col="taxable" right>{t('taxable')}</TH>
                    <th style={{ textAlign: 'right' }}>CGST</th>
                    <th style={{ textAlign: 'right' }}>SGST</th>
                    <th style={{ textAlign: 'right' }}>IGST</th>
                    <TH col="total" right>{t('total')}</TH>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr><td colSpan={10} style={{ textAlign: 'center', color: 'var(--text3)', padding: 24 }} data-testid="gst-empty">
                      {t('none')}
                    </td></tr>
                  )}
                  {rows.map((r, i) => (
                    <tr key={`${r.invoiceNo}-${i}`} data-testid="gst-row">
                      <td style={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{r.invoiceNo}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{r.date}</td>
                      <td>{r.clientName}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: 11 }}>
                        {r.gstNo || <span style={{ color: 'var(--text3)' }}>B2C</span>}
                      </td>
                      <td style={{ textAlign: 'right', color: 'var(--text3)' }}>{rateOf(r) ?? '—'}%</td>
                      <td style={{ textAlign: 'right' }}>{money(r.taxable)}</td>
                      <td style={{ textAlign: 'right' }}>{money(r.cgst)}</td>
                      <td style={{ textAlign: 'right' }}>{money(r.sgst)}</td>
                      <td style={{ textAlign: 'right' }}>{money(r.igst)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>{money(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
                {rows.length > 0 && (
                  <tfoot>
                    <tr style={{ borderTop: '2px solid var(--border)', fontWeight: 700, background: 'var(--surface2)' }}>
                      <td colSpan={5} style={{ padding: '8px 6px' }} data-testid="totals-label">
                        {t('totalsRow')}{filtered ? ` (${rows.length})` : ''}
                      </td>
                      <td style={{ textAlign: 'right' }} data-testid="total-taxable">{money(shownTotals.taxable)}</td>
                      <td style={{ textAlign: 'right' }}>{money(shownTotals.cgst)}</td>
                      <td style={{ textAlign: 'right' }}>{money(shownTotals.sgst)}</td>
                      <td style={{ textAlign: 'right' }}>{money(shownTotals.igst)}</td>
                      <td style={{ textAlign: 'right' }} data-testid="total-total">{money(shownTotals.total)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Row({ label, value, bold, color }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
      <span style={{ fontWeight: bold ? 700 : 400 }}>{label}</span>
      <span style={{ fontWeight: bold ? 700 : 500, color: color || 'var(--text)' }}>{value}</span>
    </div>
  );
}

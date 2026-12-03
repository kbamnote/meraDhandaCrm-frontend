/**
 * Proforma Invoices — /accounting/proforma.
 *
 * The same list Sales Invoices shows under its 'Proforma' chip, given a
 * screen of its own: the same cards, the same actions and the same period /
 * amount filters, so moving between the two is not a context switch. It
 * reuses Sales Invoices' row component outright rather than copying it, so
 * a fix to one is a fix to both.
 *
 * A proforma is NOT a tax document — it says so on its own terms: "not a
 * demand for payment", and the real invoice follows at delivery. So this
 * screen deliberately leaves out what Sales has:
 *   * no Unpaid / Partial / Paid chips — nothing is owed on a proforma, and
 *     a status read off one would be a figure the books never saw
 *   * no Overdue filter, for the same reason
 *   * the KPIs count documents and quote value, and are kept out of the
 *     revenue figures the Sales screen reports (which skip proformas too)
 * The row component already hides Record payment, Credit note and Debit
 * note on a proforma, so what you can do here matches what the server will
 * accept.
 */
import { useEffect, useMemo, useState } from 'react';
import { ref, onValue, db } from '../../services/realtime';
// The same period presets Sales Invoices and the report screens use, so
// 'This Financial Year' means one thing wherever you pick it.
import { PERIODS } from '../../components/common/ReportShell';
import { useT } from '../../i18n/LanguageContext';
import CreateInvoiceFlow from '../../components/common/CreateInvoiceFlow';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';
import { downloadExcel } from '../../components/common/reportExport';
import { salesInvoiceGrid, exportFileName } from '../../utils/invoiceExport';
import { InvoiceRow, INVOICE_STRINGS } from './SalesInvoicesPage';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;

// Built on the row's own labels so a button reads the same here as it does
// on Sales Invoices, with this screen's headings added.
const S = {
  ...INVOICE_STRINGS,
  title:     { en: 'Proforma Invoices', hi: 'प्रोफॉर्मा इनवॉइस', hinglish: 'Proforma Invoices' },
  newPi:     { en: '+ New proforma', hi: '+ नया प्रोफॉर्मा', hinglish: '+ Naya proforma' },
  count:     { en: 'Proformas', hi: 'प्रोफॉर्मा', hinglish: 'Proformas' },
  value:     { en: 'Quoted value', hi: 'कुल मूल्य', hinglish: 'Quoted value' },
  cancelledCount: { en: 'Cancelled', hi: 'रद्द', hinglish: 'Cancelled' },
  live:      { en: 'Live', hi: 'चालू', hinglish: 'Live' },
  none:      { en: 'No proforma invoices yet.', hi: 'अभी कोई प्रोफॉर्मा नहीं।', hinglish: 'Abhi koi proforma nahi.' },
  noMatch:   { en: 'Nothing matches this filter.', hi: 'कुछ नहीं मिला।', hinglish: 'Kuch nahi mila.' },
  searchPi:  { en: 'Search no / client…', hi: 'खोजें…', hinglish: 'Search…' },
  allTime:   { en: 'All Time', hi: 'सब समय', hinglish: 'All Time' },
  customPeriod: { en: 'Custom…', hi: 'कस्टम…', hinglish: 'Custom…' },
  clear:     { en: 'Clear', hi: 'हटाएँ', hinglish: 'Clear' },
  docs:      { en: 'proformas', hi: 'प्रोफॉर्मा', hinglish: 'proformas' },
  ofTotal:   { en: 'of', hi: 'में से', hinglish: 'of' },
  notADemand: {
    en: 'A proforma is not a demand for payment — the tax invoice follows at delivery.',
    hi: 'प्रोफॉर्मा भुगतान की माँग नहीं है — टैक्स इनवॉइस डिलीवरी पर बनेगा।',
    hinglish: 'Proforma payment ki demand nahi hai — tax invoice delivery par banega.',
  },
};

export default function ProformaPage() {
  const t = useT(S);
  const [invoices, setInvoices] = useState({});
  const [showCreate, setShowCreate] = useState(false);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [period, setPeriod] = useState('all');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [minAmt, setMinAmt] = useState('');
  const [maxAmt, setMaxAmt] = useState('');

  useEffect(() => {
    const u = onValue(ref(db, 'mpw/invoices'), (s) => setInvoices(s.val() || {}));
    return () => u();
  }, []);

  // Only proformas. Everything else on this screen works off this list, so
  // a tax invoice can never appear here by any route through the filters.
  const list = useMemo(() => Object.entries(invoices)
    .map(([id, v]) => ({ ...v, id }))
    .filter((i) => i.type === 'proforma')
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), [invoices]);

  const range = useMemo(() => {
    if (period === 'custom') return custom;
    if (period === 'all') return {};
    const p = PERIODS.find((x) => x.key === period);
    return p && p.range ? p.range() : {};
  }, [period, custom]);

  /**
   * Everything except the Live / Cancelled chips, so the cards above can
   * summarise the period you picked while still breaking it down — clicking
   * 'Cancelled' should not collapse the Cancelled card to match itself.
   */
  const inScope = useMemo(() => list.filter((i) => {
    const d = i.date || '';
    if (range.from && d < range.from) return false;
    if (range.to && d > range.to) return false;
    const total = Number(i.total) || 0;
    if (minAmt !== '' && total < Number(minAmt)) return false;
    if (maxAmt !== '' && total > Number(maxAmt)) return false;
    if (q) {
      const s = q.toLowerCase();
      if (!String(i.invoiceNo || '').toLowerCase().includes(s)
        && !String(i.clientName || '').toLowerCase().includes(s)) return false;
    }
    return true;
  }), [list, range.from, range.to, minAmt, maxAmt, q]);

  const filtered = useMemo(() => inScope.filter((i) => {
    if (filter === 'live') return i.status !== 'void';
    if (filter === 'void') return i.status === 'void';
    return true;
  }), [inScope, filter]);

  const anyFilter = period !== 'all' || minAmt !== '' || maxAmt !== '' || !!q;
  const clearFilters = () => {
    setPeriod('all'); setCustom({ from: '', to: '' });
    setMinAmt(''); setMaxAmt(''); setQ('');
  };

  // The cards follow the filters, as they do on Sales. A cancelled proforma
  // is worth nothing, so it is counted but not valued.
  const { value, liveCount, voidCount } = useMemo(() => {
    let v = 0; let live = 0; let dead = 0;
    for (const i of inScope) {
      if (i.status === 'void') { dead += 1; continue; }
      live += 1;
      v += (Number(i.total) || 0);
    }
    return { value: round2(v), liveCount: live, voidCount: dead };
  }, [inScope]);

  return (
    <div>
      <div className="flex items-center justify-between mb-4" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>{t('title')}</h2>
        <div className="flex" style={{ gap: 6 }}>
          {/* Exports what the list below shows — chip, period, amount and
              search all apply. */}
          <button className="btn btn-ghost btn-sm" data-testid="export-excel" disabled={!filtered.length}
            title={`Download these ${filtered.length} proformas as an Excel file`}
            onClick={() => downloadExcel(exportFileName('proforma-invoices'), salesInvoiceGrid(filtered))}>
            ⬇️ Export Excel
          </button>
          <button className="btn btn-primary btn-sm" data-testid="new-proforma"
            onClick={() => setShowCreate(true)}>{t('newPi')}</button>
        </div>
      </div>

      <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 10 }}>{t('notADemand')}</div>

      <KpiGrid min={170}>
        <Kpi label={t('count')} value={liveCount} icon="📄" color="var(--text)" />
        <Kpi label={t('value')} value={inr(value)} icon="💰" color="var(--blue, #C05621)" />
        <Kpi label={t('cancelledCount')} value={voidCount} icon="🚫" color="var(--text3)" />
      </KpiGrid>

      <div className="flex" style={{ gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {[['all', t('all')], ['live', t('live')], ['void', t('void')]].map(([k, label]) => (
          <button key={k} className="btn btn-xs" data-testid={`pi-chip-${k}`} onClick={() => setFilter(k)}
            style={{ background: filter === k ? 'var(--blue, #C05621)' : 'var(--surface2)', color: filter === k ? '#fff' : 'var(--text2)', border: 'none', borderRadius: 14 }}>
            {label}
          </button>
        ))}
        <input className="input" style={{ marginLeft: 'auto', maxWidth: 240 }} placeholder={t('searchPi')}
          data-testid="pi-search" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="card" style={{ padding: '10px 12px', marginBottom: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input" style={{ width: 'auto', minWidth: 160 }} value={period}
          data-testid="pi-period" onChange={(e) => setPeriod(e.target.value)}>
          <option value="all">📅 {t('allTime')}</option>
          {PERIODS.filter((p) => p.key !== 'custom').map((p) => (
            <option key={p.key} value={p.key}>📅 {p.label}</option>
          ))}
          <option value="custom">📅 {t('customPeriod')}</option>
        </select>

        {period === 'custom' && (
          <>
            <input className="input" type="date" style={{ width: 150 }} value={custom.from}
              data-testid="pi-from" max={custom.to || undefined}
              onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
            <span style={{ color: 'var(--text3)' }}>→</span>
            <input className="input" type="date" style={{ width: 150 }} value={custom.to}
              data-testid="pi-to" min={custom.from || undefined}
              onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
          </>
        )}

        <input className="input" type="number" min="0" style={{ width: 120 }} placeholder="Min ₹"
          data-testid="pi-min" value={minAmt} onChange={(e) => setMinAmt(e.target.value)} />
        <input className="input" type="number" min="0" style={{ width: 120 }} placeholder="Max ₹"
          data-testid="pi-max" value={maxAmt} onChange={(e) => setMaxAmt(e.target.value)} />

        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text3)' }}>
          {filtered.length === list.length
            ? `${list.length} ${t('docs')}`
            : `${filtered.length} ${t('ofTotal')} ${list.length}`}
        </span>
        {anyFilter && (
          <button type="button" className="btn btn-xs btn-ghost" data-testid="pi-clear"
            onClick={clearFilters}>{t('clear')}</button>
        )}
      </div>

      {!list.length && (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>{t('none')}</div>
      )}
      {list.length > 0 && !filtered.length && (
        <div className="card" style={{ textAlign: 'center', padding: 30, color: 'var(--text3)' }}>{t('noMatch')}</div>
      )}
      {filtered.map((inv) => <InvoiceRow key={inv.id} inv={inv} t={t} />)}

      {/* The document kind is already decided by the screen you are on, so
          the type picker is skipped. */}
      {showCreate && (
        <CreateInvoiceFlow forceType="proforma" onClose={() => setShowCreate(false)} onCreated={() => setShowCreate(false)} />
      )}
    </div>
  );
}

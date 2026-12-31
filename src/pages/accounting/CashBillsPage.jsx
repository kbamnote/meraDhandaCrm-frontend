import Icon from '../../components/common/Icon';
/**
 * Non-GST Bills (cash bills) — /accounting/cash-bills.
 *
 * The sale you make to a customer who is not registered for GST: priced,
 * delivered, owed and paid, with no tax charged on it. The kind already
 * existed (`type: 'cash'`, "CASH BILL" in print, tax forced to zero by the
 * create route) but had no screen, so the only way to reach it was the type
 * picker on a blank invoice form — which is why the shop had been raising
 * proformas instead and then wondering why Total Sales read ₹0.
 *
 * This is modelled on Sales Invoices, NOT on Proforma, and the difference is
 * the whole point. A cash bill is a document of record:
 *   * it posts to the ledger and counts in Total Sales
 *   * it carries Unpaid / Partial / Paid, and can be chased
 *   * Record payment, Credit note and Debit note all work on it
 * The one thing it does not do is appear in the GST returns — see
 * GST_REPORTABLE in the backend's config/invoiceKinds.js. So the cards here
 * are money, not document counts.
 *
 * It reuses Sales Invoices' row component outright rather than copying it,
 * so a fix to one is a fix to both.
 */
import { useEffect, useMemo, useState } from 'react';
import useRowsOnScroll from '../../hooks/useRowsOnScroll';
import { useLocation } from 'react-router-dom';
import { ref, onValue, db } from '../../services/realtime';
// The same period presets Sales Invoices and the report screens use, so
// 'This Financial Year' means one thing wherever you pick it.
import { PERIODS } from '../../components/common/ReportShell';
import { useT } from '../../i18n/LanguageContext';
import CreateInvoiceFlow from '../../components/common/CreateInvoiceFlow';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';
import { downloadExcel } from '../../components/common/reportExport';
import { salesInvoiceGrid, exportFileName } from '../../utils/invoiceExport';
import { InvoiceRow, INVOICE_STRINGS, INVOICE_LIST_FIELDS } from './SalesInvoicesPage';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;

// Built on the row's own labels so a button reads the same here as it does
// on Sales Invoices, with this screen's headings added.
const S = {
  ...INVOICE_STRINGS,
  title:     { en: 'Non-GST Bills', hi: 'नॉन-जीएसटी बिल', hinglish: 'Non-GST Bills' },
  newBill:   { en: '+ New non-GST bill', hi: '+ नया नॉन-जीएसटी बिल', hinglish: '+ Naya non-GST bill' },
  sales:     { en: 'Total', hi: 'कुल', hinglish: 'Total', gu: 'કુલ', mr: 'एकूण' },
  received:  { en: 'Received', hi: 'प्राप्त', hinglish: 'Received' },
  outstanding: { en: 'Outstanding', hi: 'बकाया', hinglish: 'Outstanding' },
  billCount: { en: 'Bills', hi: 'बिल', hinglish: 'Bills' },
  none:      { en: 'No non-GST bills yet.', hi: 'अभी कोई नॉन-जीएसटी बिल नहीं।', hinglish: 'Abhi koi non-GST bill nahi.' },
  noMatch:   { en: 'Nothing matches this filter.', hi: 'कुछ नहीं मिला।', hinglish: 'Kuch nahi mila.' },
  searchCb:  { en: 'Search no / client…', hi: 'खोजें…', hinglish: 'Search…' },
  allTime:   { en: 'All Time', hi: 'सब समय', hinglish: 'All Time' },
  customPeriod: { en: 'Custom…', hi: 'कस्टम…', hinglish: 'Custom…' },
  clear:     { en: 'Clear', hi: 'हटाएँ', hinglish: 'Clear', gu: 'સાફ', mr: 'साफ करा' },
  docs:      { en: 'bills', hi: 'बिल', hinglish: 'bills' },
  ofTotal:   { en: 'of', hi: 'में से', hinglish: 'of' },
  isASale:   {
    en: 'A non-GST bill is a real sale — it counts in Total Sales and can be paid. No GST is charged on it, and it stays out of your GST returns.',
    hi: 'नॉन-जीएसटी बिल असली बिक्री है — यह कुल बिक्री में गिना जाता है और इसका भुगतान लिया जा सकता है। इस पर जीएसटी नहीं लगता और यह जीएसटी रिटर्न में नहीं जाता।',
    hinglish: 'Non-GST bill asli sale hai — Total Sales mein ginta hai aur payment le sakte hain. Is par GST nahi lagta aur GST return mein nahi jata.',
  },
};

export default function CashBillsPage() {
  const t = useT(S);
  const restored = useLocation().state?.accountingFilters || {};
  const [invoices, setInvoices] = useState({});
  const [showCreate, setShowCreate] = useState(false);
  const [filter, setFilter] = useState(restored.filter ?? 'all');
  const [q, setQ] = useState(restored.q ?? '');
  const [period, setPeriod] = useState(restored.period ?? 'all');
  const [custom, setCustom] = useState(restored.custom ?? { from: '', to: '' });
  const [minAmt, setMinAmt] = useState(restored.minAmt ?? '');
  const [maxAmt, setMaxAmt] = useState(restored.maxAmt ?? '');
  const [overdueOnly, setOverdueOnly] = useState(restored.overdueOnly ?? false);
  const returnFilters = { filter, q, period, custom, minAmt, maxAmt, overdueOnly };

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Only the fields the cards draw — see INVOICE_LIST_FIELDS. The whole
  // collection with every line item was 1.15 MB on a real tenant, fetched
  // again on every visit; this is a fraction of it.
  useEffect(() => {
    const u = onValue(ref(db, 'mpw/invoices'), (s) => setInvoices(s.val() || {}), { fields: INVOICE_LIST_FIELDS });
    return () => u();
  }, []);

  // Only cash bills. Everything else on this screen works off this list, so
  // a tax invoice can never appear here by any route through the filters.
  const list = useMemo(() => Object.entries(invoices)
    .map(([id, v]) => ({ ...v, id }))
    .filter((i) => i.type === 'cash')
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), [invoices]);

  const range = useMemo(() => {
    if (period === 'custom') return custom;
    if (period === 'all') return {};
    const p = PERIODS.find((x) => x.key === period);
    return p && p.range ? p.range() : {};
  }, [period, custom]);

  /**
   * Everything except the status chips, so the cards above can summarise the
   * period you picked while still breaking it down — clicking 'Paid' should
   * not collapse the Outstanding card to match itself.
   */
  const inScope = useMemo(() => list.filter((i) => {
    const d = i.date || '';
    if (range.from && d < range.from) return false;
    if (range.to && d > range.to) return false;
    const total = Number(i.total) || 0;
    if (minAmt !== '' && total < Number(minAmt)) return false;
    if (maxAmt !== '' && total > Number(maxAmt)) return false;
    if (overdueOnly && !(i.dueDate && i.dueDate < today && i.status !== 'paid' && i.status !== 'void')) return false;
    if (q) {
      const s = q.toLowerCase();
      if (!String(i.invoiceNo || '').toLowerCase().includes(s)
        && !String(i.clientName || '').toLowerCase().includes(s)) return false;
    }
    return true;
  }), [list, range.from, range.to, minAmt, maxAmt, overdueOnly, q, today]);

  const filtered = useMemo(() => inScope.filter((i) => (
    filter === 'all' || (i.status || 'unpaid') === filter
  )), [inScope, filter]);

  const [shown, moreRows] = useRowsOnScroll(filtered, {
    startOver: JSON.stringify([filter, q, period, custom, minAmt, maxAmt, overdueOnly]),
  });

  const anyFilter = period !== 'all' || minAmt !== '' || maxAmt !== '' || overdueOnly || !!q;
  const clearFilters = () => {
    setPeriod('all'); setCustom({ from: '', to: '' });
    setMinAmt(''); setMaxAmt(''); setOverdueOnly(false); setQ('');
  };

  // Money, because a cash bill is money — unlike the Proforma screen, where
  // the cards count documents. A cancelled bill is not a sale and is left
  // out of all three figures.
  const { sales, received, outstanding, billCount } = useMemo(() => {
    let s = 0; let r = 0; let n = 0;
    for (const i of inScope) {
      if (i.status === 'void') continue;
      n += 1;
      s += (Number(i.total) || 0);
      r += (Number(i.paidAmount) || 0);
    }
    return { sales: round2(s), received: round2(r), outstanding: round2(s - r), billCount: n };
  }, [inScope]);

  return (
    <div>
      <div className="flex items-center justify-between mb-4" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2 className="crm-page-title">{t('title')}</h2>
        <div className="flex" style={{ gap: 6 }}>
          {/* Exports what the list below shows — chip, period, amount and
              search all apply. */}
          <button className="btn btn-ghost btn-sm" data-testid="export-excel" disabled={!filtered.length}
            title={`Download these ${filtered.length} bills as an Excel file`}
            onClick={() => downloadExcel(exportFileName('non-gst-bills'), salesInvoiceGrid(filtered))}>
           <Icon name="Download" />  Export Excel
          </button>
          <button className="btn btn-primary btn-sm" data-testid="new-cash-bill"
            onClick={() => setShowCreate(true)}>{t('newBill')}</button>
        </div>
      </div>

      <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 10 }}>{t('isASale')}</div>

      <KpiGrid>
        <Kpi label={t('sales')} value={inr(sales)} icon="📈" color="var(--green)" />
        <Kpi label={t('received')} value={inr(received)} icon="✅" color="var(--text)" />
        <Kpi label={t('outstanding')} value={inr(outstanding)} icon="🤝" color="var(--amber)" />
        <Kpi label={t('billCount')} value={billCount} icon="💵" color="var(--text)" />
      </KpiGrid>

      <div className="flex" style={{ gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {[['all', t('all')], ['unpaid', t('unpaid')], ['partial', t('partial')], ['paid', t('paid')], ['void', t('void')]].map(([k, label]) => (
          <button key={k} className={`ui-pill${filter === k ? ' is-on' : ''}`} data-testid={`cb-chip-${k}`} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
        <input className="input" style={{ marginLeft: 'auto', maxWidth: 240 }} placeholder={t('searchCb')}
          data-testid="cb-search" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="card" style={{ padding: '10px 12px', marginBottom: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input" style={{ width: 'auto', minWidth: 160 }} value={period}
          data-testid="cb-period" onChange={(e) => setPeriod(e.target.value)}>
          <option value="all">📅 {t('allTime')}</option>
          {PERIODS.filter((p) => p.key !== 'custom').map((p) => (
            <option key={p.key} value={p.key}>📅 {p.label}</option>
          ))}
          <option value="custom">📅 {t('customPeriod')}</option>
        </select>

        {period === 'custom' && (
          <>
            <input className="input" type="date" style={{ width: 150 }} value={custom.from}
              data-testid="cb-from" max={custom.to || undefined}
              onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
            <span style={{ color: 'var(--text3)' }}>→</span>
            <input className="input" type="date" style={{ width: 150 }} value={custom.to}
              data-testid="cb-to" min={custom.from || undefined}
              onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
          </>
        )}

        <input className="input" type="number" min="0" style={{ width: 120 }} placeholder="Min ₹"
          data-testid="cb-min" value={minAmt} onChange={(e) => setMinAmt(e.target.value)} />
        <input className="input" type="number" min="0" style={{ width: 120 }} placeholder="Max ₹"
          data-testid="cb-max" value={maxAmt} onChange={(e) => setMaxAmt(e.target.value)} />

        <label className="flex items-center" style={{ gap: 4, fontSize: 12, color: 'var(--text2)' }}>
          <input type="checkbox" data-testid="cb-overdue" checked={overdueOnly}
            onChange={(e) => setOverdueOnly(e.target.checked)} />
          {t('overdues')}
        </label>

        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text3)' }}>
          {filtered.length === list.length
            ? `${list.length} ${t('docs')}`
            : `${filtered.length} ${t('ofTotal')} ${list.length}`}
        </span>
        {anyFilter && (
          <button type="button" className="btn btn-xs btn-ghost" data-testid="cb-clear"
            onClick={clearFilters}>{t('clear')}</button>
        )}
      </div>

      {!list.length && (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>{t('none')}</div>
      )}
      {list.length > 0 && !filtered.length && (
        <div className="card" style={{ textAlign: 'center', padding: 30, color: 'var(--text3)' }}>{t('noMatch')}</div>
      )}
      {/* The row is Sales Invoices' own, so Record payment, Credit note,
          Debit note, Edit and Delete all behave exactly as they do there. */}
      {shown.map((inv) => <InvoiceRow key={inv.id} inv={inv} t={t} returnFilters={returnFilters} />)}
      {moreRows}

      {/* The document kind is already decided by the screen you are on, so
          the type picker is skipped. */}
      {showCreate && (
        <CreateInvoiceFlow forceType="cash" onClose={() => setShowCreate(false)} onCreated={() => setShowCreate(false)} />
      )}
    </div>
  );
}

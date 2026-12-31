import Icon from '../../components/common/Icon';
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
import useRowsOnScroll from '../../hooks/useRowsOnScroll';
import { useLocation, useNavigate } from 'react-router-dom';
import { documentReturnState } from '../../utils/documentNavigation';
import { ref, onValue, db } from '../../services/realtime';
// The same period presets Sales Invoices and the report screens use, so
// 'This Financial Year' means one thing wherever you pick it.
import { PERIODS } from '../../components/common/ReportShell';
import { useT } from '../../i18n/LanguageContext';
import CreateInvoiceFlow from '../../components/common/CreateInvoiceFlow';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';
import { downloadExcel } from '../../components/common/reportExport';
import { salesInvoiceGrid, exportFileName } from '../../utils/invoiceExport';
import { accountingApi, describeError } from '../../services/api';
import { showToast } from '../../components/common/toast';
import { InvoiceRow, INVOICE_STRINGS, INVOICE_LIST_FIELDS } from './SalesInvoicesPage';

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
  invoiced:  { en: 'Invoiced', hi: 'इनवॉइस हुआ', hinglish: 'Invoiced' },
  none:      { en: 'No proforma invoices yet.', hi: 'अभी कोई प्रोफॉर्मा नहीं।', hinglish: 'Abhi koi proforma nahi.' },
  noMatch:   { en: 'Nothing matches this filter.', hi: 'कुछ नहीं मिला।', hinglish: 'Kuch nahi mila.' },
  searchPi:  { en: 'Search no / client…', hi: 'खोजें…', hinglish: 'Search…' },
  allTime:   { en: 'All Time', hi: 'सब समय', hinglish: 'All Time' },
  customPeriod: { en: 'Custom…', hi: 'कस्टम…', hinglish: 'Custom…' },
  clear:     { en: 'Clear', hi: 'हटाएँ', hinglish: 'Clear', gu: 'સાફ', mr: 'साफ करा' },
  docs:      { en: 'proformas', hi: 'प्रोफॉर्मा', hinglish: 'proformas' },
  ofTotal:   { en: 'of', hi: 'में से', hinglish: 'of' },
  toInvoice: { en: 'Convert to Invoice', hi: 'इनवॉइस बनाएं', hinglish: 'Invoice banayein' },
  toCash:    { en: 'Non-GST bill', hi: 'नॉन-जीएसटी बिल', hinglish: 'Non-GST bill' },
  becameInv: { en: 'Invoiced as', hi: 'इनवॉइस बना', hinglish: 'Invoice bana' },
  notADemand: {
    en: 'A proforma is not a demand for payment — the tax invoice follows at delivery.',
    hi: 'प्रोफॉर्मा भुगतान की माँग नहीं है — टैक्स इनवॉइस डिलीवरी पर बनेगा।',
    hinglish: 'Proforma payment ki demand nahi hai — tax invoice delivery par banega.',
  },
};

export default function ProformaPage() {
  const t = useT(S);
  const navigate = useNavigate();
  const location = useLocation();
  const restored = location.state?.accountingFilters || {};
  const [invoices, setInvoices] = useState({});
  const [showCreate, setShowCreate] = useState(false);
  const [filter, setFilter] = useState(restored.filter ?? 'all');
  const [q, setQ] = useState(restored.q ?? '');
  const [period, setPeriod] = useState(restored.period ?? 'all');
  const [custom, setCustom] = useState(restored.custom ?? { from: '', to: '' });
  const [minAmt, setMinAmt] = useState(restored.minAmt ?? '');
  const [maxAmt, setMaxAmt] = useState(restored.maxAmt ?? '');
  const returnFilters = { filter, q, period, custom, minAmt, maxAmt };
  const [converting, setConverting] = useState(null);
  const [busy, setBusy] = useState(null);

  // Only the fields the cards draw — see INVOICE_LIST_FIELDS. The whole
  // collection with every line item was 1.15 MB on a real tenant, fetched
  // again on every visit; this is a fraction of it.
  useEffect(() => {
    const u = onValue(ref(db, 'mpw/invoices'), (s) => setInvoices(s.val() || {}), { fields: INVOICE_LIST_FIELDS });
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
    // Live means still an open offer: not cancelled, and not already
    // turned into a bill — a converted one is counted on Sales now, and
    // showing it as live here would have it counted twice.
    if (filter === 'live') return i.status !== 'void' && !i.convertedToInvoiceNo;
    if (filter === 'done') return !!i.convertedToInvoiceNo && i.status !== 'void';
    if (filter === 'void') return i.status === 'void';
    return true;
  }), [inScope, filter]);

  /**
   * Turn the proforma into the tax invoice it was promising.
   *
   * Until this existed a proforma was a dead end. It is kept out of Total
   * Sales and out of the bills a receipt may be allocated to — correctly,
   * it is an offer and not money owed — which meant that money received for
   * the work had nowhere to land and the document went on reading "Unpaid"
   * whatever you did. Raising the real bill from it is the way out, and it
   * carries the lines, the party and the pricing across untouched.
   */
  const convert = async (pi, to = 'invoice') => {
    setBusy(pi.id);
    try {
      setConverting({ to, draft: await accountingApi.offerDraft(pi.id, to) });
    } catch (e) {
      showToast(describeError(e, e.response?.data?.error || 'Could not convert'), 'error');
    } finally { setBusy(null); }
  };

  const [shown, moreRows] = useRowsOnScroll(filtered, {
    startOver: JSON.stringify([filter, q, period, custom, minAmt, maxAmt]),
  });

  const anyFilter = period !== 'all' || minAmt !== '' || maxAmt !== '' || !!q;
  const clearFilters = () => {
    setPeriod('all'); setCustom({ from: '', to: '' });
    setMinAmt(''); setMaxAmt(''); setQ('');
  };

  // The cards follow the filters, as they do on Sales. A cancelled proforma
  // is worth nothing, so it is counted but not valued.
  const { value, liveCount, doneCount, voidCount } = useMemo(() => {
    let v = 0; let live = 0; let done = 0; let dead = 0;
    for (const i of inScope) {
      if (i.status === 'void') { dead += 1; continue; }
      // Already a bill: it belongs to Sales now, and counting it here too
      // would have the same work quoted and invoiced in two places.
      if (i.convertedToInvoiceNo) { done += 1; continue; }
      live += 1;
      v += (Number(i.total) || 0);
    }
    return { value: round2(v), liveCount: live, doneCount: done, voidCount: dead };
  }, [inScope]);

  return (
    <div>
      <div className="flex items-center justify-between mb-4" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2 className="crm-page-title">{t('title')}</h2>
        <div className="flex" style={{ gap: 6 }}>
          {/* Exports what the list below shows — chip, period, amount and
              search all apply. */}
          <button className="btn btn-ghost btn-sm" data-testid="export-excel" disabled={!filtered.length}
            title={`Download these ${filtered.length} proformas as an Excel file`}
            onClick={() => downloadExcel(exportFileName('proforma-invoices'), salesInvoiceGrid(filtered))}>
           <Icon name="Download" />  Export Excel
          </button>
          <button className="btn btn-primary btn-sm" data-testid="new-proforma"
            onClick={() => setShowCreate(true)}>{t('newPi')}</button>
        </div>
      </div>

      <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 10 }}>{t('notADemand')}</div>

      <KpiGrid min={170}>
        <Kpi label={t('count')} value={liveCount} icon="📄" color="var(--text)" />
        <Kpi label={t('value')} value={inr(value)} icon="💰" color="var(--blue, #C05621)" />
        <Kpi label={t('invoiced')} value={doneCount} icon="🧾" color="var(--green, #16A34A)" />
        <Kpi label={t('cancelledCount')} value={voidCount} icon="🚫" color="var(--text3)" />
      </KpiGrid>

      <div className="flex" style={{ gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {[['all', t('all')], ['live', t('live')], ['done', t('invoiced')], ['void', t('void')]].map(([k, label]) => (
          <button key={k} className={`ui-pill${filter === k ? ' is-on' : ''}`} data-testid={`pi-chip-${k}`} onClick={() => setFilter(k)}>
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
      {shown.map((inv) => (
        <div key={inv.id}>
          <InvoiceRow inv={inv} t={t} returnFilters={returnFilters} />
          {/* The one action a proforma has that a bill does not: become one.
              Once it has, the row says which bill it became instead. */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -4, marginBottom: 10 }}>
            {inv.convertedToInvoiceNo ? (
              <span style={{ fontSize: 11.5, color: 'var(--text3)' }} data-testid="pi-became">
                {t('becameInv')} <b>{inv.convertedToInvoiceNo}</b>
              </span>
            ) : inv.status !== 'void' && (
              <>
                {/* Two ways out, because not every customer is registered.
                    The cash bill charges no GST but is still a real sale —
                    it posts, it is owed, and it can be paid. */}
                <button type="button" className="btn btn-xs" data-testid="pi-to-cash"
                  disabled={busy === inv.id} style={{ marginRight: 6, background: 'var(--surface2)', borderColor: 'var(--border)' }}
                  onClick={() => convert(inv, 'cash')}>
                  {busy === inv.id ? '…' : `💵 ${t('toCash')}`}
                </button>
                <button type="button" className="btn btn-xs" data-testid="pi-convert"
                  disabled={busy === inv.id}
                  style={{ background: 'var(--green, #16A34A)', color: '#fff' }}
                  onClick={() => convert(inv)}>
                  {busy === inv.id ? '…' : `🧾 ${t('toInvoice')}`}
                </button>
              </>
            )}
          </div>
        </div>
      ))}
      {moreRows}

      {/* The document kind is already decided by the screen you are on, so
          the type picker is skipped. */}
      {showCreate && (
        <CreateInvoiceFlow forceType="proforma" onClose={() => setShowCreate(false)} onCreated={() => setShowCreate(false)} />
      )}

      {converting && (
        <CreateInvoiceFlow
          forceType={converting.to}
          prefill={converting.draft}
          onClose={() => setConverting(null)}
          onCreated={(inv) => {
            setConverting(null);
            if (inv && inv.id) navigate(`/invoice-view?id=${encodeURIComponent(inv.id)}`, { state: documentReturnState(location, returnFilters) });
          }}
        />
      )}
    </div>
  );
}

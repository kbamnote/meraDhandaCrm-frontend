import Icon, { IconLabel, plainIconLabel } from '../../components/common/Icon';
/**
 * Purchase Orders — /purchase-orders.
 *
 * An order is a bill before the goods arrive, so it is written with the same
 * form and priced by the same arithmetic. This page used to carry a cut-down
 * form of its own — item name, qty, rate, nothing else — which could only
 * produce orders that disagreed with the bills they became. That form is
 * gone; raising and editing both go through CreatePurchaseFlow.
 *
 * Status: open → received (posts to the ledger and moves stock) or cancelled.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { accountingApi, describeError } from '../../services/api';
import { showToast } from '../../components/common/toast';
import CreatePurchaseFlow from '../../components/common/CreatePurchaseFlow';
import { useT } from '../../i18n/LanguageContext';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';

const today = () => new Date().toISOString().slice(0, 10);
const monthsAgo = (n) => { const d = new Date(); d.setMonth(d.getMonth() - n); return d.toISOString().slice(0, 10); };
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

const S = {
  title:    { en: 'Purchase Orders', hi: 'खरीद आदेश', hinglish: 'Purchase Orders', gu: 'ખરીદ ઓર્ડર', mr: 'खरेदी आदेश', mwr: 'खरीद आदेश' },
  addNew:   { en: 'Create Purchase Order', hi: 'नया खरीद आदेश', hinglish: 'Naya Purchase Order', gu: 'નવો ખરીદ ઓર્ડર', mr: 'नवीन खरेदी आदेश', mwr: 'नयो खरीद आदेश' },
  date:     { en: 'Date', hi: 'तारीख', hinglish: 'Date', gu: 'તારીખ', mr: 'तारीख', mwr: 'तारीख' },
  poNo:     { en: 'Purchase Order Number', hi: 'आदेश संख्या', hinglish: 'Purchase Order Number', gu: 'ઓર્ડર નંબર', mr: 'आदेश क्रमांक', mwr: 'आदेश नंबर' },
  party:    { en: 'Party Name', hi: 'पार्टी का नाम', hinglish: 'Party Name', gu: 'પાર્ટીનું નામ', mr: 'पार्टीचे नाव', mwr: 'पार्टी रो नाम' },
  validTill:{ en: 'Valid Till', hi: 'मान्य तक', hinglish: 'Valid Till', gu: 'માન્ય સુધી', mr: 'वैध पर्यंत', mwr: 'मान्य तांई' },
  amount:   { en: 'Amount', hi: 'राशि', hinglish: 'Amount', gu: 'રકમ', mr: 'रक्कम', mwr: 'रकम' },
  status:   { en: 'Status', hi: 'स्थिति', hinglish: 'Status', gu: 'સ્થિતિ', mr: 'स्थिती', mwr: 'स्थिति' },
  receive:  { en: 'Receive', hi: 'प्राप्त करें', hinglish: 'Receive', gu: 'પ્રાપ્ત કરો', mr: 'प्राप्त करा', mwr: 'प्राप्त करो' },
  edit:     { en: 'Edit', hi: 'संपादित करें', hinglish: 'Edit', gu: 'સંપાદિત કરો', mr: 'संपादित करा', mwr: 'सुधारो' },
  print:    { en: 'Print / PDF', hi: 'प्रिंट / PDF', hinglish: 'Print / PDF' },
  cancelPO: { en: 'Cancel order', hi: 'आदेश रद्द करें', hinglish: 'Order cancel karein' },
  reopen:   { en: 'Reopen', hi: 'फिर खोलें', hinglish: 'Reopen' },
  noPOs:    { en: 'No purchase orders.', hi: 'कोई खरीद आदेश नहीं।', hinglish: 'Koi purchase order nahi.', gu: 'કોઈ ખરીદ ઓર્ડર નથી.', mr: 'कोणताही खरेदी आदेश नाही.', mwr: 'कोई खरीद आदेश कोनी.' },
  search:   { en: 'Search orders…', hi: 'आदेश खोजें…', hinglish: 'Order dhundein…' },
  openOrders:{ en: 'Open orders', hinglish: 'Open orders' },
  openValue:{ en: 'Open value', hinglish: 'Open value' },
  received: { en: 'Received', hinglish: 'Received' },
  toGst:    { en: '🧾 To GST Bill', hi: '🧾 GST बिल बनाएँ', hinglish: '🧾 GST Bill banayein', gu: '🧾 GST બિલ બનાવો', mr: '🧾 GST बिल करा', mwr: '🧾 GST बिल बणावो' },
  toNonGst: { en: '💵 To Non-GST Bill', hi: '💵 बिना GST बिल', hinglish: '💵 Non-GST Bill banayein', gu: '💵 GST વિના બિલ', mr: '💵 GST शिवाय बिल', mwr: '💵 बिना GST बिल' },
  confirmReceive: { en: 'Mark this order received? It posts to the ledger and moves stock.', hinglish: 'Received mark karein? Ledger aur stock dono move honge.' },
  confirmCancel:  { en: 'Cancel this order?', hinglish: 'Yeh order cancel karein?' },
};

const STATUS_LABEL = { open: 'Open', received: 'Received', cancelled: 'Cancelled', all: 'All' };
const STATUS_TONE = { open: 'badge-amber', received: 'badge-green', cancelled: 'badge-red' };

export default function PurchaseOrdersPage() {
  const t = useT(S);
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [openValue, setOpenValue] = useState(0);
  const [q, setQ] = useState('');
  // Open is what somebody opening this page is here to act on; the rest is
  // history, one click away.
  const [status, setStatus] = useState('open');
  const [from, setFrom] = useState(monthsAgo(12));
  const [to, setTo] = useState(today());
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [menu, setMenu] = useState(null);
  // An order being turned into a supplier's bill: { to, draft }.
  const [converting, setConverting] = useState(null);

  /*
   * Turn this order into the supplier's bill, with tax or without.
   *
   * The draft is built on the SERVER, not here, so "non-GST" means one
   * thing in one place. The form then opens filled in and is saved like
   * any other bill — nothing is written until the user presses Save, which
   * is what lets them fix the supplier's real bill number and date first.
   */
  const convert = async (p, to) => {
    setMenu(null);
    try {
      const r = await accountingApi.poBillDraft(p.id, to);
      setConverting({ to, draft: r.draft });
    } catch (e) {
      showToast(describeError(e, t('failed')), 'error');
    }
  };
  const navigate = useNavigate();
  const openPrint = (po) => navigate(`/purchase-view?id=${po.id}&kind=order`);

  const load = () => accountingApi.purchaseOrders({ from, to, status })
    .then((r) => {
      setRows(Array.isArray(r) ? r : (r.list || []));
      setCounts((r && r.counts) || {});
      setOpenValue((r && r.openValue) || 0);
    })
    .catch(() => { setRows([]); setCounts({}); setOpenValue(0); });

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [from, to, status]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rows;
    return rows.filter((p) => (p.poNo || '').toLowerCase().includes(s)
      || (p.vendorName || '').toLowerCase().includes(s)
      || (p.supplierRef || '').toLowerCase().includes(s));
  }, [rows, q]);

  const receive = async (po) => {
    if (!window.confirm(t('confirmReceive'))) return;
    try { await accountingApi.receivePO(po.id); showToast(`${po.poNo} received`, 'success'); load(); }
    catch (e) { showToast(describeError(e, 'Could not receive this order'), 'error'); }
  };

  const setStatusOn = async (po, next) => {
    if (next === 'cancelled' && !window.confirm(t('confirmCancel'))) return;
    try { await accountingApi.updatePO(po.id, { status: next }); load(); }
    catch (e) { showToast(describeError(e, 'Could not update this order'), 'error'); }
  };

  return (
    <div onClick={() => setMenu(null)}>
      <div className="flex items-center justify-between" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <h2 className="crm-page-title" style={{ margin: 0 }}>{t('title')}</h2>
        <button className="btn btn-primary" data-testid="po-new" onClick={() => setCreating(true)}>+ {t('addNew')}</button>
      </div>

      <KpiGrid>
        <Kpi label={t('openOrders')} value={String(counts.open || 0)} testId="po-open-count" />
        <Kpi label={t('openValue')} value={inr(openValue)} testId="po-open-value" />
        <Kpi label={t('received')} value={String(counts.received || 0)} testId="po-received-count" />
      </KpiGrid>

      <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: 14 }}>
        <div className="flex items-center" style={{ gap: 8, padding: 12, borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
          <input className="input" style={{ maxWidth: 220 }} data-testid="po-search"
            placeholder={'🔍  ' + t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
          <input className="input" style={{ maxWidth: 150 }} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span style={{ color: 'var(--text3)' }}>→</span>
          <input className="input" style={{ maxWidth: 150 }} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <select className="input" style={{ maxWidth: 180 }} data-testid="po-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {['open', 'received', 'cancelled', 'all'].map((k) => (
              <option key={k} value={k}>{STATUS_LABEL[k]}{counts[k] != null ? ` (${counts[k]})` : ''}</option>
            ))}
          </select>
        </div>

        <div style={{ overflowX: 'auto' }}>
          {!filtered.length ? (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--text3)', fontSize: 13 }}>{t('noPOs')}</div>
          ) : (
            <table className="crm-table" style={{ minWidth: 820 }}>
              <thead><tr>
                <th>{t('date')}</th><th>{t('poNo')}</th><th>{t('party')}</th>
                <th>{t('validTill')}</th>
                <th style={{ textAlign: 'right' }}>{t('amount')}</th>
                <th>{t('status')}</th><th />
              </tr></thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id} data-testid="po-row">
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(p.date)}</td>
                    <td>
                      <button type="button" className="btn-link" data-testid="po-no"
                        style={{ fontWeight: 600, background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--blue, #2563EB)' }}
                        onClick={(e) => { e.stopPropagation(); openPrint(p); }}>{p.poNo || '—'}</button>
                      {/* Their reference, where they gave one. Ours is the one
                          above: a supplier's numbering is not our book. */}
                      {p.supplierRef && (
                        <div style={{ fontSize: 11.5, color: 'var(--text3)' }} data-testid="po-supplier-ref">
                          Supplier ref: {p.supplierRef}
                        </div>
                      )}
                    </td>
                    <td>{p.vendorName || '—'}</td>
                    <td style={{ whiteSpace: 'nowrap', color: p.validTill ? 'var(--text)' : 'var(--text3)' }}>
                      {p.validTill ? fmtDate(p.validTill) : '—'}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>{inr(p.total)}</td>
                    <td><span className={`badge ${STATUS_TONE[p.status] || ''}`}>{STATUS_LABEL[p.status] || p.status}</span></td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {p.status === 'open' && (
                        <>
                          <button className="btn btn-xs btn-ghost" data-testid="po-to-gst-row"
                            title={plainIconLabel(t('toGst'))}
                            style={{ border: '1px solid var(--border)', color: 'var(--green, #16A34A)', fontWeight: 600, marginRight: 4 }}
                            onClick={(e) => { e.stopPropagation(); convert(p, 'gst'); }}><Icon name="ReceiptText" /> GST Bill</button>
                          <button className="btn btn-xs btn-ghost" data-testid="po-to-nongst-row"
                            title={plainIconLabel(t('toNonGst'))}
                            style={{ border: '1px solid var(--border)', fontWeight: 600, marginRight: 4 }}
                            onClick={(e) => { e.stopPropagation(); convert(p, 'nonGst'); }}><Icon name="Banknote" /> Non-GST</button>
                          <button className="btn btn-xs" data-testid="po-receive-row"
                            onClick={(e) => { e.stopPropagation(); receive(p); }}>{t('receive')}</button>
                        </>
                      )}
                      <button className="btn btn-xs btn-ghost" data-testid="po-menu"
                        onClick={(e) => { e.stopPropagation(); setMenu(menu === p.id ? null : p.id); }}>⋮</button>
                      {menu === p.id && (
                        <div className="card" style={{ position: 'absolute', right: 20, zIndex: 20, padding: 4, textAlign: 'left' }}
                          onClick={(e) => e.stopPropagation()}>
                          <button className="btn btn-xs btn-ghost" style={{ display: 'block', width: '100%' }}
                            data-testid="po-print" onClick={() => { openPrint(p); setMenu(null); }}>{t('print')}</button>
                          {p.status !== 'received' && (
                            <button className="btn btn-xs btn-ghost" style={{ display: 'block', width: '100%' }}
                              data-testid="po-edit" onClick={() => { setEditing(p); setMenu(null); }}>{t('edit')}</button>
                          )}
                          {/*
                            * Billing an order is an alternative to receiving
                            * it, never a step after it: receiving posts the
                            * ledger and moves stock, and the bill does both
                            * again. So these show only while the order is
                            * still open, and the server refuses the rest.
                            */}
                          {p.status === 'open' && (
                            <>
                              <button className="btn btn-xs btn-ghost" style={{ display: 'block', width: '100%' }}
                                data-testid="po-to-gst" onClick={() => convert(p, 'gst')}><IconLabel label={t('toGst')} /></button>
                              <button className="btn btn-xs btn-ghost" style={{ display: 'block', width: '100%' }}
                                data-testid="po-to-nongst" onClick={() => convert(p, 'nonGst')}><IconLabel label={t('toNonGst')} /></button>
                            </>
                          )}
                          {p.status === 'open' && (
                            <button className="btn btn-xs btn-ghost" style={{ display: 'block', width: '100%' }}
                              data-testid="po-cancel" onClick={() => { setStatusOn(p, 'cancelled'); setMenu(null); }}>{t('cancelPO')}</button>
                          )}
                          {p.status === 'cancelled' && (
                            <button className="btn btn-xs btn-ghost" style={{ display: 'block', width: '100%' }}
                              data-testid="po-reopen" onClick={() => { setStatusOn(p, 'open'); setMenu(null); }}>{t('reopen')}</button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {creating && (
        <CreatePurchaseFlow asOrder onClose={() => setCreating(false)} onCreated={() => { setCreating(false); load(); }} />
      )}
      {editing && (
        <CreatePurchaseFlow asOrder purchase={editing}
          onClose={() => setEditing(null)} onCreated={() => { setEditing(null); load(); }} />
      )}
      {/*
        * No `asOrder`: this writes a BILL. The draft carries no id, so the
        * form creates instead of writing back over the order.
        */}
      {converting && (
        <CreatePurchaseFlow purchase={converting.draft}
          onClose={() => setConverting(null)}
          onCreated={() => { setConverting(null); load(); }} />
      )}
    </div>
  );
}

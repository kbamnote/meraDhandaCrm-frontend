import Icon from '../../components/common/Icon';
/**
 * Delivery Challan — the list.
 *
 * A challan is goods gone out, priced the way they will be billed, with
 * nothing owed yet. So this opens on the OPEN ones of the last year: those
 * are the deliveries still waiting for a bill, and they are the only kind
 * that still needs doing.
 *
 * Everything money-shaped comes from the invoice machinery (same items, HSN,
 * tax, charges and rounding a bill uses), so a challan can never add up
 * differently from the invoice it becomes. What this page owns is the
 * acknowledgement — delivered — and turning a delivery into a real bill.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { accountingApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from '../../components/common/toast';
import CreateInvoiceFlow from '../../components/common/CreateInvoiceFlow';

const S = {
  title:     { en: 'Delivery Challan', hi: 'डिलीवरी चालान', hinglish: 'Delivery Challan', gu: 'ડિલિવરી ચલન', mr: 'डिलिव्हरी चलन', mwr: 'डिलीवरी चालान' },
  create:    { en: 'Create Delivery Challan', hi: 'डिलीवरी चालान बनाएं', hinglish: 'Delivery Challan banayein', gu: 'ડિલિવરી ચલન બનાવો', mr: 'डिलिव्हरी चलन तयार करा', mwr: 'डिलीवरी चालान बणाओ' },
  search:    { en: 'Search party or number', hi: 'पार्टी या नंबर खोजें', hinglish: 'Party ya number dhundein', gu: 'પાર્ટી કે નંબર શોધો', mr: 'पार्टी किंवा नंबर शोधा', mwr: 'पार्टी या नंबर ढूंढो' },
  date:      { en: 'Date', hi: 'तारीख', hinglish: 'Date', gu: 'તારીખ', mr: 'तारीख', mwr: 'तारीख' },
  number:    { en: 'Delivery Challan Number', hi: 'चालान नंबर', hinglish: 'Delivery Challan Number', gu: 'ચલન નંબર', mr: 'चलन नंबर', mwr: 'चालान नंबर' },
  party:     { en: 'Party Name', hi: 'पार्टी का नाम', hinglish: 'Party Name', gu: 'પાર્ટીનું નામ', mr: 'पार्टीचे नाव', mwr: 'पार्टी रो नाम' },
  amount:    { en: 'Amount', hi: 'राशि', hinglish: 'Amount', gu: 'રકમ', mr: 'रक्कम', mwr: 'रकम' },
  status:    { en: 'Status', hi: 'स्थिति', hinglish: 'Status', gu: 'સ્થિતિ', mr: 'स्थिती', mwr: 'स्थिति' },
  vehicle:   { en: 'Vehicle', hi: 'गाड़ी', hinglish: 'Vehicle', gu: 'વાહન', mr: 'वाहन', mwr: 'गाडी' },
  none:      { en: 'No delivery challans here yet.', hi: 'अभी कोई चालान नहीं।', hinglish: 'Abhi koi challan nahi.', gu: 'હજી કોઈ ચલન નથી.', mr: 'अजून चलन नाही.', mwr: 'अबै कोई चालान कोनी।' },
  view:      { en: 'View / Print', hi: 'देखें / प्रिंट', hinglish: 'Dekhein / Print', gu: 'જુઓ / પ્રિન્ટ', mr: 'पहा / प्रिंट', mwr: 'देखो / प्रिंट' },
  markDelivered: { en: 'Mark delivered', hi: 'डिलीवर हुआ', hinglish: 'Delivered mark karein', gu: 'ડિલિવર થયું', mr: 'डिलिव्हर झाले', mwr: 'डिलीवर हुयो' },
  reopen:    { en: 'Mark not delivered', hi: 'वापस खोलें', hinglish: 'Wapas kholein', gu: 'ફરી ખોલો', mr: 'पुन्हा उघडा', mwr: 'फेरूं खोलो' },
  gstShort:  { en: 'GST Bill', hi: 'जीएसटी बिल', hinglish: 'GST Bill', gu: 'જીએસટી બિલ', mr: 'जीएसटी बिल', mwr: 'जीएसटी बिल' },
  nonGstShort: { en: 'Non-GST', hi: 'नॉन-जीएसटी', hinglish: 'Non-GST', gu: 'નોન-જીએસટી', mr: 'नॉन-जीएसटी', mwr: 'नॉन-जीएसटी' },
  toInvoice: { en: 'Convert to GST Bill', hi: 'जीएसटी बिल बनाएं', hinglish: 'GST bill banayein', gu: 'જીએસટી બિલ બનાવો', mr: 'जीएसटी बिल करा', mwr: 'जीएसटी बिल बणाओ' },
  toCash:    { en: 'Convert to Non-GST Bill', hi: 'नॉन-जीएसटी बिल बनाएं', hinglish: 'Non-GST bill banayein', gu: 'નોન-જીએસટી બિલ બનાવો', mr: 'नॉन-जीएसटी बिल करा', mwr: 'नॉन-जीएसटी बिल बणाओ' },
  billedAs:  { en: 'Billed as', hi: 'बिल बना', hinglish: 'Billed as', gu: 'બિલ થયું', mr: 'बिल झाले', mwr: 'बिल बण्यो' },
  failed:    { en: 'Something went wrong', hi: 'कुछ गलत हो गया', hinglish: 'Kuch galat ho gaya', gu: 'કંઈક ખોટું થયું', mr: 'काहीतरी चुकले', mwr: 'कीं गलत हो ग्यो' },
  done:      { en: 'Updated', hi: 'अपडेट हुआ', hinglish: 'Update ho gaya', gu: 'અપડેટ થયું', mr: 'अपडेट झाले', mwr: 'अपडेट हुयो' },
  last365:   { en: 'Last 365 Days', hi: 'पिछले 365 दिन', hinglish: 'Last 365 Days', gu: 'છેલ્લા 365 દિવસ', mr: 'मागील 365 दिवस', mwr: 'पाछला 365 दिन' },
  unbilled:  { en: 'Sent, not yet billed', hi: 'भेजा, बिल बाकी', hinglish: 'Bheja, bill baaki', gu: 'મોકલ્યું, બિલ બાકી', mr: 'पाठवले, बिल बाकी', mwr: 'भेज्यो, बिल बाकी' },
};

/** 'converted' is shown as Billed — that is the word the shop floor uses. */
const STATUS_LABEL = {
  open: 'Open', delivered: 'Delivered', converted: 'Billed', all: 'All',
};
const STATUS_TONE = {
  open: 'badge-amber', delivered: 'badge-green', converted: 'badge-blue',
};

const inr = (n) => '₹' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN');
const pretty = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${MON[Number(m) - 1] || ''} ${y}`;
};

export default function DeliveryChallansPage() {
  const t = useT(S);
  const navigate = useNavigate();
  const [status, setStatus] = useState('open');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  // The challan being billed: its priced body, handed to the ordinary invoice
  // form so nothing about the money is recomputed differently here.
  const [converting, setConverting] = useState(null);
  const [menu, setMenu] = useState(null);

  const load = useCallback(async () => {
    setBusy(true);
    try { setData(await accountingApi.deliveryChallans({ status })); }
    catch (e) { showToast(e.response?.data?.error || t('failed'), 'error'); }
    finally { setBusy(false); }
  }, [status, t]);

  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (data && data.rows) || [];
    if (!needle) return list;
    return list.filter((r) => `${r.clientName || ''} ${r.invoiceNo || ''}`.toLowerCase().includes(needle));
  }, [data, q]);

  // A challan is stored in `invoices`, so the invoice viewer already renders
  // and prints it — it reads the collection by id and does not care which
  // kind of document it is.
  const open = (row) => navigate(`/invoice-view?id=${encodeURIComponent(row.id)}`);

  const setStatusOf = async (row, next) => {
    try {
      await accountingApi.setChallanStatus(row.id, { status: next });
      showToast(t('done'), 'success');
      setMenu(null);
      await load();
    } catch (e) { showToast(e.response?.data?.error || t('failed'), 'error'); }
  };

  /**
   * Open the ordinary invoice form with the challan's priced body in it. The
   * form POSTs to the usual create route, which is what links the two and
   * closes the challan — so there is no second copy of invoice creation here.
   */
  const convert = async (row, to = 'invoice') => {
    setMenu(null);
    try {
      setConverting({ to, draft: await accountingApi.offerDraft(row.id, to) });
    } catch (e) {
      showToast(e.response?.data?.error || t('failed'), 'error');
    }
  };

  return (
    <div data-legacy-id="page-accounting-challans">
      <div className="flex items-center justify-between mb-4" style={{ gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>{t('title')}</h2>
        <button className="btn btn-primary btn-sm" data-testid="dc-create"
          onClick={() => setCreating(true)}>{t('create')}</button>
      </div>

      <div className="flex items-center mb-4" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input className="input" style={{ maxWidth: 240 }} placeholder={`🔍 ${t('search')}`}
          value={q} onChange={(e) => setQ(e.target.value)} />
        <span style={{ fontSize: 12.5, color: 'var(--text2)' }}>📅 {t('last365')}</span>
        <select className="input" style={{ maxWidth: 220 }} value={status} data-testid="dc-status-filter"
          onChange={(e) => setStatus(e.target.value)}>
          {['open', 'delivered', 'converted', 'all'].map((k) => (
            <option key={k} value={k}>
              {STATUS_LABEL[k]}{data && data.counts && data.counts[k] !== undefined ? ` (${data.counts[k]})` : ''}
            </option>
          ))}
        </select>
        {/* The figure that matters here: goods out of the door with no bill
            against them yet. */}
        {data && data.openValue > 0 && (
          <span data-testid="dc-open-value" style={{ fontSize: 12.5, color: 'var(--text2)' }}>
            {t('unbilled')}: <b style={{ color: 'var(--amber)' }}>{inr(data.openValue)}</b>
          </span>
        )}
        {busy ? <span style={{ fontSize: 12, color: 'var(--text3)' }}>…</span> : null}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {!rows.length ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>{t('none')}</div>
        ) : (
          <table className="crm-table">
            <thead><tr>
              <th>{t('date')}</th><th>{t('number')}</th><th>{t('party')}</th>
              <th>{t('vehicle')}</th><th>{t('amount')}</th><th>{t('status')}</th><th />
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-testid="dc-row">
                  <td style={{ whiteSpace: 'nowrap' }}>{pretty(r.date)}</td>
                  {/* The number is the thing people reach for, so it is what
                      opens the document. */}
                  <td>
                    <button type="button" className="btn btn-ghost btn-xs" data-testid="dc-open"
                      style={{ fontFamily: 'monospace', padding: 0, color: 'var(--blue)' }}
                      onClick={() => open(r)}>
                      {r.invoiceNo}
                    </button>
                  </td>
                  <td>{r.clientName || '—'}</td>
                  <td style={{ fontSize: 12.5, color: 'var(--text2)' }}>{r.vehicleNo || '—'}</td>
                  <td style={{ fontWeight: 600 }}>{inr(r.total)}</td>
                  <td>
                    {r.status === 'converted' ? (
                      <span className="badge badge-blue" title={`${t('billedAs')} ${r.convertedToInvoiceNo || ''}`}>
                        {STATUS_LABEL.converted}
                      </span>
                    ) : (
                      <span className={`badge ${STATUS_TONE[r.status] || 'badge-amber'}`}>
                        {STATUS_LABEL[r.status]}
                      </span>
                    )}
                  </td>
                  <td style={{ position: 'relative', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button className="btn btn-xs" data-testid="dc-view-row"
                      title="Open this delivery challan"
                      style={{ marginRight: 4, background: 'var(--surface2)', border: 'none', borderRadius: 12 }}
                      onClick={() => open(r)}><Icon name="Eye" /> {t('view')}</button>
                    {r.status === 'converted' ? (
                      <span style={{ fontSize: 12, color: 'var(--text3)', marginRight: 4 }}>
                        {t('billedAs')} <b>{r.convertedToInvoiceNo}</b>
                      </span>
                    ) : (
                      <>
                        {/* Goods are out; billing them is the next thing that
                            happens, so it sits on the row rather than in a menu. */}
                        <button className="btn btn-xs" data-testid="dc-to-invoice-row"
                          title="Raise the GST tax invoice for these goods"
                          style={{ marginRight: 4, background: 'var(--green, #16A34A)', color: '#fff', border: 'none', borderRadius: 12 }}
                          onClick={() => convert(r, 'invoice')}><Icon name="ReceiptText" /> {t('gstShort')}</button>
                        <button className="btn btn-xs" data-testid="dc-to-cash-row"
                          title="Raise a non-GST bill for these goods"
                          style={{ marginRight: 4, background: 'var(--surface2)', border: 'none', borderRadius: 12 }}
                          onClick={() => convert(r, 'cash')}><Icon name="Banknote" /> {t('nonGstShort')}</button>
                      </>
                    )}
                    <button className="btn btn-ghost btn-xs" data-testid="dc-menu"
                      onClick={() => setMenu(menu === r.id ? null : r.id)}>⋮</button>
                    {menu === r.id && (
                      <>
                        <div onClick={() => setMenu(null)} style={{ position: 'fixed', inset: 0, zIndex: 5 }} />
                        <div className="card" style={{
                          position: 'absolute', right: 8, top: '100%', zIndex: 6,
                          padding: 4, minWidth: 200, textAlign: 'left',
                        }}>
                          <button className="btn btn-ghost btn-xs" style={{ width: '100%', textAlign: 'left' }}
                            onClick={() => open(r)}><Icon name="Eye" /> {t('view')}</button>
                          {r.status === 'converted' ? (
                            <div style={{ padding: 8, fontSize: 12.5, color: 'var(--text3)' }}>
                              {t('billedAs')} <b>{r.convertedToInvoiceNo}</b>
                            </div>
                          ) : (
                            <>
                              {r.status !== 'delivered' && (
                                <button className="btn btn-ghost btn-xs" data-testid="dc-mark-delivered"
                                  style={{ width: '100%', textAlign: 'left' }}
                                  onClick={() => setStatusOf(r, 'delivered')}><Icon name="CircleCheck" /> {t('markDelivered')}</button>
                              )}
                              {r.status === 'delivered' && (
                                <button className="btn btn-ghost btn-xs" style={{ width: '100%', textAlign: 'left' }}
                                  onClick={() => setStatusOf(r, 'open')}><Icon name="CornerUpLeft" /> {t('reopen')}</button>
                              )}
                              <button className="btn btn-ghost btn-xs" data-testid="dc-convert"
                                style={{ width: '100%', textAlign: 'left', color: 'var(--green)' }}
                                onClick={() => convert(r, 'invoice')}><Icon name="ReceiptText" /> {t('toInvoice')}</button>
                              <button className="btn btn-ghost btn-xs" data-testid="dc-to-cash"
                                style={{ width: '100%', textAlign: 'left' }}
                                onClick={() => convert(r, 'cash')}><Icon name="Banknote" /> {t('toCash')}</button>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {creating && (
        <CreateInvoiceFlow
          forceType="challan"
          onClose={() => setCreating(false)}
          onCreated={(dc) => {
            setCreating(false);
            load();
            if (dc && dc.id) navigate('/invoice-view?id=' + encodeURIComponent(dc.id));
          }}
        />
      )}

      {converting && (
        <CreateInvoiceFlow
          forceType={converting.to}
          prefill={converting.draft}
          onClose={() => setConverting(null)}
          onCreated={(inv) => {
            setConverting(null);
            load();
            if (inv && inv.id) navigate(`/invoice-view?id=${encodeURIComponent(inv.id)}`);
          }}
        />
      )}
    </div>
  );
}

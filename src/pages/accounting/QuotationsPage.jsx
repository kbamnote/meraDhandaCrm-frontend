import Icon from '../../components/common/Icon';
/**
 * Quotation / Estimate — the list.
 *
 * Opens on the OPEN quotes of the last year, because a quote nobody has
 * answered is the only kind that still needs doing. "Due In" is the honest
 * column: a quote that has run past its validity says how far past, in red,
 * rather than sitting there looking live.
 *
 * Everything money-shaped comes from the invoice machinery (same items, tax,
 * charges and rounding a bill uses), so a quote can never add up differently
 * from the invoice it becomes. What this page owns is the answer — accepted,
 * rejected — and turning a yes into a real bill.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { accountingApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from '../../components/common/toast';
import CreateInvoiceFlow from '../../components/common/CreateInvoiceFlow';

const S = {
  title:     { en: 'Quotation / Estimate', hi: 'कोटेशन / अनुमान', hinglish: 'Quotation / Estimate', gu: 'ક્વોટેશન / અંદાજ', mr: 'कोटेशन / अंदाज', mwr: 'कोटेशन / अंदाज' },
  create:    { en: 'Create Quotation', hi: 'कोटेशन बनाएं', hinglish: 'Quotation banayein', gu: 'ક્વોટેશન બનાવો', mr: 'कोटेशन तयार करा', mwr: 'कोटेशन बणाओ' },
  search:    { en: 'Search party or number', hi: 'पार्टी या नंबर खोजें', hinglish: 'Party ya number dhundein', gu: 'પાર્ટી કે નંબર શોધો', mr: 'पार्टी किंवा नंबर शोधा', mwr: 'पार्टी या नंबर ढूंढो' },
  date:      { en: 'Date', hi: 'तारीख', hinglish: 'Date', gu: 'તારીખ', mr: 'तारीख', mwr: 'तारीख' },
  number:    { en: 'Quotation Number', hi: 'कोटेशन नंबर', hinglish: 'Quotation Number', gu: 'ક્વોટેશન નંબર', mr: 'कोटेशन नंबर', mwr: 'कोटेशन नंबर' },
  party:     { en: 'Party Name', hi: 'पार्टी का नाम', hinglish: 'Party Name', gu: 'પાર્ટીનું નામ', mr: 'पार्टीचे नाव', mwr: 'पार्टी रो नाम' },
  dueIn:     { en: 'Due In', hi: 'कब तक', hinglish: 'Due In', gu: 'ક્યાં સુધી', mr: 'कधीपर्यंत', mwr: 'कद ताईं' },
  amount:    { en: 'Amount', hi: 'राशि', hinglish: 'Amount', gu: 'રકમ', mr: 'रक्कम', mwr: 'रकम' },
  status:    { en: 'Status', hi: 'स्थिति', hinglish: 'Status', gu: 'સ્થિતિ', mr: 'स्थिती', mwr: 'स्थिति' },
  none:      { en: 'No quotations here yet.', hi: 'अभी कोई कोटेशन नहीं।', hinglish: 'Abhi koi quotation nahi.', gu: 'હજી કોઈ ક્વોટેશન નથી.', mr: 'अजून कोटेशन नाही.', mwr: 'अबै कोई कोटेशन कोनी।' },
  noMatch:   { en: 'No quotation matches this search.', hi: 'इस खोज से कोई कोटेशन नहीं मिला।', hinglish: 'Is search se koi quotation nahi mila.', gu: 'આ શોધમાં કોઈ ક્વોટેશન મળ્યું નથી.', mr: 'या शोधात कोटेशन सापडले नाही.', mwr: 'इण खोज में कोई कोटेशन कोनी मिल्यो।' },
  overdueBy: { en: 'Overdue by', hi: 'देर', hinglish: 'Overdue by', gu: 'મોડું', mr: 'उशीर', mwr: 'देर' },
  days:      { en: 'days', hi: 'दिन', hinglish: 'days', gu: 'દિવસ', mr: 'दिवस', mwr: 'दिन' },
  today:     { en: 'Expires today', hi: 'आज खत्म', hinglish: 'Aaj khatam', gu: 'આજે પૂરું', mr: 'आज संपेल', mwr: 'आज खतम' },
  inDays:    { en: 'in', hi: 'में', hinglish: 'in', gu: 'માં', mr: 'मध्ये', mwr: 'में' },
  view:      { en: 'View / Print', hi: 'देखें / प्रिंट', hinglish: 'Dekhein / Print', gu: 'જુઓ / પ્રિન્ટ', mr: 'पहा / प्रिंट', mwr: 'देखो / प्रिंट' },
  accept:    { en: 'Mark accepted', hi: 'स्वीकृत करें', hinglish: 'Accepted karein', gu: 'સ્વીકાર્યું', mr: 'स्वीकारले', mwr: 'मंजूर करो' },
  reject:    { en: 'Mark rejected', hi: 'अस्वीकृत करें', hinglish: 'Rejected karein', gu: 'નકાર્યું', mr: 'नाकारले', mwr: 'नामंजूर करो' },
  convert:   { en: 'Convert to Invoice', hi: 'इनवॉइस बनाएं', hinglish: 'Invoice banayein', gu: 'ઇન્વોઇસ બનાવો', mr: 'इनव्हॉइस करा', mwr: 'इनवॉइस बणाओ' },
  proformaShort: { en: 'Proforma', hi: 'प्रोफॉर्मा', hinglish: 'Proforma' },
  nonGstShort: { en: 'Non-GST', hi: 'नॉन-जीएसटी', hinglish: 'Non-GST' },
  gstShort:   { en: 'GST Bill', hi: 'जीएसटी बिल', hinglish: 'GST Bill' },
  toCash: { en: 'Convert to Non-GST Bill', hi: 'नॉन-जीएसटी बिल बनाएं', hinglish: 'Non-GST bill banayein', gu: 'નોન-જીએસટી બિલ બનાવો', mr: 'नॉन-जीएसटी बिल करा', mwr: 'नॉन-जीएसटी बिल बणाओ' },
  toProforma: { en: 'Convert to Proforma', hi: 'प्रोफॉर्मा बनाएं', hinglish: 'Proforma banayein', gu: 'પ્રોફોર્મા બનાવો', mr: 'प्रोफॉर्मा करा', mwr: 'प्रोफॉर्मा बणाओ' },
  reopen:    { en: 'Reopen', hi: 'फिर खोलें', hinglish: 'Reopen', gu: 'ફરી ખોલો', mr: 'पुन्हा उघडा', mwr: 'फेरूं खोलो' },
  becameInv: { en: 'Invoiced as', hi: 'इनवॉइस', hinglish: 'Invoiced as', gu: 'ઇન્વોઇસ', mr: 'इनव्हॉइस', mwr: 'इनवॉइस' },
  failed:    { en: 'Something went wrong', hi: 'कुछ गलत हो गया', hinglish: 'Kuch galat ho gaya', gu: 'કંઈક ખોટું થયું', mr: 'काहीतरी चुकले', mwr: 'कीं गलत हो ग्यो' },
  done:      { en: 'Updated', hi: 'अपडेट हुआ', hinglish: 'Update ho gaya', gu: 'અપડેટ થયું', mr: 'अपडेट झाले', mwr: 'अपडेट हुयो' },
  last365:   { en: 'Last 365 Days', hi: 'पिछले 365 दिन', hinglish: 'Last 365 Days', gu: 'છેલ્લા 365 દિવસ', mr: 'मागील 365 दिवस', mwr: 'पाछला 365 दिन' },
};

const STATUS_LABEL = {
  open: 'Open', accepted: 'Accepted', rejected: 'Rejected',
  expired: 'Expired', converted: 'Invoiced', all: 'All',
};
const STATUS_TONE = {
  open: 'badge-amber', accepted: 'badge-green', rejected: 'badge-red',
  expired: 'badge-red', converted: 'badge-blue',
};

const inr = (n) => '₹' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN');
const pretty = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d} ${MON[Number(m) - 1] || ''} ${y}`;
};

// Dots, dashes and gaps are typed differently from how a name was saved, so
// "a.d" finds "A.D. Prints", "A D Prints" and "AD Prints" alike.
const plainWords = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
export function matchesSearch(row, typed) {
  const raw = String(typed || '').trim().toLowerCase();
  const needle = plainWords(raw);
  if (!needle) return !raw;
  const text = `${row.clientName || ''} ${row.invoiceNo || ''}`;
  if (text.toLowerCase().includes(raw)) return true;
  const plain = plainWords(text);
  if (` ${plain}`.includes(` ${needle}`)) return true;
  const joined = needle.replace(/ /g, '');
  const words = plain.split(' ');
  return words.some((_, i) => words.slice(i).join('').startsWith(joined));
}

export default function QuotationsPage() {
  const t = useT(S);
  const navigate = useNavigate();
  const [status, setStatus] = useState('open');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  // The quote being turned into a bill: its priced body, handed to the normal
  // invoice form so nothing about the money is recomputed differently here.
  const [converting, setConverting] = useState(null);
  const [menu, setMenu] = useState(null);

  const asked = useRef(0);
  const load = useCallback(async () => {
    const turn = ++asked.current;
    setBusy(true);
    try {
      const got = await accountingApi.quotations({ status });
      // A slower answer for the filter just left must not replace this one.
      if (turn === asked.current) setData(got);
    } catch (e) { if (turn === asked.current) showToast(e.response?.data?.error || t('failed'), 'error'); }
    finally { if (turn === asked.current) setBusy(false); }
  }, [status, t]);

  // A search looks through every quotation, not only the open ones: most have
  // passed their validity by the time someone looks for them. The filter shows
  // "All" meanwhile, can still be narrowed, and goes back when the box is cleared.
  const before = useRef('open');
  const search = (value) => {
    const had = q.trim();
    const has = value.trim();
    if (!had && has) { before.current = status; setStatus('all'); }
    if (had && !has) setStatus(before.current);
    setQ(value);
  };

  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const list = (data && data.rows) || [];
    return q.trim() ? list.filter((r) => matchesSearch(r, q)) : list;
  }, [data, q]);

  // A quotation is stored in `invoices`, so the invoice viewer already
  // renders and prints it — it reads the collection by id and does not care
  // which kind of document it is.
  const open = (row) => navigate(`/invoice-view?id=${encodeURIComponent(row.id)}`);

  const setStatusOf = async (row, next) => {
    try {
      await accountingApi.setQuotationStatus(row.id, { status: next });
      showToast(t('done'), 'success');
      setMenu(null);
      await load();
    } catch (e) { showToast(e.response?.data?.error || t('failed'), 'error'); }
  };

  /**
   * Fetch the quote's priced body and open the ordinary invoice form with it.
   * The form POSTs to the usual create route, which is what links the two and
   * closes the quote — so there is no second copy of invoice creation here.
   */
  /**
   * Open the ordinary form with the quote's priced body in it, as the
   * document the customer is ready for.
   *
   * A proforma first is the normal order of things here: the customer has
   * said yes to the price but the work is not delivered, so they get
   * something to pay against and the tax invoice follows at delivery. The
   * quote stays OPEN in that case — it has not been billed — and closes
   * only when a real invoice is raised from it.
   */
  const convert = async (row, to = 'invoice') => {
    setMenu(null);
    try {
      setConverting({ to, draft: await accountingApi.offerDraft(row.id, to) });
    } catch (e) {
      showToast(e.response?.data?.error || t('failed'), 'error');
    }
  };

  // "Overdue by 161 days" / "in 5 days" / "Expires today".
  const dueIn = (r) => {
    if (r.daysLeft === null || r.daysLeft === undefined) return <span style={{ color: 'var(--text3)' }}>—</span>;
    if (r.daysLeft < 0) {
      return <span style={{ color: 'var(--red)' }}>{t('overdueBy')} {Math.abs(r.daysLeft)} {t('days')}</span>;
    }
    if (r.daysLeft === 0) return <span style={{ color: 'var(--amber)' }}>{t('today')}</span>;
    return <span style={{ color: 'var(--text2)' }}>{t('inDays')} {r.daysLeft} {t('days')}</span>;
  };

  return (
    <div data-legacy-id="page-quotations">
      <div className="flex items-center justify-between mb-4" style={{ gap: 10, flexWrap: 'wrap' }}>
        <h2 className="crm-page-title">{t('title')}</h2>
        <button className="btn btn-primary btn-sm" data-testid="quote-create"
          onClick={() => setCreating(true)}>{t('create')}</button>
      </div>

      <div className="flex items-center mb-4" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input className="input" style={{ maxWidth: 240 }} placeholder={`🔍 ${t('search')}`}
          value={q} data-testid="quote-search" onChange={(e) => search(e.target.value)} />
        <span style={{ fontSize: 12.5, color: 'var(--text2)' }}>📅 {t('last365')}</span>
        <select className="input" style={{ maxWidth: 220 }} value={status} data-testid="quote-status-filter"
          onChange={(e) => setStatus(e.target.value)}>
          {['open', 'accepted', 'rejected', 'expired', 'converted', 'all'].map((k) => (
            <option key={k} value={k}>
              {STATUS_LABEL[k]}{data && data.counts && data.counts[k] !== undefined ? ` (${data.counts[k]})` : ''}
            </option>
          ))}
        </select>
        {busy ? <span style={{ fontSize: 12, color: 'var(--text3)' }}>…</span> : null}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {!rows.length ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>{busy ? '…' : t(q.trim() ? 'noMatch' : 'none')}</div>
        ) : (
          <table className="crm-table">
            <thead><tr>
              <th>{t('date')}</th><th>{t('number')}</th><th>{t('party')}</th>
              <th>{t('dueIn')}</th><th>{t('amount')}</th><th>{t('status')}</th><th />
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-testid="quote-row">
                  <td style={{ whiteSpace: 'nowrap' }}>{pretty(r.date)}</td>
                  {/* The number is the thing people reach for, so it is
                      what opens the document. */}
                  <td>
                    <button type="button" className="btn btn-ghost btn-xs" data-testid="quote-open"
                      style={{ fontFamily: 'monospace', padding: 0, color: 'var(--blue)' }}
                      onClick={() => open(r)}>
                      {r.invoiceNo}
                    </button>
                  </td>
                  <td>{r.clientName || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {/* Once invoiced, how long it was valid for stops mattering. */}
                    {r.status === 'converted'
                      ? <span style={{ color: 'var(--text3)' }}>{t('becameInv')} {r.convertedToInvoiceNo}</span>
                      : dueIn(r)}
                  </td>
                  <td style={{ fontWeight: 600 }}>{inr(r.total)}</td>
                  <td><span className={`badge ${STATUS_TONE[r.status] || 'badge-blue'}`}>{STATUS_LABEL[r.status]}</span></td>
                  <td style={{ position: 'relative', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {/* Reading the quotation you are about to send is the
                        commonest thing anyone does here, and it was inside
                        the ⋮ menu — reported as "there is no option to view
                        quotation". */}
                    <button className="btn btn-xs" data-testid="quote-view-row"
                      title="Open this quotation"
                      style={{ marginRight: 4, background: 'var(--surface2)', border: 'none', borderRadius: 12 }}
                      onClick={() => open(r)}><Icon name="Eye" /> {t('view')}</button>
                    {r.status === 'converted' ? null : (
                      <>
                        {/* A customer who has said yes to the price usually
                            wants something to pay against before the work
                            ships; the tax invoice follows at delivery. */}
                        <button className="btn btn-xs" data-testid="quote-to-proforma-row"
                          title="Raise a proforma from this quotation"
                          style={{ marginRight: 4, background: 'var(--surface2)', border: 'none', borderRadius: 12 }}
                          onClick={() => convert(r, 'proforma')}><Icon name="FileText" /> {t('proformaShort')}</button>
                        <button className="btn btn-xs" data-testid="quote-to-invoice-row"
                          title="Raise the GST tax invoice from this quotation"
                          style={{ marginRight: 4, background: 'var(--green, #16A34A)', color: '#fff', border: 'none', borderRadius: 12 }}
                          onClick={() => convert(r, 'invoice')}><Icon name="ReceiptText" /> {t('gstShort')}</button>
                        {/* Not every customer is registered. Same bill, no
                            GST on it, and it stays out of the returns. */}
                        <button className="btn btn-xs" data-testid="quote-to-cash-row"
                          title="Raise a non-GST bill from this quotation"
                          style={{ marginRight: 4, background: 'var(--surface2)', border: 'none', borderRadius: 12 }}
                          onClick={() => convert(r, 'cash')}><Icon name="Banknote" /> {t('nonGstShort')}</button>
                      </>
                    )}
                    <button className="btn btn-ghost btn-xs" data-testid="quote-menu"
                      onClick={() => setMenu(menu === r.id ? null : r.id)}>⋮</button>
                    {menu === r.id && (
                      <>
                        <div onClick={() => setMenu(null)} style={{ position: 'fixed', inset: 0, zIndex: 5 }} />
                        <div className="card" style={{
                          position: 'absolute', right: 8, top: '100%', zIndex: 6,
                          padding: 4, minWidth: 190, textAlign: 'left',
                        }}>
                          <button className="btn btn-ghost btn-xs" style={{ width: '100%', textAlign: 'left' }}
                            onClick={() => open(r)}><Icon name="Eye" /> {t('view')}</button>
                          {r.status === 'converted' ? (
                            <div style={{ padding: 8, fontSize: 12.5, color: 'var(--text3)' }}>
                              {t('becameInv')} <b>{r.convertedToInvoiceNo}</b>
                            </div>
                          ) : (
                            <>
                              {/* An expired quote can still be accepted — the
                                  customer saying yes late is a yes. */}
                              {r.status !== 'accepted' && (
                                <button className="btn btn-ghost btn-xs" style={{ width: '100%', textAlign: 'left' }}
                                  onClick={() => setStatusOf(r, 'accepted')}><Icon name="CircleCheck" /> {t('accept')}</button>
                              )}
                              {r.status !== 'rejected' && (
                                <button className="btn btn-ghost btn-xs" style={{ width: '100%', textAlign: 'left' }}
                                  onClick={() => setStatusOf(r, 'rejected')}><Icon name="X" /> {t('reject')}</button>
                              )}
                              {['accepted', 'rejected'].includes(r.status) && (
                                <button className="btn btn-ghost btn-xs" style={{ width: '100%', textAlign: 'left' }}
                                  onClick={() => setStatusOf(r, 'open')}><Icon name="CornerUpLeft" /> {t('reopen')}</button>
                              )}
                              <button className="btn btn-ghost btn-xs" data-testid="quote-to-proforma"
                                style={{ width: '100%', textAlign: 'left', color: 'var(--blue, #C05621)' }}
                                onClick={() => convert(r, 'proforma')}><Icon name="FileText" /> {t('toProforma')}</button>
                              <button className="btn btn-ghost btn-xs" data-testid="quote-convert"
                                style={{ width: '100%', textAlign: 'left', color: 'var(--green)' }}
                                onClick={() => convert(r, 'invoice')}><Icon name="ReceiptText" /> {t('convert')}</button>
                              {/* Stays in the menu rather than on the row:
                                  most quotes here are quoted WITH GST, so
                                  this is the exception, not the default. */}
                              <button className="btn btn-ghost btn-xs" data-testid="quote-to-cash"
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
          forceType="quotation"
          onClose={() => setCreating(false)}
          onCreated={(q) => {
            setCreating(false);
            load();
            if (q && q.id) navigate('/invoice-view?id=' + encodeURIComponent(q.id));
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

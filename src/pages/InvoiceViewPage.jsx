/**
 * Invoice View — master/detail single-record page (read-only).
 * Left: a selectable list of invoices. Right: a detail card for the
 * selected invoice plus a Print button (window.print()).
 *
 * Same realtime pattern as TasksPage: onValue(ref(db, 'mpw/invoices')).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ref, onValue, db } from '../services/realtime';
import { useT } from '../i18n/LanguageContext';
import InvoiceDocument, { defaultCopyCount, MAX_COPIES } from '../components/common/InvoiceDocument';
import PayLinkModal from '../components/common/PayLinkModal';

const S = {
  invoiceView: { en: 'Invoice View', hi: 'इनवॉइस व्यू', hinglish: 'Invoice View', gu: 'ઇન્વોઇસ વ્યૂ', mr: 'इनव्हॉइस व्ह्यू', mwr: 'इनवॉइस व्यू' },
  invoice: { en: 'invoice', hi: 'इनवॉइस', hinglish: 'invoice', gu: 'ઇન્વોઇસ', mr: 'इनव्हॉइस', mwr: 'इनवॉइस' },
  invoices: { en: 'invoices', hi: 'इनवॉइस', hinglish: 'invoices', gu: 'ઇન્વોઇસ', mr: 'इनव्हॉइस', mwr: 'इनवॉइस' },
  print: { en: '🖨 Print', hi: '🖨 प्रिंट', hinglish: '🖨 Print', gu: '🖨 પ્રિન્ટ', mr: '🖨 प्रिंट', mwr: '🖨 प्रिंट' },
  download: { en: '⬇ Download PDF', hi: '⬇ पीडीएफ डाउनलोड', hinglish: '⬇ Download PDF', gu: '⬇ પીડીએફ ડાઉનલોડ', mr: '⬇ पीडीएफ डाउनलोड', mwr: '⬇ पीडीएफ डाउनलोड' },
  back: { en: '← Back', hi: '← वापस', hinglish: '← Back', gu: '← પાછા', mr: '← मागे', mwr: '← पाछो' },
  copy1: { en: 'Single copy', hi: 'एक कॉपी', hinglish: 'Single copy', gu: 'એક નકલ', mr: 'एक प्रत', mwr: 'एक कॉपी' },
  copy2: { en: 'Double copy', hi: 'दो कॉपी', hinglish: 'Double copy', gu: 'બે નકલ', mr: 'दोन प्रती', mwr: 'दो कॉपी' },
  copy3: { en: 'Triple copy', hi: 'तीन कॉपी', hinglish: 'Triple copy', gu: 'ત્રણ નકલ', mr: 'तीन प्रती', mwr: 'तीन कॉपी' },
  payLink: { en: '🔗 Payment Link', hi: '🔗 भुगतान लिंक', hinglish: '🔗 Payment Link', gu: '🔗 ચુકવણી લિંક', mr: '🔗 देयक लिंक', mwr: '🔗 भुगतान लिंक' },
  noInvoices: { en: 'No invoices yet.', hi: 'अभी तक कोई इनवॉइस नहीं।', hinglish: 'Abhi tak koi invoice nahi.', gu: 'હજુ સુધી કોઈ ઇન્વોઇસ નથી.', mr: 'अद्याप कोणतेही इनव्हॉइस नाहीत.', mwr: 'अजे तांई कोई इनवॉइस कोनी।' },
  selectInvoice: { en: 'Select an invoice.', hi: 'कोई इनवॉइस चुनें।', hinglish: 'Koi invoice chunein.', gu: 'કોઈ ઇન્વોઇસ પસંદ કરો.', mr: 'एखादे इनव्हॉइस निवडा.', mwr: 'कोई इनवॉइस चुणो।' },
  invoiceWord: { en: 'Invoice', hi: 'इनवॉइस', hinglish: 'Invoice', gu: 'ઇન્વોઇસ', mr: 'इनव्हॉइस', mwr: 'इनवॉइस' },
  draft: { en: 'draft', hi: 'ड्राफ्ट', hinglish: 'draft', gu: 'ડ્રાફ્ટ', mr: 'मसुदा', mwr: 'ड्राफ्ट' },
  invoiceNo: { en: 'Invoice No', hi: 'इनवॉइस नंबर', hinglish: 'Invoice No', gu: 'ઇન્વોઇસ નંબર', mr: 'इनव्हॉइस क्रमांक', mwr: 'इनवॉइस नंबर' },
  client: { en: 'Client', hi: 'क्लाइंट', hinglish: 'Client', gu: 'ક્લાયન્ટ', mr: 'क्लायंट', mwr: 'क्लाइंट' },
  amount: { en: 'Amount', hi: 'राशि', hinglish: 'Amount', gu: 'રકમ', mr: 'रक्कम', mwr: 'रकम' },
  status: { en: 'Status', hi: 'स्थिति', hinglish: 'Status', gu: 'સ્થિતિ', mr: 'स्थिती', mwr: 'स्थिति' },
  date: { en: 'Date', hi: 'तारीख', hinglish: 'Date', gu: 'તારીખ', mr: 'तारीख', mwr: 'तारीख' },
  dueDate: { en: 'Due date', hi: 'देय तारीख', hinglish: 'Due date', gu: 'નિયત તારીખ', mr: 'देय तारीख', mwr: 'देय तारीख' },
  otherDetails: { en: 'Other details', hi: 'अन्य विवरण', hinglish: 'Other details', gu: 'અન્ય વિગતો', mr: 'इतर तपशील', mwr: 'दूजा विवरण' },
};

const STATUS_BADGE = {
  paid: 'badge-green',
  unpaid: 'badge-red',
  overdue: 'badge-red',
  pending: 'badge-amber',
  partial: 'badge-amber',
  draft: 'badge-blue',
};

// Fields we render with a friendly label / dedicated row. Anything else on the
// record is shown generically under "Other details".
const KNOWN = new Set([
  'id', 'invoiceNo', 'client', 'amount', 'status', 'date', 'dueDate',
]);

// Internal bookkeeping shown via dedicated UI, never as a JSON blob.
const HIDDEN = new Set(['paymentLink']);

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** "vipin Kotari - MW-NG-26-27-007" — what the saved PDF is called. */
export function pdfName(inv) {
  // Both Windows and macOS refuse these outright, and a browser tends to
  // mangle the download silently rather than say so.
  const safe = (v) => String(v == null ? '' : v).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
  const parts = [safe(inv && (inv.clientName || inv.client)), safe(inv && inv.invoiceNo)].filter(Boolean);
  return parts.join(' - ') || 'Invoice';
}

// A cancelled (void) invoice is listed at ₹0 — it no longer charges anything.
const isCancelled = (inv) => !!inv && (inv.status === 'void' || inv.voided === true);
const shownTotal = (inv) => (isCancelled(inv) ? 0 : (inv.total ?? inv.amount));
const statusLabel = (inv, fallback) => (isCancelled(inv) ? 'cancelled' : (inv.status || fallback));

function money(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return `₹${n.toLocaleString('en-IN')}`;
}

function cellText(value) {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return Array.isArray(value) ? value.join(', ') : JSON.stringify(value);
  return String(value);
}

export default function InvoiceViewPage() {
  const t = useT(S);
  const [params] = useSearchParams();
  const urlId = params.get('id');
  const [invoices, setInvoices] = useState({}); // { id: invoice }
  const [selectedId, setSelectedId] = useState(null);
  const [openId, setOpenId] = useState(null);   // non-null = full-page document view
  const [showPayLink, setShowPayLink] = useState(false);
  const appliedDeepLink = useRef(null);         // ?id= applied exactly once
  const navigate = useNavigate();
  // How many sheets to print. null = whatever the document kind does by
  // default (three for a tax invoice, one for a cash bill).
  const [copyCount, setCopyCount] = useState(null);
  // Whether this document was opened by a link from somewhere else (Sales
  // Invoices, a party, a conversion) rather than picked from the list on
  // this page. It decides where Back goes.
  const [deepLinked, setDeepLinked] = useState(false);

  useEffect(() => {
    const r = ref(db, 'mpw/invoices');
    const u = onValue(r, (snap) => setInvoices(snap.val() || {}));
    return u;
  }, []);

  const list = useMemo(
    () => Object.entries(invoices).map(([id, inv]) => ({ ...inv, id })),
    [invoices]
  );

  // Default-select the first invoice once data arrives (or if the selected one
  // disappears).
  useEffect(() => {
    if (!list.length) { setSelectedId(null); return; }
    if (!selectedId || !list.some((inv) => inv.id === selectedId)) {
      setSelectedId(list[0].id);
    }
  }, [list, selectedId]);

  // Deep-link: /invoice-view?id=<invoiceId> selects AND opens that invoice's
  // document once it arrives in the realtime feed. Applied once per id so a
  // user can still go "Back to list" and browse without it re-opening.
  useEffect(() => {
    if (!urlId || appliedDeepLink.current === urlId) return;
    if (!list.some((inv) => inv.id === urlId)) return; // not loaded yet
    appliedDeepLink.current = urlId;
    setSelectedId(urlId);
    setOpenId(urlId);
    setDeepLinked(true);
  }, [list, urlId]);

  const selected = useMemo(
    () => list.find((inv) => inv.id === selectedId) || null,
    [list, selectedId]
  );

  const extraEntries = useMemo(() => {
    if (!selected) return [];
    return Object.entries(selected).filter(([k]) => !KNOWN.has(k) && !HIDDEN.has(k));
  }, [selected]);

  // Full-page document mode — the printable invoice on its own, with the app
  // chrome hidden by the document's own print CSS.
  if (openId) {
    const doc = list.find((inv) => inv.id === openId);
    if (!doc) { setOpenId(null); return null; }
    const copies = copyCount || defaultCopyCount(doc);

    /*
     * There is no silent download: a browser will not write a PDF of the page
     * without going through its own print dialog. What it WILL do is name the
     * file after the document title, so the title becomes the party and the
     * bill number for as long as the dialog is open, then goes back.
     */
    const downloadPdf = () => {
      const previous = document.title;
      document.title = pdfName(doc);
      const restore = () => {
        document.title = previous;
        window.removeEventListener('afterprint', restore);
      };
      window.addEventListener('afterprint', restore);
      window.print();
      // Safari and some Android browsers never fire afterprint; the title
      // must not be left showing a customer's name on the next screen.
      setTimeout(restore, 60000);
    };

    return (
      <div data-legacy-id="page-invoice-view">
        <div className="flex items-center justify-between mb-2 no-print" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-ghost btn-sm" data-testid="inv-back"
            onClick={() => (deepLinked ? navigate(-1) : setOpenId(null))}>
            {deepLinked ? t('back') : '← Back to list'}
          </button>
          <div className="flex gap-2">
            <span className={`badge ${STATUS_BADGE[doc.status] || 'badge-blue'}`} style={{ alignSelf: 'center' }}>
              {statusLabel(doc, t('draft'))}
            </span>
            {/* How many sheets. Three designated copies is what a tax invoice
                prints by default; a counter sale rarely needs more than one. */}
            <select className="input" style={{ width: 'auto' }} data-testid="inv-copies"
              value={copies} onChange={(e) => setCopyCount(Number(e.target.value))}>
              {Array.from({ length: MAX_COPIES }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{t(`copy${n}`)}</option>
              ))}
            </select>
            <button className="btn btn-sm" data-testid="inv-download" onClick={downloadPdf}>{t('download')}</button>
            <button className="btn btn-primary btn-sm" onClick={() => window.print()}>{t('print')}</button>
          </div>
        </div>
        <InvoiceDocument invoice={doc} copies={copies} />
      </div>
    );
  }

  return (
    <div data-legacy-id="page-invoice-view">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 600 }}>🧾 {t('invoiceView')}</h2>
          <div style={{ fontSize: 13, color: 'var(--text2)' }}>
            {list.length} {list.length === 1 ? t('invoice') : t('invoices')}
          </div>
        </div>
        {selected && (
          <button className="btn btn-primary btn-sm" onClick={() => window.print()}>
            {t('print')}
          </button>
        )}
      </div>

      {!list.length ? (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>
          {t('noInvoices')}
        </div>
      ) : (
        <div className="flex gap-3" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {/* Master list */}
          <div className="card" style={{ padding: 6, width: 280, maxWidth: '100%', maxHeight: '70vh', overflow: 'auto' }}>
            {list.map((inv) => {
              const active = inv.id === selectedId;
              return (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => { setSelectedId(inv.id); setOpenId(inv.id); setDeepLinked(false); setCopyCount(null); }}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    border: 'none',
                    cursor: 'pointer',
                    padding: '10px 12px',
                    borderRadius: 8,
                    marginBottom: 4,
                    background: active ? 'var(--blue-light)' : 'transparent',
                    borderLeft: `3px solid ${active ? 'var(--blue)' : 'transparent'}`,
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    {inv.invoiceNo || `#${inv.id}`}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>
                    {/* `clientName` is what the invoice actually stores; `client`
                        is only present on older//legacy rows. */}
                    {inv.clientName || inv.client || '—'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>
                    {money(shownTotal(inv))}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Summary card — the full document opens on click (or via Open). */}
          <div className="card flex-1" style={{ minWidth: 280 }}>
            {!selected ? (
              <div style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>
                {t('selectInvoice')}
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-2" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <h3 style={{ fontSize: 18, fontWeight: 600 }}>
                    {selected.invoiceNo || `${t('invoiceWord')} #${selected.id}`}
                  </h3>
                  <span className={`badge ${STATUS_BADGE[selected.status] || 'badge-blue'}`}>
                    {statusLabel(selected, t('draft'))}
                  </span>
                </div>

                <div style={{ fontSize: 28, fontWeight: 700, marginBottom: 4 }}>
                  {money(shownTotal(selected))}
                </div>
                {isCancelled(selected) && (
                  <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 12 }}>
                    Cancelled{selected.voidedAt ? ` on ${selected.voidedAt}` : ''} · was <s>{money(selected.total ?? selected.amount)}</s>
                  </div>
                )}
                {Number(selected.paidAmount) > 0 && (
                  <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 12 }}>
                    Paid {money(selected.paidAmount)} · Balance {money(round2((selected.total || 0) - (selected.paidAmount || 0)))}
                  </div>
                )}

                <table className="crm-table" style={{ width: '100%' }}>
                  <tbody>
                    <DetailRow label={t('invoiceNo')} value={selected.invoiceNo} />
                    <DetailRow label={t('client')} value={selected.clientName || selected.client} />
                    <DetailRow label={t('amount')} value={money(shownTotal(selected))} />
                    <DetailRow label={t('status')} value={statusLabel(selected)} />
                    <DetailRow label={t('date')} value={selected.date} />
                    <DetailRow label={t('dueDate')} value={selected.dueDate} />
                  </tbody>
                </table>

                <div className="flex gap-2" style={{ marginTop: 14 }}>
                  <button className="btn btn-primary btn-sm" onClick={() => { setOpenId(selected.id); setDeepLinked(false); setCopyCount(null); }}>
                    📄 Open invoice
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setShowPayLink(true)}>
                    {t('payLink')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showPayLink && selected && (
        <PayLinkModal invoice={selected} onClose={() => setShowPayLink(false)} />
      )}
    </div>
  );
}

function DetailRow({ label, value }) {
  return (
    <tr>
      <td style={{ width: 140, color: 'var(--text2)', textTransform: 'capitalize' }}>{label}</td>
      <td style={{ fontWeight: 500 }}>{cellText(value)}</td>
    </tr>
  );
}

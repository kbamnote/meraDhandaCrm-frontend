import Icon, { IconLabel } from '../components/common/Icon';
/**
 * Invoice View — master/detail single-record page (read-only).
 * Left: a selectable list of invoices. Right: a detail card for the
 * selected invoice plus a Print button (window.print()).
 *
 * Same realtime pattern as DailyTasksPage: onValue(ref(db, 'mpw/invoices')).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { returnFromDocument } from '../utils/documentNavigation';
import { ref, onValue, db } from '../services/realtime';
import { accountingApi, dbApi, describeError } from '../services/api';
import ShareToChat from '../components/common/ShareToChat';
import EmailInvoiceButton from '../components/common/EmailInvoiceButton';
import { useT } from '../i18n/LanguageContext';
import InvoiceDocument from '../components/common/InvoiceDocument';
import CreateInvoiceFlow from '../components/common/CreateInvoiceFlow';
import { defaultCopyCount, MAX_COPIES } from '../components/common/invoiceView';
import { showToast } from '../components/common/toast';
import PayLinkModal from '../components/common/PayLinkModal';
import { isOffer } from './accounting/SalesInvoicesPage';
import { withPreviousBalance, wantsPreviousBalance, lacksPartyContact } from '../components/common/previousBalance';

const S = {
  invoiceView: { en: 'Invoice View', hi: 'इनवॉइस व्यू', hinglish: 'Invoice View', gu: 'ઇન્વોઇસ વ્યૂ', mr: 'इनव्हॉइस व्ह्यू', mwr: 'इनवॉइस व्यू' },
  invoice: { en: 'invoice', hi: 'इनवॉइस', hinglish: 'invoice', gu: 'ઇન્વોઇસ', mr: 'इनव्हॉइस', mwr: 'इनवॉइस' },
  invoices: { en: 'invoices', hi: 'इनवॉइस', hinglish: 'invoices', gu: 'ઇન્વોઇસ', mr: 'इनव्हॉइस', mwr: 'इनवॉइस' },
  print: { en: '🖨 Print', hi: '🖨 प्रिंट', hinglish: '🖨 Print', gu: '🖨 પ્રિન્ટ', mr: '🖨 प्रिंट', mwr: '🖨 प्रिंट' },
  showQuantity: { en: 'Show quantity', hi: 'मात्रा दिखाएँ', hinglish: 'Show quantity', gu: 'જથ્થો બતાવો', mr: 'प्रमाण दाखवा', mwr: 'मात्रा दिखाओ' },
  download: { en: '⬇ Download PDF', hi: '⬇ पीडीएफ डाउनलोड', hinglish: '⬇ Download PDF', gu: '⬇ પીડીએફ ડાઉનલોડ', mr: '⬇ पीडीएफ डाउनलोड', mwr: '⬇ पीडीएफ डाउनलोड' },
  preparing: { en: '⏳ Preparing…', hi: '⏳ तैयार हो रहा है…', hinglish: '⏳ Ban raha hai…', gu: '⏳ તૈયાર થાય છે…', mr: '⏳ तयार होत आहे…', mwr: '⏳ तैयार होय रह्यो…' },
  downloadFailed: { en: 'Could not build the PDF. Use Print and save as PDF instead.', hi: 'पीडीएफ नहीं बन सकी। प्रिंट से PDF सेव करें।', hinglish: 'PDF nahi ban saki. Print se PDF save karein.', gu: 'પીડીએફ બની શકી નથી. પ્રિન્ટથી PDF સેવ કરો.', mr: 'पीडीएफ तयार होऊ शकली नाही. प्रिंटमधून PDF सेव्ह करा.', mwr: 'पीडीएफ नीं बण सकी। प्रिंट सूं PDF सेव करो।' },
  back: { en: '← Back', hi: '← वापस', hinglish: '← Back', gu: '← પાછા', mr: '← मागे', mwr: '← पाछो' },
  copy1: { en: 'Single copy', hi: 'एक कॉपी', hinglish: 'Single copy', gu: 'એક નકલ', mr: 'एक प्रत', mwr: 'एक कॉपी' },
  copy2: { en: 'Double copy', hi: 'दो कॉपी', hinglish: 'Double copy', gu: 'બે નકલ', mr: 'दोन प्रती', mwr: 'दो कॉपी' },
  copy3: { en: 'Triple copy', hi: 'तीन कॉपी', hinglish: 'Triple copy', gu: 'ત્રણ નકલ', mr: 'तीन प्रती', mwr: 'तीन कॉपी' },
  payLink: { en: '🔗 Payment Link', hi: '🔗 भुगतान लिंक', hinglish: '🔗 Payment Link', gu: '🔗 ચુકવણી લિંક', mr: '🔗 देयक लिंक', mwr: '🔗 भुगतान लिंक' },
  loading: { en: 'Loading…', hi: 'लोड हो रहा है…', hinglish: 'Load ho raha hai…', gu: 'લોડ થાય છે…', mr: 'लोड होत आहे…', mwr: 'लोड हुवै है…' },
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
  open: 'badge-amber',
  accepted: 'badge-green',
  converted: 'badge-green',
  rejected: 'badge-red',
};

// Fields we render with a friendly label / dedicated row. Anything else on the
// record is shown generically under "Other details".
const KNOWN = new Set([
  'id', 'invoiceNo', 'client', 'amount', 'status', 'date', 'dueDate',
]);

// Internal bookkeeping shown via dedicated UI, never as a JSON blob.
const HIDDEN = new Set(['paymentLink']);
// What the list and its summary show. A bill is opened, printed or sent whole.
const LIST_FIELDS = ['invoiceNo', 'type', 'clientName', 'client', 'clientId', 'clientPhone', 'date', 'dueDate', 'total', 'amount', 'paidAmount', 'status', 'voided', 'voidedAt', 'createdAt', 'quotationStatus', 'convertedToInvoiceId'];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** "vipin Kotari - MPWSL-26-27-0179" — what the saved PDF is called. */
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
// Nobody pays a quotation, so "unpaid" says nothing about one: it is open,
// accepted, rejected, or already made into a bill.
const statusOf = (inv) => (inv.type === 'quotation'
  ? (inv.convertedToInvoiceId ? 'converted' : inv.quotationStatus || 'open')
  : inv.status);
const statusLabel = (inv, fallback) => (isCancelled(inv) ? 'cancelled' : (statusOf(inv) || fallback));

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
  const [invoices, setInvoices] = useState({}); // { id: invoice }, without items
  const [opened, setOpened] = useState(null);   // { id, doc }: the one shown, whole
  const [selectedId, setSelectedId] = useState(null);
  const [openId, setOpenId] = useState(null);   // non-null = full-page document view
  const [showPayLink, setShowPayLink] = useState(false);
  const appliedDeepLink = useRef(null);         // ?id= applied exactly once
  const navigate = useNavigate();
  const location = useLocation();
  // A document can be opened from a bookmark or a fresh tab. In that case
  // there is no useful in-app history entry to return to, so keep Back inside
  // the accounting area instead of letting the browser land on an unrelated
  // page (or the app's root redirect).
  const backFromDocument = () => returnFromDocument(navigate, location, '/accounting/sales');
  // How many sheets to print. null = whatever the document kind does by
  // default (three for a tax invoice, one for a cash bill).
  const [copyCount, setCopyCount] = useState(null);
  const [quantityPreview, setQuantityPreview] = useState(null);
  // Building the PDF fetches the logo and the QR, so it is not instant.
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [duplicating, setDuplicating] = useState(null);
  // The customer's running account, fetched live for a non-GST bill.
  // Held apart from the bill so a slow lookup never delays the document
  // appearing: the bill renders at once and the two rows arrive after.
  const [withBalance, setWithBalance] = useState(null);
  // A quotation open on screen, being turned into the bill it becomes.
  // Shares the duplicate machinery: both seed a NEW document from this
  // one, so the only difference is where the seed comes from.
  const [converting, setConverting] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);
  // Whether this document was opened by a link from somewhere else (Sales
  // Invoices, a party, a conversion) rather than picked from the list on
  // this page. It decides where Back goes.
  const [deepLinked, setDeepLinked] = useState(false);

  // A link asks for one bill, so that one is fetched on its own. Waiting for
  // every bill ever made in order to show one took longer with each sale.
  const linkedId = urlId && appliedDeepLink.current !== urlId ? urlId : null;
  const wantedId = linkedId || openId || selectedId;
  useEffect(() => {
    if (!wantedId) return undefined;
    return onValue(ref(db, `mpw/invoices/${wantedId}`), (snap) => setOpened({ id: wantedId, doc: snap.val() ? { ...snap.val(), id: wantedId } : null }));
  }, [wantedId]);
  const shown = opened?.id === wantedId ? opened.doc : null;

  // The list is only read when it is the list that is on screen.
  const listOnScreen = !openId && !linkedId;
  useEffect(() => {
    if (!listOnScreen) return undefined;
    return onValue(ref(db, 'mpw/invoices'), (snap) => setInvoices(snap.val() || {}), { fields: LIST_FIELDS });
  }, [listOnScreen]);

  const list = useMemo(
    () => Object.entries(invoices).map(([id, inv]) => ({ ...inv, id })),
    [invoices]
  );

  // Default-select the first invoice once data arrives (or if the selected one
  // disappears).
  useEffect(() => {
    if (!listOnScreen) return;
    if (!list.length) { setSelectedId(null); return; }
    if (!selectedId || !list.some((inv) => inv.id === selectedId)) {
      setSelectedId(list[0].id);
    }
  }, [list, selectedId, listOnScreen]);

  // Deep-link: /invoice-view?id=<invoiceId> selects AND opens that invoice's
  // document once it arrives. Applied once per id so a user can still go
  // "Back to list" and browse without it re-opening. One that no longer
  // exists leaves the list.
  useEffect(() => {
    if (!urlId || appliedDeepLink.current === urlId || opened?.id !== urlId) return;
    appliedDeepLink.current = urlId;
    setSelectedId(urlId);
    setOpenId(opened.doc ? urlId : null);
    setDeepLinked(!!opened.doc);
  }, [opened, urlId]);

  useEffect(() => {
    const doc = openId && shown?.id === openId ? shown : null;
    if (!doc || !(wantsPreviousBalance(doc) || lacksPartyContact(doc))) { setWithBalance(null); return undefined; }
    let cancelled = false;
    withPreviousBalance(doc).then((withIt) => { if (!cancelled) setWithBalance(withIt); });
    return () => { cancelled = true; };
    // paidAmount so the rows follow a payment recorded while this is open.
  }, [openId, shown]);

  const selected = useMemo(
    () => (shown?.id === selectedId ? shown : list.find((inv) => inv.id === selectedId)) || null,
    [list, selectedId, shown]
  );
  // The list carries no items, so a bill is printed only once it is here whole.
  const selectedWhole = !!selected && selected === shown;

  const extraEntries = useMemo(() => {
    if (!selected) return [];
    return Object.entries(selected).filter(([k]) => !KNOWN.has(k) && !HIDDEN.has(k));
  }, [selected]);

  // Full-page document mode — the printable invoice on its own, with the app
  // chrome hidden by the document's own print CSS.
  if ((linkedId || openId) && opened?.id !== wantedId) {
    return <div className="card" data-testid="inv-loading" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>{t('loading')}</div>;
  }
  if (openId) {
    const doc = shown;
    if (!doc) { setOpenId(null); return null; }
    const copies = copyCount || defaultCopyCount(doc);
    const showQuantity = quantityPreview?.id === doc.id ? quantityPreview.show : doc.showQuantity !== false;
    const output = { ...doc, showQuantity };

    /*
     * A real file, not the print dialog. The browser will not write a PDF of
     * the page itself without going through its own dialog, so the document is
     * built with pdfmake and handed straight to the downloader, named after the
     * party and the bill. The pictures on it are fetched first, which is why
     * this is asynchronous and the button says so while it runs.
     */
    const downloadPdf = async () => {
      if (pdfBusy) return;
      setPdfBusy(true);
      try {
        const { downloadInvoicePdf } = await import('../components/common/invoicePdf');
        await downloadInvoicePdf(await withPreviousBalance(output), copies, pdfName(doc));
      } catch (e) {
        // Nothing was saved, and the person is looking at a button that did
        // nothing — say so, and leave Print as the way out.
        setPdfError(String((e && e.message) || e) || 'failed');
      } finally {
        setPdfBusy(false);
      }
    };

    const hasPayment = Number(doc.paidAmount) > 0;
    const cancelled = isCancelled(doc);
    // Converting twice would bill the same work twice. The server refuses it
    // too; this only keeps the button from being offered.
    const canConvert = isOffer(doc.type) && !cancelled && !doc.convertedToInvoiceId;

    const clearReceiptsForDoc = async (why, warnReenter) => {
      let rows = [];
      try {
        rows = await accountingApi.invoicePayments(doc.id);
      } catch (e) {
        showToast(describeError(e, 'Failed to load payments'), 'error');
        return false;
      }
      if (!rows.length) {
        showToast('Paid bill has no linked receipt to undo.', 'error');
        return false;
      }
      const sum = round2(rows.reduce((a, r) => a + (Number(r.amount) || 0), 0));
      const msg = `${doc.invoiceNo} — ${why}\n\n`
        + `${rows.length} receipt${rows.length > 1 ? 's' : ''} totalling ₹${sum.toLocaleString('en-IN')} will be undone and reversed in the ledger.`
        + (warnReenter ? '\n\nYou will have to record the payment again afterwards.' : '')
        + '\n\nThis cannot be undone. Continue?';
      if (!window.confirm(msg)) return false;
      for (const r of rows) {
        try {
          await accountingApi.undoPayment(r.id); // eslint-disable-line no-await-in-loop
        } catch (e) {
          showToast(describeError(e, 'Failed to undo payment'), 'error');
          return false;
        }
      }
      return true;
    };

    const handleEdit = async () => {
      if (cancelled || actionBusy) return;
      if (hasPayment && !(await clearReceiptsForDoc('Payments must be undone before editing', true))) return;
      setActionBusy(true);
      try {
        setEditing(await dbApi.get('invoices', doc.id));
      } catch (e) {
        showToast(describeError(e, 'Failed to load invoice'), 'error');
      } finally {
        setActionBusy(false);
      }
    };

    const handleDuplicate = async () => {
      if (actionBusy) return;
      setActionBusy(true);
      try {
        const full = await dbApi.get('invoices', doc.id);
        const {
          id: _id, _id: _mongoId, invoiceNo: _no, status: _st, paidAmount: _pa,
          voided: _vd, voidedAt: _va, paymentLink: _pl, revisions: _rev,
          createdAt: _ca, updatedAt: _ua,
          ...rest
        } = full || doc;
        setDuplicating(rest);
      } catch (e) {
        showToast(describeError(e, 'Failed to load invoice'), 'error');
      } finally {
        setActionBusy(false);
      }
    };

    const handleConvert = async (to) => {
      if (actionBusy) return;
      setActionBusy(true);
      try {
        setConverting({ to, draft: await accountingApi.offerDraft(doc.id, to) });
      } catch (e) {
        showToast(describeError(e, 'Could not prepare the bill'), 'error');
      } finally {
        setActionBusy(false);
      }
    };

    const handleDelete = async () => {
      if (actionBusy) return;
      if (hasPayment && !(await clearReceiptsForDoc('Payments must be undone before deleting', false))) return;
      if (!window.confirm('Delete this bill permanently? It will be removed from the list, ledger, and GST reports, and its stock returned.')) return;
      setActionBusy(true);
      try {
        await accountingApi.deleteInvoice(doc.id);
        showToast('Bill deleted', 'success');
        if (deepLinked) backFromDocument();
        else setOpenId(null);
      } catch (e) {
        showToast(describeError(e, 'Failed to delete bill'), 'error');
      } finally {
        setActionBusy(false);
      }
    };

    return (
      <div data-legacy-id="page-invoice-view">
        <div className="flex items-center justify-between mb-2 no-print" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-ghost btn-sm" data-testid="inv-back"
            onClick={() => (deepLinked ? backFromDocument() : setOpenId(null))}>
            {deepLinked ? t('back') : '← Back to list'}
          </button>
          {/* The next step, at the top right and apart from the other buttons. */}
          {canConvert && (
            <div className="flex gap-2" data-testid="inv-convert" style={{ flexWrap: 'wrap', marginLeft: 'auto' }}>
              <button className="btn btn-ghost" data-testid="inv-to-cash"
                title="Raise a non-GST bill from this document"
                onClick={() => handleConvert('cash')} disabled={actionBusy}>
                <Icon name="Banknote" /> Convert to Non-GST Bill
              </button>
              <button className="btn btn-primary" data-testid="inv-to-gst"
                title="Raise the GST tax invoice from this document"
                onClick={() => handleConvert('invoice')} disabled={actionBusy}>
                <Icon name="ReceiptText" /> Convert to Invoice
              </button>
            </div>
          )}
          <div className="flex gap-2" style={{ flexWrap: 'wrap', alignItems: 'center', ...(canConvert && { width: '100%' }) }}>
            <span className={`badge ${STATUS_BADGE[statusOf(doc)] || 'badge-blue'}`} style={{ alignSelf: 'center' }}>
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
            <label className="flex items-center gap-2" style={{ fontSize: 12.5 }}>
              <input type="checkbox" checked={showQuantity} disabled={pdfBusy}
                onChange={(e) => setQuantityPreview({ id: doc.id, show: e.target.checked })} />
              {t('showQuantity')}
            </label>
            {!cancelled && (
              <button className="btn btn-sm btn-ghost" data-testid="inv-edit" onClick={handleEdit} disabled={actionBusy}>
               <Icon name="Pencil" />  Edit
              </button>
            )}
            <button className="btn btn-sm btn-ghost" data-testid="inv-duplicate" onClick={handleDuplicate} disabled={actionBusy}>
             <Icon name="ClipboardList" />  Duplicate
            </button>
            <button className="btn btn-sm btn-ghost" data-testid="inv-delete" style={{ color: 'var(--red)' }} onClick={handleDelete} disabled={actionBusy}>
             <Icon name="Trash2" />  Delete
            </button>
            <button className="btn btn-sm" data-testid="inv-download" onClick={downloadPdf} disabled={pdfBusy}>
              {pdfBusy ? t('preparing') : t('download')}
            </button>
            {/*
              * The document types share one collection and are told apart
              * by `type`, so that is what the share needs — sending it as
              * "invoice" regardless would head a quotation as a tax invoice.
              */}
            <ShareToChat
              kind={doc.type || 'invoice'}
              id={doc.id}
              title={`${doc.invoiceNo || ''} ${doc.clientName ? `— ${doc.clientName}` : ''}`.trim()}
              compact
            />
            <EmailInvoiceButton invoice={output} />
            <button className="btn btn-primary btn-sm" onClick={() => window.print()}><IconLabel label={t('print')} /></button>
          </div>
        </div>
        {pdfError && (
          <div className="text-sm no-print" style={{ color: 'var(--red)', marginBottom: 8 }} data-testid="inv-download-error">
            {t('downloadFailed')}
          </div>
        )}
        <InvoiceDocument invoice={withBalance?.id === doc.id ? { ...withBalance, showQuantity } : output} copies={copies} />
        {editing && (
          <CreateInvoiceFlow
            invoice={editing}
            onClose={() => setEditing(null)}
            onCreated={() => setEditing(null)}
          />
        )}
        {converting && (
          <CreateInvoiceFlow
            forceType={converting.to}
            prefill={converting.draft}
            onClose={() => setConverting(null)}
            onCreated={(created) => {
              setConverting(null);
              // Land on the bill that was just made, not the quote it came
              // from: the quote is now closed and the bill is the live one.
              if (created?.id) {
                setSelectedId(created.id);
                setOpenId(created.id);
              }
            }}
          />
        )}
        {duplicating && (
          <CreateInvoiceFlow
            forceType={duplicating.type || 'invoice'}
            prefill={duplicating}
            onClose={() => setDuplicating(null)}
            onCreated={(created) => {
              setDuplicating(null);
              if (created?.id) {
                setSelectedId(created.id);
                setOpenId(created.id);
              }
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div data-legacy-id="page-invoice-view">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="crm-page-title"><Icon name="ReceiptText" className="crm-icon-inline" /> {t('invoiceView')}</h2>
          <div style={{ fontSize: 13, color: 'var(--text2)' }}>
            {list.length} {list.length === 1 ? t('invoice') : t('invoices')}
          </div>
        </div>
        {selected && (
          <div className="flex gap-2">
            <button className="btn btn-sm" data-testid="inv-download-selected" disabled={pdfBusy || !selectedWhole}
              onClick={async () => {
                if (pdfBusy) return;
                setPdfBusy(true);
                setPdfError('');
                try {
                  const { downloadInvoicePdf } = await import('../components/common/invoicePdf');
                  await downloadInvoicePdf(await withPreviousBalance(selected), copyCount || defaultCopyCount(selected), pdfName(selected));
                } catch (e) {
                  setPdfError(String((e && e.message) || e) || 'failed');
                } finally {
                  setPdfBusy(false);
                }
              }}>
              {pdfBusy ? t('preparing') : t('download')}
            </button>
            {selectedWhole && <EmailInvoiceButton invoice={selected} />}
            <button className="btn btn-primary btn-sm" onClick={() => window.print()}>
              <IconLabel label={t('print')} />
            </button>
          </div>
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
                  <span className={`badge ${STATUS_BADGE[statusOf(selected)] || 'badge-blue'}`}>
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
                   <Icon name="FileText" />  Open invoice
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setShowPayLink(true)}>
                    <IconLabel label={t('payLink')} />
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

import Icon from './Icon';
/**
 * CreateInvoiceFlow — reusable "create an invoice" experience shared by the
 * Accounting page (+ New invoice) and the Dispatch card (📝 Create Invoice).
 *
 * Flow: 3-card type picker (Proforma / GST Tax / Cash) → on pick, opens the
 * invoice form pre-set to that type. When a `job` is passed it prefills the
 * client, GST no, jobId/jobNo and a default line item from the job — so the
 * dispatcher creates the bill without re-typing. On the server, passing jobId
 * stamps job.billNumber = the new invoice number (live), which the Dispatch
 * read-only bill field then shows.
 *
 * Props:
 *   job?       — optional job to prefill from (clientName, gstNo, id, jobNo, work)
 *   onClose()  — close the whole flow (picker or form)
 *   onCreated(inv) — called with the created invoice before onClose()
 */
import { useEffect, useMemo, useState } from 'react';
import { accountingApi, ordersApi, uploadApi, dbApi, describeError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from './toast';
import { partyContact } from './previousBalance';
import BranchSelect from './BranchSelect';
import BankAccountSelect from './BankAccountSelect';
import NewItemDialog from './NewItemDialog';
import { ref, onValue, db } from '../../services/realtime';
import { PAY_MODES } from '../../config/payModes';

// Null-safe .trim() — building the request body must never throw on a field that
// happens to be absent, or the failure surfaces as an unexplained "Failed" with
// no request ever leaving the browser.
const trim = (v) => String(v ?? '').trim();

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const inr = (n) => '₹' + (round2(n)).toLocaleString('en-IN');

const S = {
  newInv:   { en: '+ New invoice', hi: '+ नया इनवॉइस', hinglish: '+ Naya invoice', gu: '+ નવો ઇન્વોઇસ', mr: '+ नवीन इनव्हॉइस', mwr: '+ नयो इनवॉइस' },
  taxable:  { en: 'Taxable', hi: 'कर योग्य', hinglish: 'Taxable', gu: 'કરપાત્ર', mr: 'करपात्र', mwr: 'कर योग्य' },
  cancel:   { en: 'Cancel', hi: 'रद्द करें', hinglish: 'Cancel', gu: 'રદ કરો', mr: 'रद्द करा', mwr: 'रद्द करो' },
  failed:   { en: 'Failed', hi: 'नहीं हुआ', hinglish: 'Fail hua', gu: 'નિષ્ફળ', mr: 'अयशस्वी', mwr: 'कोनी हुयो' },
  // Type-picker
  chooseGst:   { en: 'Is this quotation with GST?', hi: 'क्या यह कोटेशन GST के साथ है?', hinglish: 'Ye quotation GST ke saath hai?', gu: 'શું આ ક્વોટેશન GST સાથે છે?', mr: 'हे कोटेशन GST सह आहे का?', mwr: 'का यो कोटेशन GST रै साथै है?' },
  gstQuote:    { en: 'With GST', hi: 'GST के साथ', hinglish: 'GST ke saath', gu: 'GST સાથે', mr: 'GST सह', mwr: 'GST रै साथै' },
  gstQuoteDesc: { en: 'Tax is shown separately, with CGST / SGST and an HSN summary. The customer can claim it.', hi: 'टैक्स अलग दिखेगा, CGST / SGST और HSN सारांश के साथ। ग्राहक उसका क्लेम ले सकता है।', hinglish: 'Tax alag dikhega, CGST / SGST aur HSN summary ke saath. Customer claim le sakta hai.', gu: 'ટેક્સ અલગ દેખાશે, CGST / SGST અને HSN સારાંશ સાથે. ગ્રાહક દાવો કરી શકે.', mr: 'कर वेगळा दिसेल, CGST / SGST आणि HSN सारांशासह. ग्राहक दावा करू शकतो.', mwr: 'टैक्स अळगो दीखैला, CGST / SGST अर HSN सारांश रै साथै।' },
  flatQuote:   { en: 'Without GST', hi: 'GST के बिना', hinglish: 'GST ke bina', gu: 'GST વગર', mr: 'GST शिवाय', mwr: 'GST रै बिना' },
  flatQuoteDesc: { en: 'One flat price, no tax rows and no HSN summary. Use this when you quote an all-in rate.', hi: 'एक सीधा भाव, न टैक्स की लाइनें न HSN सारांश। जब सब मिलाकर भाव देना हो तब यह चुनें।', hinglish: 'Ek flat rate, tax rows nahi aur HSN summary nahi. Jab all-in rate dena ho tab ye.', gu: 'એક સીધો ભાવ, ટેક્સ લાઇન નહીં અને HSN સારાંશ નહીં.', mr: 'एकच सरळ भाव, कर ओळी नाहीत आणि HSN सारांश नाही.', mwr: 'एक सीधो भाव, न टैक्स री लाइना न HSN सारांश।' },
  gstChangeable: { en: 'You can still change this on the form.', hi: 'इसे फ़ॉर्म पर बदला भी जा सकता है।', hinglish: 'Ise form par badla bhi ja sakta hai.', gu: 'આ ફોર્મ પર બદલી શકાય છે.', mr: 'हे फॉर्मवर बदलता येते.', mwr: 'इणनै फ़ॉर्म पर बदळ सकै।' },
  chooseType:  { en: 'Choose invoice type', hi: 'इनवॉइस प्रकार चुनें', hinglish: 'Invoice type chunein', gu: 'ઇન્વોઇસ પ્રકાર પસંદ કરો', mr: 'इनव्हॉइस प्रकार निवडा', mwr: 'इनवॉइस प्रकार चुणो' },
  proformaTitle: { en: 'Proforma Invoice', hi: 'प्रोफॉर्मा इनवॉइस', hinglish: 'Proforma Invoice', gu: 'પ્રોફોર્મા ઇન્વોઇસ', mr: 'प्रोफॉर्मा इनव्हॉइस', mwr: 'प्रोफॉर्मा इनवॉइस' },
  proformaDesc:  { en: 'Estimate / quotation — before final billing. No payment demand.', hi: 'अनुमान / कोटेशन — फाइनल बिलिंग से पहले। पेमेंट की मांग नहीं।', hinglish: 'Estimate / quotation — final billing se pehle. Payment demand nahi.', gu: 'અંદાજ / ક્વોટેશન — અંતિમ બિલિંગ પહેલાં. પેમેન્ટ માગણી નહીં.', mr: 'अंदाज / कोटेशन — अंतिम बिलिंगपूर्वी. पेमेंट मागणी नाही.', mwr: 'अंदाज / कोटेशन — फाइनल बिलिंग सूं पैली। पेमेंट री मांग कोनी।' },
  invoiceTitle:  { en: 'GST Tax Invoice', hi: 'GST टैक्स इनवॉइस', hinglish: 'GST Tax Invoice', gu: 'GST ટેક્સ ઇન્વોઇસ', mr: 'GST टॅक्स इनव्हॉइस', mwr: 'GST टैक्स इनवॉइस' },
  invoiceDesc:   { en: 'Legal GST invoice with tax breakup — B2B / registered customer (has GSTIN).', hi: 'टैक्स ब्रेकअप के साथ कानूनी GST इनवॉइस — B2B / रजिस्टर्ड ग्राहक (GSTIN है)।', hinglish: 'Tax breakup ke saath legal GST invoice — B2B / registered customer (GSTIN hai).', gu: 'ટેક્સ બ્રેકઅપ સાથે કાનૂની GST ઇન્વોઇસ — B2B / નોંધાયેલ ગ્રાહક (GSTIN છે).', mr: 'टॅक्स ब्रेकअपसह कायदेशीर GST इनव्हॉइस — B2B / नोंदणीकृत ग्राहक (GSTIN आहे).', mwr: 'टैक्स ब्रेकअप साथै कानूनी GST इनवॉइस — B2B / रजिस्टर्ड ग्राहक (GSTIN है)।' },
  cashTitle:     { en: 'Cash / Non-GST Bill', hi: 'कैश / नॉन-GST बिल', hinglish: 'Cash / Non-GST Bill', gu: 'કેશ / નોન-GST બિલ', mr: 'कॅश / नॉन-GST बिल', mwr: 'कैश / नॉन-GST बिल' },
  cashDesc:      { en: 'Regular retail bill, no GST — B2C / unregistered customer.', hi: 'सामान्य रिटेल बिल, GST नहीं — B2C / अनरजिस्टर्ड ग्राहक।', hinglish: 'Normal retail bill, GST nahi — B2C / unregistered customer.', gu: 'સામાન્ય રિટેલ બિલ, GST નહીં — B2C / અનનોંધાયેલ ગ્રાહક.', mr: 'सामान्य रिटेल बिल, GST नाही — B2C / नोंदणी नसलेला ग्राहक.', mwr: 'सामान्य रिटेल बिल, GST कोनी — B2C / अनरजिस्टर्ड ग्राहक।' },
  noGstNote:     { en: 'No GST — cash bill', hi: 'GST नहीं — कैश बिल', hinglish: 'No GST — cash bill', gu: 'GST નહીં — કેશ બિલ', mr: 'GST नाही — कॅश बिल', mwr: 'GST कोनी — कैश बिल' },
};

// Every Bill To / Ship To field the form owns, with a safe empty value. submit()
// calls .trim() on these, so the object must ALWAYS carry the full shape: a
// partial replacement (picking a client used to drop clientPan and the shipTo*
// fields) made submit throw a TypeError *before* any request was sent, which the
// catch then reported as a generic "Failed" — no network call, nothing in the
// server log. Reset and select through this constant so that can't recur.
const EMPTY_PARTY = {
  clientId: null, clientName: '', clientPhone: '', clientAddress: '', gstNo: '',
  clientPan: '',
  // Ship To defaults to the billing party; only sent when "different" is ticked.
  shipDifferent: false, shipToName: '', shipToAddress: '',
  // The customer's saved delivery addresses, to pick from rather than retype.
  shipOptions: [],
};

/*
 * An offer can be raised either way; a tax invoice cannot.
 *
 * Mirrors isNonGstDoc in the backend's config/invoiceKinds.js and in
 * components/common/invoiceView.js. A quotation is a price put to a
 * customer, and the shop quotes flat rates as often as GST ones.
 */
const GST_OPTIONAL_KINDS = ['proforma', 'quotation', 'challan', 'sales_return', 'credit_note', 'purchase_return', 'debit_note'];
const gstIsOptional = (k) => GST_OPTIONAL_KINDS.includes(k);

const TYPE_CARDS = [
  { type: 'proforma', icon: '📝', titleKey: 'proformaTitle', descKey: 'proformaDesc' },
  { type: 'invoice',  icon: '🧾', titleKey: 'invoiceTitle',  descKey: 'invoiceDesc' },
  { type: 'cash',     icon: '💵', titleKey: 'cashTitle',     descKey: 'cashDesc' },
];

// `taxRate: ''` means "use the invoice's GST Rate" — the common case, and what
// every invoice did before lines could carry their own rate. Set it on a line
// (the GST% box on that row) and only that line is taxed differently, which is
// what a bill mixing, say, 5% printing with 18% design work needs.
// itemId links the line to the Items catalog (products); lines without an
// itemId (free-text or job work) invoice as-is and don't move stock.
// discountType/discountValue: an optional discount on THIS line only, as a %
// of the line or a flat ₹ amount. It comes off before GST, and before the
// bill-level Discount is spread over what is left (the server does the same).
const blankItem = () => ({
  name: '', description: '', hsn: '', unit: '', qty: '1', rate: '', taxRate: '',
  itemId: null, discountType: 'percent', discountValue: '', extras: [],
  // The job itself: what kind of work it is and the size it was quoted at.
  // `rateOn` decides whether the price is per piece or per unit of area;
  // 'qty' is the default, so a line that carries no size prices as it always
  // did and nothing on an older bill moves.
  jobCategory: '', length: '', width: '', area: '', weight: '', rateOn: 'qty',
});

// The size rule lives in one place — the job card and the purchase bill
// price a line exactly as a sales invoice does. Re-exported because callers
// and tests have been importing it from here.
import { lineArea, lineForQty, lineGross, withLineAmount } from '../../utils/lineSize';
import LineAmount from './LineAmount';
import { GSTIN_RE } from '../../pages/accounting/gstinDetails';
import { FORM_MODAL_WIDTH } from '../../utils/formModal';
import UnitSelect from './UnitSelect';
import JobCategorySelect from './JobCategorySelect';

export { lineArea, lineGross };

/**
 * A job-card line, as an invoice line.
 *
 * Billing a job used to put ONE free-text line on the bill — the whole of
 * `job.work` as a sentence — so the catalog link never arrived and the
 * invoice moved no stock for goods that had just left the shop. The job's
 * own lines carry that link (a job calls it `productId`, an invoice
 * `itemId`; it is the same catalog item), along with the category and the
 * size the work was quoted at.
 *
 * Everything is stringified because the form's inputs are controlled and a
 * number would make them read-only until first edited.
 */
export function jobItemToLine(it) {
  const str = (v) => (v == null || v === '' ? '' : String(v));
  return {
    ...blankItem(),
    name: str(it && it.name),
    itemId: (it && (it.itemId || it.productId)) || null,
    hsn: str(it && it.hsn),
    unit: str(it && it.unit),
    qty: it && it.qty != null ? String(it.qty) : '1',
    rate: str(it && it.rate),
    jobCategory: str(it && it.jobCategory),
    length: str(it && it.length),
    width: str(it && it.width),
    area: !(Number(it && it.length) > 0 && Number(it && it.width) > 0) && Number(it && it.area) > 0 ? String(it.area) : '',
    weight: str(it && it.weight),
    rateOn: it && it.rateOn === 'area' ? 'area' : 'qty',
    // A rate agreed at the counter is the rate billed. Blank means none was
    // agreed, and the line then follows the invoice rate as it always did.
    taxRate: it && it.taxRate != null && it.taxRate !== '' ? String(it.taxRate) : '',
  };
}

/** The lines a bill opens with when it is raised against a job. */
export function linesFromJob(job) {
  const items = Array.isArray(job && job.items) ? job.items.filter((it) => it && String(it.name || '').trim()) : [];
  // A job written before lines existed — or one filled in as free text —
  // still opens the way it always did, with its work as a single line.
  return items.length ? items.map(jobItemToLine) : [{ ...blankItem(), name: (job && job.work) || '' }];
}

// The ones people reach for most, offered as a starting label so nobody
// has to think of the word. Anything else can be typed over it.
const EXTRA_PRESETS = ['Transport', 'Installation', 'Site', 'Ref. No.'];

const DOC_TYPES = [
  { value: 'quotation', label: 'Quotation / Estimate' },
  { value: 'proforma', label: 'Proforma Invoice' },
  { value: 'invoice', label: 'Tax Invoice' },
  { value: 'cash', label: 'Cash / Non-GST Bill' },
  { value: 'challan', label: 'Delivery Challan' },
  { value: 'sales_return', label: 'Sales Return' },
  { value: 'credit_note', label: 'Credit Note' },
  { value: 'purchase_return', label: 'Purchase Return' },
  { value: 'debit_note', label: 'Debit Note' },
];
const GST_RATES = ['0', '5', '12', '18', '28'];

// Anything outside the usual slabs — 1.5% on job work, 0.25% on rough stones,
// a state cess. Typed rather than chosen, so an unusual supply is not a reason
// to leave the bill wrong.
const CUSTOM_RATE = 'custom';
const isListedRate = (r) => GST_RATES.includes(String(r));

/**
 * Spread a bill-level discount across the lines in proportion to their value,
 * the last one taking the rounding remainder so the shares add back exactly.
 * Mirrors the server, which does the same before charging GST.
 */
export function allocateDiscount(amounts, discount, subtotal) {
  const shares = (amounts || []).map(() => 0);
  const d = round2(Math.min(Math.max(0, Number(discount) || 0), subtotal));
  if (!(d > 0) || !(subtotal > 0)) return shares;
  let given = 0; let last = -1;
  amounts.forEach((amt, i) => {
    if (!(amt > 0)) return;
    shares[i] = round2((d * amt) / subtotal);
    given = round2(given + shares[i]);
    last = i;
  });
  if (last >= 0 && given !== d) shares[last] = round2(shares[last] + (d - given));
  return shares;
}

/**
 * A line's own discount in rupees: `discountValue` % of the line when
 * discountType is 'percent', else a flat amount. Clamped to the line so it can
 * never go negative. Mirrors lineItemDiscount() on the server.
 */
// What this line's own charges (Transport, Installation —) come to.
// Exported so the running totals, the line row and the tests agree.
export function lineExtrasTotal(item) {
  return round2(((item && item.extras) || [])
    .reduce((a, e) => a + (Number(e && e.amount) || 0), 0));
}

export function lineDiscount(item, amount) {
  const v = Number(item && item.discountValue);
  if (!(v > 0) || !(amount > 0)) return 0;
  const d = item.discountType === 'percent' ? (amount * Math.min(v, 100)) / 100 : v;
  return round2(Math.min(amount, d));
}

// What a line is actually taxed at: its own rate when it has one, else the
// invoice's. Exported so the form and its tests agree on one rule.
export function effectiveRate(item, invoiceRate) {
  const own = item && item.taxRate;
  if (own === '' || own == null) return Number(invoiceRate) || 0;
  // CUSTOM_RATE is the dropdown's "Other…" token, not a rate: the line is on a
  // typed rate but nothing has been typed yet, so it taxes at 0 until it is.
  return Number(own) || 0;
}

// What the row's dropdown shows for a rate: blank (follow the bill), the slab
// itself, or "Other…" for anything off the list. A rate like 1.5% has to come
// back as CUSTOM_RATE or the select falls to its first option and the row
// silently re-rates itself to 0% when the invoice is reopened.
export const lineRateSelect = (r) => (r === '' || r == null ? '' : (isListedRate(r) ? String(r) : CUSTOM_RATE));

// A charge's own GST. Freight and packing on a taxable supply are usually taxed
// at the rate of the goods they carry (a composite supply, s.8 of the CGST Act),
// but plenty of charges are not taxed at all — a late-payment recovery, a
// reimbursed cost — so neither answer can be assumed. BILL_RATE follows the
// invoice's rate instead of pinning a number, so changing the bill rate carries
// the charge with it.
export const BILL_RATE = 'bill';
export function chargeRate(charge, invoiceRate) {
  const r = charge && charge.taxRate;
  if (r === BILL_RATE) return Number(invoiceRate) || 0;
  if (r === '' || r == null) return 0;   // the default: billed without GST
  return Number(r) || 0;                 // a slab, or CUSTOM_RATE until typed
}
export const chargeRateSelect = (r) => (r === BILL_RATE ? BILL_RATE : lineRateSelect(r));

// Split a stored invoice number into the two boxes on the form. They must
// recompose to EXACTLY what is stored, because an edit now sends them back and a
// mismatch would silently renumber the bill. Slicing by the prefix's length ate
// the first character of every invoice saved without a stored `invoicePrefix`,
// which is most older ones — "INV-2627-0001" showed as "NV-2627-0001".
export function splitInvoiceNo(invoice) {
  const no = String((invoice && invoice.invoiceNo) || '');
  const prefix = String((invoice && invoice.invoicePrefix) || '');
  if (prefix && no.startsWith(`${prefix}-`)) return { prefix, number: no.slice(prefix.length + 1) };
  // No stored prefix: these numbers are built as <prefix>-<seq>, so the part
  // after the LAST dash is the number and everything before it is the prefix.
  const cut = no.lastIndexOf('-');
  if (cut > 0) return { prefix: no.slice(0, cut), number: no.slice(cut + 1) };
  return { prefix: '', number: no };
}

// Save HSN codes typed on the bill onto the catalog items that lack them.
// Best-effort and after the invoice is saved: the bill is the thing that
// matters, and an item that fails to update is no reason to lose it.
export async function backfillItemHsn(lines, catalog, update = dbApi.update) {
  const byId = new Map((catalog || []).map((c) => [c.id, c]));
  const done = new Set();
  const saved = [];
  for (const line of lines || []) {
    const hsn = String(line.hsn || '').trim();
    const item = line.itemId ? byId.get(line.itemId) : null;
    if (!hsn || !item || done.has(item.id)) continue;
    if (String(item.hsn || '').trim()) continue;
    done.add(item.id);
    try {
      await update('products', item.id, { hsn });
      saved.push(item.id);
    } catch (e) { console.error('[invoice] hsn backfill', item.id, e.message); }
  }
  return saved;
}

export default function CreateInvoiceFlow({
  job, party: forParty, invoice, forceType, prefill, onClose, onCreated,
}) {
  const t = useT(S);
  // Editing an existing invoice: its type is already decided, so skip the
  // picker. `forceType` does the same for a screen that only makes one kind
  // — the Quotation page has already answered "what sort of document".
  const [type, setType] = useState(
    invoice ? (invoice.type || 'invoice') : (forceType || null),
  );

  /*
   * Whether this offer carries GST. null means nobody has said yet.
   *
   * Editing keeps what the document was issued as, and raising one FROM
   * another carries the earlier answer forward, so converting a flat quote
   * does not silently turn it into a GST one.
   */
  const [nonGst, setNonGst] = useState(
    invoice ? invoice.nonGst === true
      : (prefill && prefill.nonGst !== undefined ? prefill.nonGst === true : null),
  );

  if (!type) {
    return <InvoiceTypePicker t={t} onCancel={onClose} onPick={setType} />;
  }

  /*
   * The quotation form used to go straight to a GST layout, so a flat-rate
   * quote still went out with CGST and SGST rows and an HSN summary, every
   * figure in them zero. There is no sensible default here — the shop does
   * both — so it is asked rather than guessed.
   */
  if (type === 'quotation' && nonGst === null) {
    return <QuotationGstPicker t={t} onCancel={onClose} onPick={setNonGst} />;
  }
  return (
    <NewInvoiceModal
      t={t}
      initialType={type}
      initialNonGst={nonGst === true}
      job={job}
      party={forParty}
      invoice={invoice}
      prefill={prefill}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}

/**
 * Two cards: a quotation with GST, or one without.
 *
 * Deliberately the same shape as the invoice-type picker, because it is the
 * same kind of question asked one step later, and a different-looking
 * dialog in the middle of one flow reads as a different flow.
 */
function QuotationGstPicker({ onPick, onCancel, t }) {
  const cards = [
    { nonGst: false, icon: '🧾', titleKey: 'gstQuote', descKey: 'gstQuoteDesc', testid: 'quote-with-gst' },
    { nonGst: true, icon: '💵', titleKey: 'flatQuote', descKey: 'flatQuoteDesc', testid: 'quote-without-gst' },
  ];
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}>
      <div className="card" style={{ maxWidth: 520, width: '100%', maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.35)' }} data-testid="quote-gst-picker">
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>{t('chooseGst')}</h3>
          <button aria-label="Cancel" type="button" className="btn btn-ghost btn-xs" onClick={onCancel}
            style={{ fontSize: 16, lineHeight: 1, padding: '4px 8px' }}><Icon name="X" size={14} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {cards.map((c) => (
            <button
              key={c.testid}
              className="card"
              data-testid={c.testid}
              onClick={() => onPick(c.nonGst)}
              style={{ textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--surface2)', display: 'flex', gap: 12, alignItems: 'flex-start', padding: 14 }}
            >
              <span style={{ fontSize: 26, lineHeight: 1 }}>{c.icon}</span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontWeight: 700, fontSize: 15 }}>{t(c.titleKey)}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text2)', marginTop: 3 }}>{t(c.descKey)}</span>
              </span>
            </button>
          ))}
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 12 }}>{t('gstChangeable')}</div>
        <div className="flex gap-2" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost" onClick={onCancel}>{t('cancel')}</button>
        </div>
      </div>
    </div>
  );
}

function InvoiceTypePicker({ onPick, onCancel, t }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}>
      <div className="card" style={{ maxWidth: 520, width: '100%', maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.35)' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>{t('chooseType')}</h3>
          <button aria-label="Cancel"
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={onCancel}
            style={{ fontSize: 16, lineHeight: 1, padding: '4px 8px' }}
          >
            <Icon name="X" size={14} />
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {TYPE_CARDS.map((c) => (
            <button
              key={c.type}
              className="card"
              onClick={() => onPick(c.type)}
              style={{ textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--surface2)', display: 'flex', gap: 12, alignItems: 'flex-start', padding: 14 }}
            >
              <span style={{ fontSize: 26, lineHeight: 1 }}>{c.icon}</span>
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontWeight: 700, fontSize: 15 }}>{t(c.titleKey)}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text2)', marginTop: 3 }}>{t(c.descKey)}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="flex gap-2" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost" onClick={onCancel}>{t('cancel')}</button>
        </div>
      </div>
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

function NewInvoiceModal({ onClose, onCreated, t, initialType = 'invoice', initialNonGst = false, job, party: forParty, invoice, prefill }) {
  const isEdit = !!invoice;
  // What the form OPENS with. Editing seeds from the invoice itself;
  // `prefill` seeds a NEW document from an existing one (a quotation
  // becoming a bill). Only `isEdit` decides create-vs-update, so a
  // prefilled form still POSTs — it is a new document, not an edit.
  const seed = invoice || prefill || null;
  const { tenant, profile } = useAuth();
  // Correcting the number of a bill that already exists is for the people who
  // answer for the books — the same list the server enforces (canRenumber in
  // routes/accounting.js). Everyone else sees it as issued.
  const canRenumber = ['owner', 'admin', 'superadmin', 'accountant'].includes(profile?.role);
  const numberLocked = isEdit && !canRenumber;
  // Snapshot the branding logo onto the invoice so a reprint keeps the mark the
  // document was issued under, even if branding changes later.
  const tenantLogo = tenant?.settings?.branding?.logo || '';
  const [type, setType] = useState(initialType);
  // A quote is a price for a limited time; the form says how long.
  const [validDays, setValidDays] = useState('7');
  // Send the firm's PAN card and cancelled cheque with this bill. Customers
  // ask for them when setting up a new vendor, so it is a tick rather than a
  // hunt through email — but only on the bills that need it, not every one.
  const [attachKyc, setAttachKyc] = useState(!!(seed && seed.attachKyc));
  /*
   * An offer the user chose to raise without GST.
   *
   * Kept beside `type` because the Document Type dropdown can still be
   * changed on the form: switching a flat quotation to a tax invoice must
   * bring the tax back, so the flag is only honoured for the kinds that may
   * decline GST in the first place.
   */
  const [nonGst, setNonGst] = useState(initialNonGst === true);
  const noGstChosen = nonGst && gstIsOptional(type);

  /*
   * "This document charges no GST" — which is all this flag has ever meant
   * at its eleven call sites: no Place of Supply, no tax column, no HSN
   * summary, no CGST/SGST rows. A cash bill is one. So, now, is a quotation
   * raised without GST.
   */
  const isCash = type === 'cash' || noGstChosen;
  const isQuote = type === 'quotation';
  // Goods sent, nothing billed yet. The money is priced exactly as the bill
  // will be, but asking what was RECEIVED against it is meaningless — there is
  // nothing to pay against until the invoice is raised.
  const isChallan = type === 'challan';

  // Bill To — search-and-select (same pattern as the Job Cards client picker),
  // with the selected/typed party editable underneath.
  const [clientQ, setClientQ] = useState('');
  const [clientMatches, setClientMatches] = useState([]);
  // `party` prop = opened from a specific customer (Parties page), so Bill To is
  // already known; `job` = opened from Dispatch, prefilled from the job card.
  const [party, setParty] = useState(seed ? {
    ...EMPTY_PARTY,
    clientId: seed.clientId || null,
    clientName: seed.clientName || '',
    clientPhone: seed.clientPhone || '',
    clientAddress: seed.clientAddress || '',
    gstNo: seed.clientGstNo || '',
    clientPan: seed.clientPan || '',
    // Only treat Ship To as separate when it genuinely differs from Bill To —
    // the server mirrors them when they match, so a blind copy would tick the
    // "different address" box on every edit.
    shipDifferent: !!seed.shipToAddress && seed.shipToAddress !== seed.clientAddress,
    shipToName: seed.shipToName || '',
    shipToAddress: seed.shipToAddress || '',
  } : {
    ...EMPTY_PARTY,
    clientId: forParty?.id || null,
    clientName: forParty?.name || job?.clientName || '',
    clientPhone: forParty?.phone || '',
    clientAddress: forParty?.address || '',
    gstNo: forParty?.gstNo || job?.gstNo || '',
    shipOptions: Array.isArray(forParty?.shippingAddresses)
      ? forParty.shippingAddresses.filter((a) => a && a.address) : [],
  });
  const setP = (k, v) => setParty((p) => ({ ...p, [k]: v }));
  // A name typed here rather than picked: its box has to stay while it is typed.
  const [typingParty, setTypingParty] = useState(false);

  // A quotation carries the customer's address and phone number, and so does
  // the bill made from it. Older ones were saved without them, so whatever is
  // missing is read from the party. A bill already issued is left as it was.
  useEffect(() => {
    const id = party.clientId;
    const wanted = type === 'quotation' || (!isEdit && !!prefill?.quotationId);
    if (!id || !wanted || (party.clientAddress && party.clientPhone)) return undefined;
    let live = true;
    accountingApi.party(id, 'client').then((data) => {
      if (live) setParty((p) => (p.clientId === id ? { ...p, ...partyContact(p, data?.party) } : p));
    }).catch(() => {}); // the boxes stay empty and can be typed in
    return () => { live = false; };
    // Once for each customer, so a box cleared on purpose stays cleared.
  }, [party.clientId, type]); // eslint-disable-line react-hooks/exhaustive-deps

  const [form, setForm] = useState({
    jobNo: seed?.jobNo || job?.jobNo || '',
    date: seed?.date || new Date().toISOString().slice(0, 10),
    ewayBillNo: seed?.ewayBillNo || '', vehicleNo: seed?.vehicleNo || '',
    poNumber: seed?.poNumber || '', approvedBy: seed?.approvedBy || '',
    eventType: seed?.eventType || '', salesPerson: seed?.salesPerson || '',
    deliveryType: seed?.deliveryType || '', branchId: seed?.branchId || '',
    // The number as issued, so the boxes show THIS invoice rather than the next
    // one. They have to recompose to exactly what is stored — see splitInvoiceNo.
    invoicePrefix: invoice ? splitInvoiceNo(invoice).prefix : '',
    invoiceNumber: invoice ? splitInvoiceNo(invoice).number : '',
    paymentTermDays: seed?.paymentTermDays ?? '', dueDate: seed?.dueDate || '',
    placeOfSupply: seed?.placeOfSupply || 'auto',
    reverseCharge: !!seed?.reverseCharge,
    showQuantity: seed?.showQuantity !== false,
    tdsRate: seed?.tdsRate != null ? String(seed.tdsRate) : '0',
    tdsAmount: seed?.tdsAmount != null && Number(seed.tdsAmount) > 0 ? String(seed.tdsAmount) : '',
    tdsSection: seed?.tdsSection || '',
    // A stored rate outside the slab list opens on "Other…", with the figure in
    // the box beside it — otherwise the select falls back to its first option
    // and a 1.5% invoice silently reopens as 0%.
    gstRate: seed?.gstRate != null
      ? (isListedRate(seed.gstRate) ? String(seed.gstRate) : CUSTOM_RATE)
      : '18',
    // The bill-level part only. `discount` on a saved invoice is the TOTAL (line
    // discounts included); invoices from before per-line discounts have no
    // billDiscount, and there the two are the same thing.
    // An invoice saved before the switch existed carries no mode. Its numbers
    // say which it was: a taxable value below the billed total means the
    // discount had been taken off before the tax.
    // A rate the slab list does not carry is typed into its own box.
    customRate: seed && seed.gstRate != null && !isListedRate(seed.gstRate) ? String(seed.gstRate) : '',
    discountMode: seed?.discountMode
      || (seed && seed.taxableValue != null
        && round2(seed.taxableValue) < round2((seed.subtotal || 0) - (seed.itemDiscount || 0))
        ? 'before' : 'after'),
    discount: seed?.billDiscount != null ? String(seed.billDiscount)
      : (seed?.discount != null ? String(seed.discount) : '0'),
    // Payment capture belongs to creation only — the edit endpoint refuses any
    // invoice that already has a receipt against it.
    markFullyPaid: false,
    amountReceived: '0',
    paymentMode: 'Cash',
    bankAccountId: '',
    sendPaymentLink: !invoice, // don't re-queue the WhatsApp link on an edit
    notes: seed?.notes || '', showNotes: !!seed?.notes,
    terms: seed?.terms || '', editingTerms: false,
  });
  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const [items, setItems] = useState(
    seed && Array.isArray(seed.items) && seed.items.length
      ? seed.items.map((it) => ({
        ...blankItem(),
        name: it.name || '', hsn: it.hsn || '',
        description: it.description || '',
        unit: it.unit || '',
        extras: Array.isArray(it.extras) ? it.extras.map((x) => ({
          label: x.label || '', value: x.value || '',
          amount: x.amount != null && x.amount !== '' ? String(x.amount) : '',
        })) : [],
        qty: it.qty != null ? String(it.qty) : '',
        rate: it.rate != null ? String(it.rate) : '',
        // Area is derived when both Length and Width are present; only a
        // manually entered area (without L × W) is carried back directly.
        jobCategory: it.jobCategory || '',
        length: it.length != null ? String(it.length) : '',
        width: it.width != null ? String(it.width) : '',
        area: !(Number(it.length) > 0 && Number(it.width) > 0) && Number(it.area) > 0 ? String(it.area) : '',
        weight: it.weight != null ? String(it.weight) : '',
        rateOn: it.rateOn === 'area' ? 'area' : 'qty',
        billed: { qty: it.qty, area: it.area },
        // Only a line that was saved with its OWN rate keeps one; on an invoice
        // taxed at a single rate the lines go on inheriting it, so changing the
        // invoice rate still moves every line.
        taxRate: seed.gstRate == null && it.taxRate != null ? String(it.taxRate) : '',
        itemId: it.itemId || null,
        discountType: it.discountType === 'amount' ? 'amount' : 'percent',
        discountValue: it.discountValue != null ? String(it.discountValue) : '',
      }))
      : (job ? linesFromJob(job) : [blankItem()])
  );
  const [attachments, setAttachments] = useState(seed?.attachments || []);
  // Freight, packing, insurance — charged alongside the goods. Untaxed unless
  // the row says otherwise; a taxed one joins the taxable value.
  const [charges, setCharges] = useState(
    Array.isArray(seed?.additionalCharges)
      ? seed.additionalCharges.map((ch) => ({
        label: ch.label || '',
        amount: ch.amount != null ? String(ch.amount) : '',
        taxRate: ch.taxRate ? String(ch.taxRate) : '',
      }))
      : []
  );
  const [uploading, setUploading] = useState(false);
  const [defaults, setDefaults] = useState(null); // GET /invoice-defaults result
  const isSalesReturn = type === 'sales_return';
  const isCreditNote = type === 'credit_note';
  const isPurchaseReturn = type === 'purchase_return';
  const isDebitNote = type === 'debit_note';
  const isPurchaseSide = isPurchaseReturn || (isDebitNote && (forParty?.type === 'vendor' || invoice?.partyType === 'vendor' || !!invoice?.purchaseId));
  const isReturnOrCredit = isSalesReturn || isCreditNote || isPurchaseReturn || isDebitNote;
  const [sourceInvoices, setSourceInvoices] = useState([]);
  const [returnInvoiceId, setReturnInvoiceId] = useState(() => invoice?.invoiceId || invoice?.purchaseId || '');

  useEffect(() => {
    if (!isReturnOrCredit) return undefined;
    const path = isPurchaseSide ? 'mpw/purchaseOrders' : 'mpw/invoices';
    const unsub = onValue(ref(db, path), (snap) => {
      const raw = snap.val() || {};
      const list = Object.entries(raw)
        .map(([id, v]) => ({ id, ...v }))
        .filter((i) => (isPurchaseSide
          ? String(i.status || '').toLowerCase() === 'received'
          : (!['proforma', 'quotation', 'challan'].includes(i.type) && i.status !== 'void' && !i.voided)))
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      setSourceInvoices(list);
    });
    return () => unsub();
  }, [isReturnOrCredit, isPurchaseSide]);

  const pickSourceInvoice = async (id) => {
    setReturnInvoiceId(id);
    if (!id) return;
    let full = sourceInvoices.find((x) => x.id === id) || null;
    try {
      const [fetched, retInfo] = await Promise.all([
        dbApi.get(isPurchaseSide ? 'purchaseOrders' : 'invoices', id),
        (isPurchaseReturn
          ? accountingApi.purchaseReturnReturnable(id)
          : (isSalesReturn || isCreditNote)
            ? accountingApi.creditNoteReturnable(id)
            : Promise.resolve(null)
        ).catch(() => null),
      ]);
      if (fetched) full = { ...full, ...fetched, id };
      if (!full) return;
      const remList = Array.isArray(retInfo?.items) ? retInfo.items : [];
      setParty((p) => ({
        ...p,
        clientId: (isPurchaseSide ? full.vendorId : full.clientId) || null,
        clientName: (isPurchaseSide ? full.vendorName : full.clientName) || '',
        clientPhone: (isPurchaseSide ? full.vendorPhone : full.clientPhone) || '',
        clientAddress: (isPurchaseSide ? full.vendorAddress : full.clientAddress) || '',
        gstNo: (isPurchaseSide ? full.vendorGstNo : full.clientGstNo) || '',
        clientPan: full.clientPan || '',
        shipDifferent: !!(full.shipToName || full.shipToAddress),
        shipToName: full.shipToName || '',
        shipToAddress: full.shipToAddress || '',
      }));
      const hasTaxAmt = (Number(full.cgst || 0) + Number(full.sgst || 0) + Number(full.igst || 0)) > 0;
      const hasLineTax = Array.isArray(full.items) && full.items.some((it) => Number(it.taxRate ?? it.gstRate) > 0);
      const isNonGstOrig = full.type === 'cash' || full.nonGst === true || (!hasTaxAmt && !(Number(full.gstRate) > 0) && !hasLineTax);
      setNonGst(isNonGstOrig);
      setForm((f) => ({
        ...f,
        placeOfSupply: full.placeOfSupply || f.placeOfSupply,
        poNumber: full.poNumber || full.purchaseNo || full.invoiceNo || f.poNumber,
        approvedBy: full.approvedBy || f.approvedBy,
        salesPerson: full.salesPerson || f.salesPerson,
        deliveryType: full.deliveryType || f.deliveryType,
        terms: full.terms || f.terms,
        reverseCharge: !!full.reverseCharge,
        gstRate: isNonGstOrig ? '0' : (full.gstRate != null ? String(full.gstRate) : f.gstRate),
      }));
      const origItems = Array.isArray(full.items) ? full.items : [];
      if (origItems.length) {
        setItems(origItems.map((it, idx) => {
          const remMeta = remList[idx];
          const qtyVal = remMeta ? Number(remMeta.remainingQty) : (Number(it.qty) || 1);
          const r = isNonGstOrig ? 0 : (it.taxRate ?? it.gstRate ?? full.gstRate ?? '');
          const part = lineForQty(it, qtyVal);
          return {
            name: it.name || '',
            hsn: it.hsn || '',
            qty: String(qtyVal),
            rate: String(it.rate ?? it.price ?? 0),
            unit: it.unit || '',
            description: it.description || '',
            taxRate: r !== '' ? String(r) : '',
            itemId: it.itemId || null,
            discountType: it.discountType === 'amount' ? 'amount' : 'percent',
            discountValue: it.discountValue != null ? String(it.discountValue) : '',
            extras: Array.isArray(it.extras) ? it.extras : [],
            jobCategory: it.jobCategory || '',
            length: it.length || '',
            width: it.width || '',
            area: !(Number(it.length) > 0 && Number(it.width) > 0) && Number(part.area) > 0 ? String(part.area) : '',
            weight: it.weight || '',
            rateOn: it.rateOn || 'qty',
            billed: { qty: it.qty, area: it.area },
            condition: 'good',
          };
        }));
      }
    } catch {
      showToast('Failed to load invoice details', 'error');
    }
  };
  // Whether a PAN card / cancelled cheque is on file at all. Below
  // `defaults` deliberately — reading it above is a TDZ crash.
  const hasKycDocs = !!(defaults?.hasPanCard || defaults?.hasCancelledCheque);
  // Composition dealers cannot collect GST (CGST Act s.10); reverse charge moves
  // the liability to the recipient. Either way this invoice carries no tax.
  // MUST stay below `defaults` — reading a const before its declaration is a
  // temporal-dead-zone ReferenceError, which crashed the whole invoice form.
  const isComposition = defaults?.gstScheme === 'composition';
  // Unapplied advance this customer is holding, if any.
  // What /invoice-defaults prefilled the number as. Sending an UNTOUCHED
  // prefill back made the server treat it as a hand-edit and skip the counter,
  // so every invoice was issued with the same number.
  const [prefilledNumber, setPrefilledNumber] = useState('');
  const [advance, setAdvance] = useState(null);
  const [useAdvance, setUseAdvance] = useState(false);
  const [busy, setBusy] = useState(false);
  // Index of the line whose typed name is being turned into a catalog item.
  const [newItemFor, setNewItemFor] = useState(null);
  // Job categories, taken from the shop's Production Types so the bill speaks
  // the same language as the job card. Offered as suggestions, not a closed
  // list: a one-off job nobody set up a department for still has to be
  // billable, and typing its name is not an error.
  // Set from the server's 409 when this invoice would breach the customer's
  // credit limit; holds { creditLimit, outstanding, invoiceTotal, projected }.
  const [creditWarning, setCreditWarning] = useState(null);

  // Items catalog (the `products` collection) for the line-item picker — live,
  // so stock hints and prices stay current after an invoice deducts stock.
  const [catalog, setCatalog] = useState([]);
  useEffect(() => {
    const unsub = onValue(ref(db, 'mpw/products'), (snap) => {
      const raw = snap.val() || {};
      setCatalog(Object.entries(raw).map(([id, rec]) => ({ ...rec, id })));
    });
    return () => unsub();
  }, []);

  // Company defaults (bank, terms, prefix, next number, GSTIN/state) — reload
  // whenever the document type changes, since each type has its own
  // prefix/number sequence and its own default Terms text.
  useEffect(() => {
    accountingApi.invoiceDefaults(type).then((d) => {
      setDefaults(d);
      // An EXISTING invoice keeps its own number — a GST document's identity is
      // fixed. Pulling the next free number over it showed people a number that
      // was not theirs and could not be changed, which is what made editing the
      // number look broken.
      if (isEdit) {
        setForm((f) => ({ ...f, terms: f.terms || d.terms }));
        return;
      }
      setPrefilledNumber(d.invoiceNumber);
      setForm((f) => ({ ...f, invoicePrefix: d.invoicePrefix, invoiceNumber: d.invoiceNumber, terms: f.terms || d.terms }));
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  // Debounced party search — identical pattern to the Job Cards client picker.
  useEffect(() => {
    const q = clientQ.trim();
    if (q.length < 2) { setClientMatches([]); return undefined; }
    const id = setTimeout(() => {
      ordersApi.searchClients(q).then((r) => setClientMatches(Array.isArray(r) ? r : [])).catch(() => setClientMatches([]));
    }, 250);
    return () => clearTimeout(id);
  }, [clientQ]);

  const pickClient = (c) => {
    setTypingParty(false);
    // Merge onto the existing party so fields the picker doesn't supply
    // (clientPan, shipTo*) keep their values instead of vanishing.
    const options = Array.isArray(c.shippingAddresses) ? c.shippingAddresses.filter((a) => a && a.address) : [];
    const preferred = options.find((a) => a.isDefault) || options[0] || null;
    setParty((p) => ({
      ...p,
      clientId: c.id, clientName: c.name || '', clientPhone: c.phone || '',
      clientAddress: c.address || '', gstNo: c.gstNo || '',
      shipOptions: options,
      // A customer with saved delivery addresses gets their default filled in;
      // one without is left exactly as before.
      ...(preferred && !p.shipDifferent ? {
        shipDifferent: true,
        shipToName: preferred.contactName || p.shipToName || (c.name || ''),
        shipToAddress: preferred.address,
      } : {}),
    }));
    setClientQ('');
  };

  // Payment Terms (days) drives Due Date automatically; editing Due Date
  // directly is still allowed and simply stops following the days field.
  const setPaymentDays = (v) => {
    setF('paymentTermDays', v);
    const days = Number(v);
    if (Number.isFinite(days) && days >= 0) {
      const d = new Date(form.date || Date.now());
      d.setDate(d.getDate() + days);
      setF('dueDate', d.toISOString().slice(0, 10));
    }
  };

  // Manually re-typing the name detaches the line from the catalog (free-text),
  // so stock won't be deducted for a name the user changed after picking.
  const setItem = (i, k, v) => setItems((arr) => arr.map((it, idx) => {
    if (idx !== i) return it;
    const next = { ...it, [k]: v, ...(k === 'name' ? { itemId: null } : {}) };
    // Returning some of the pieces returns that share of an area typed whole.
    if (k === 'qty' && isReturnOrCredit && it.billed && Number(it.area) > 0) {
      next.area = String(lineForQty(it.billed, v).area);
    }
    if (k === 'area') {
      next.billed = null;
      // Typing Area directly overrides L × W so derived math won't overwrite it,
      // and switches the rate basis to Area automatically when positive.
      const areaVal = Number(v) || 0;
      if (Number(it.length) > 0 && Number(it.width) > 0) {
        next.length = '';
        next.width = '';
      }
      if (v !== '' && areaVal > 0) next.rateOn = 'area';
      else if (areaVal <= 0) next.rateOn = 'qty';
    } else if ((k === 'length' || k === 'width') && Number(next.length) > 0 && Number(next.width) > 0) {
      // Once both L and W are filled, Area is derived from L × W × Qty again.
      next.area = '';
    }
    return next;
  }));

  const setLineAmount = (i, v) => setItems((arr) => arr.map((it, idx) => (idx === i ? withLineAmount(it, v) : it)));

  // Extra fields on ONE line — Transport, Installation, a site or a
  // reference. They print under the item name, before the HSN column.
  const setExtras = (i, fn) => setItems((arr) => arr.map((it, idx) => (
    idx === i ? { ...it, extras: fn(Array.isArray(it.extras) ? it.extras : []) } : it
  )));
  const addExtra = (i) => setExtras(i, (xs) => (
    xs.length >= 8 ? xs : [...xs, { label: EXTRA_PRESETS[xs.length] || '', value: '', amount: '' }]
  ));
  const setExtra = (i, k, field, v) => setExtras(i, (xs) => xs.map((x, idx) => (
    idx === k ? { ...x, [field]: v } : x
  )));
  const removeExtra = (i, k) => setExtras(i, (xs) => xs.filter((_, idx) => idx !== k));

  // Typing a name that exactly matches an item in the list links it, the same as
  // picking it from the dropdown would. Without this, someone who types the name
  // out in full (or pastes it) gets a free-text line: no HSN, no GST rate, and no
  // stock movement — with nothing on screen saying so.
  useEffect(() => {
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (it.itemId) continue;
      const typed = String(it.name || '').trim().toLowerCase();
      if (typed.length > 1) {
        const byName = catalog.find((c) => String(c.name || '').trim().toLowerCase() === typed);
        if (byName) { pickCatalogItem(i, byName); return; }
        continue; // a name was typed: it decides the line, not the HSN
      }
      // No name yet — an HSN that belongs to exactly ONE item picks that item.
      // Several items sharing a code is normal (a whole HSN chapter can), so
      // that case is offered in the dropdown instead of guessed at.
      const hsn = String(it.hsn || '').trim();
      if (hsn.length < 2) continue;
      const byHsn = catalog.filter((c) => String(c.hsn || '').trim() === hsn);
      if (byHsn.length === 1) { pickCatalogItem(i, byHsn[0]); return; }
    }
  }, [items, catalog]); // eslint-disable-line react-hooks/exhaustive-deps

  // Picking a catalog product fills Name / HSN / Selling Price and links itemId
  // so the backend deducts that product's stock when the invoice is saved.
  // Also brings the item's own GST% when it has one recorded, so a catalog of
  // mixed-rate goods bills correctly without the rate being set by hand each
  // time. An item saved without a GST% keeps inheriting the invoice's rate.
  const pickCatalogItem = (i, p) => setItems((arr) => arr.map((it, idx) => (idx === i ? {
    ...it, itemId: p.id, name: p.name, hsn: p.hsn || it.hsn || '', unit: p.unit || it.unit || '',
    description: p.description || '',
    rate: String(p.price ?? ''),
    taxRate: p.gst != null && p.gst !== '' ? String(Number(p.gst)) : it.taxRate,
  } : it)));

  // A newly created item is linked exactly like an existing one — same
  // function, so there is no second path that could drift. The catalog is a
  // live feed, but it has not necessarily caught up by the time this runs, so
  // the product is applied directly from the create response.
  const linkNewItem = (i, product) => {
    if (!product || !product.id) return;
    setItems((arr) => arr.map((it, idx) => (idx === i ? {
      ...it,
      itemId: product.id,
      name: product.name,
      description: it.description || product.description || '',
      hsn: product.hsn || it.hsn || '',
      unit: product.unit || it.unit || '',
      taxRate: product.gst != null && product.gst !== '' ? String(Number(product.gst)) : it.taxRate,
      // Keep whatever price was already typed on the line — the person is
      // mid-bill and retyping it would be a nuisance.
      rate: it.rate !== '' && it.rate != null ? it.rate : String(product.price ?? ''),
    } : it)));
    setNewItemFor(null);
  };

  // Client-side preview of Place of Supply — the server recomputes
  // authoritatively at save time from the same GSTIN, this is display-only.
  const stateMap = useMemo(() => Object.fromEntries((defaults?.states || []).map((s) => [s.code, s.name])), [defaults]);
  const buyerStatePreview = stateMap[String(party.gstNo || '').slice(0, 2)] || null;
  const posPreview = form.placeOfSupply === 'auto' ? (buyerStatePreview || defaults?.companyState || '—') : form.placeOfSupply;
  const interStatePreview = !isCash && !!defaults?.companyState && !!posPreview && posPreview !== '—' && posPreview !== defaults.companyState;

  // The bill's rate as a NUMBER: the slab chosen, or the figure typed into the
  // box beside "Other…". Everything that reads a rate goes through this —
  // CUSTOM_RATE is a dropdown token, and printing it or saving it would put the
  // word "custom" where a percentage belongs.
  const billGst = form.gstRate === CUSTOM_RATE ? (Number(form.customRate) || 0) : (Number(form.gstRate) || 0);

  // Does this bill carry GST at all? A cash bill, a composition dealer and a
  // reverse-charge supply all collect none, and the Tax column is noise on
  // every one of them.
  const taxedBill = !isCash && !isComposition && !form.reverseCharge;

  const totals = useMemo(() => {
    const noTax = isCash || isComposition || form.reverseCharge;
    const invoiceRate = billGst;
    const amounts = items.map((it) => lineGross(it));
    // Per-line charges. They are billed and taxed with the line, but sit
    // OUTSIDE the discount base — a discount is agreed on the goods, not on
    // the lorry. Mirrors priceLines() on the server exactly.
    const extras = items.map((it) => lineExtrasTotal(it));
    const extrasTotal = round2(extras.reduce((a, n) => a + n, 0));
    const subtotal = round2(amounts.reduce((a, n) => a + n, 0) + extrasTotal);
    // Each line's own discount first, then the bill discount spread over what
    // the lines come to after it — capped there so the two can't exceed the bill.
    const itemDiscs = items.map((it, i) => lineDiscount(it, amounts[i]));
    const itemDiscount = round2(itemDiscs.reduce((a, n) => a + n, 0));
    const nets = amounts.map((a, i) => round2(a - itemDiscs[i]));
    const netSubtotal = round2(amounts.reduce((a, n) => a + n, 0) - itemDiscount);
    // Where the bill discount sits relative to GST — see the switch beside the
    // Discount box. 'before' spreads it over the lines, so the tax falls with
    // it (the relief s.15(3)(a) allows); 'after' taxes the full value and takes
    // the discount off the total, so the tax does not move. A LINE's own
    // discount is always before tax: it is the price of that line.
    const beforeTax = form.discountMode === 'before';
    const billDiscount = beforeTax
      ? round2(Math.min(Math.max(0, Number(form.discount) || 0), netSubtotal))
      : round2(Math.max(0, Number(form.discount) || 0));
    const discount = round2(itemDiscount + billDiscount);
    const billShares = beforeTax
      ? allocateDiscount(nets, billDiscount, netSubtotal)
      : nets.map(() => 0);
    const shares = itemDiscs.map((d, i) => round2(d + billShares[i]));
    let tx = 0;
    // Taxable value per GST rate, so the panel can show the split on a bill
    // that mixes rates — one "GST" figure would hide which rate applied where.
    const byRate = new Map();
    items.forEach((it, i) => {
      const taxable = round2(amounts[i] - shares[i] + extras[i]);
      const r = noTax ? 0 : effectiveRate(it, invoiceRate);
      tx += (taxable * r) / 100;
      byRate.set(r, round2((byRate.get(r) || 0) + taxable));
    });
    // A charge the row says to tax is part of the value supplied, so it joins
    // the taxable value and the rate-wise split rather than being bolted onto
    // the total after tax. One that isn't taxed still goes on after it.
    const chargeAmounts = charges.map((ch) => round2(Number(ch.amount) || 0));
    const chargeRates = charges.map((ch) => (noTax ? 0 : chargeRate(ch, invoiceRate)));
    let taxedCharges = 0;
    charges.forEach((ch, i) => {
      const r = chargeRates[i];
      if (!(r > 0) || !chargeAmounts[i]) return;
      taxedCharges = round2(taxedCharges + chargeAmounts[i]);
      tx += (chargeAmounts[i] * r) / 100;
      byRate.set(r, round2((byRate.get(r) || 0) + chargeAmounts[i]));
    });
    const taxTotal = round2(tx);
    const cgst = interStatePreview ? 0 : round2(taxTotal / 2);
    const sgst = interStatePreview ? 0 : round2(taxTotal - round2(taxTotal / 2));
    const igst = interStatePreview ? taxTotal : 0;
    const taxableValue = round2(Math.max(0,
      (beforeTax ? subtotal - discount : subtotal - itemDiscount) + taxedCharges));
    const rates = [...byRate.entries()]
      .filter(([, taxable]) => taxable > 0)
      .map(([r, taxable]) => ({ rate: r, taxable, tax: round2((taxable * r) / 100) }))
      .sort((a, b) => a.rate - b.rate);
    // The after-tax discount cannot exceed what is payable, or the bill shows a
    // zero total beside a discount bigger than the invoice.
    const payable = round2(taxableValue + taxTotal);
    const appliedBill = beforeTax ? billDiscount : round2(Math.min(billDiscount, payable));
    const chargesTotal = round2(chargeAmounts.reduce((a, n) => a + n, 0));
    // Only the UNtaxed part is added here — a taxed charge is already inside
    // `payable`, and adding it twice would overstate the bill by its own value.
    const plainCharges = round2(chargesTotal - taxedCharges);
    const rawTotal = round2(Math.max(0, payable - (beforeTax ? 0 : appliedBill) + plainCharges));
    // Mirror the server's rounding so the figure on screen IS the figure that
    // gets saved. The server recomputes authoritatively; this is display only.
    const mode = defaults?.invoiceRounding || 'nearest';
    const total = round2(
      mode === 'nearest' ? Math.round(rawTotal)
        : mode === 'up' ? Math.ceil(rawTotal)
          : mode === 'down' ? Math.floor(rawTotal)
            : rawTotal
    );
    const roundOff = round2(total - rawTotal);
    const received = form.markFullyPaid ? total : round2(Number(form.amountReceived) || 0);
    const balance = round2(Math.max(0, total - Math.min(received, total)));
    return { subtotal, taxableValue, taxTotal, cgst, sgst, igst, rates, chargesTotal, taxedCharges, chargeRates, discount: round2(itemDiscount + appliedBill), itemDiscount, billDiscount: appliedBill, itemDiscs, rawTotal, roundOff, total, received, balance };
  }, [items, charges, billGst, form.discount, form.discountMode, form.markFullyPaid, form.amountReceived, isCash, isComposition, form.reverseCharge, interStatePreview, defaults]);

  // What the tax rows are LABELLED with: the rate the lines are actually taxed
  // at, not whatever the bill-level box happens to say. They disagreed when a
  // row carried its own rate, so the panel read "CGST @9%" above a 12% figure.
  const shownRate = totals.rates.length === 1 ? totals.rates[0].rate : billGst;

  // Look up the customer's advance when one is selected. Not for an edit: the
  // edit endpoint refuses any invoice that already has money against it, so
  // there is nothing an advance could be applied to.
  useEffect(() => {
    if (!party.clientId || isEdit) { setAdvance(null); setUseAdvance(false); return; }
    let cancelled = false;
    accountingApi.partyAdvance(party.clientId)
      .then((r) => {
        if (cancelled) return;
        setAdvance(r);
        // Offered, never automatic — applying a customer's advance without
        // being asked is the kind of surprise that costs trust.
        setUseAdvance(false);
      })
      .catch(() => { if (!cancelled) setAdvance(null); });
    return () => { cancelled = true; };
  }, [party.clientId, isEdit]);

  const addAttachment = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setUploading(true);
    try {
      const r = await uploadApi.upload(f);
      setAttachments((a) => [...a, r.url]);
    } catch (err) { showToast('Upload failed', 'error'); }
    finally { setUploading(false); }
  };

  const submit = async (overrideCreditLimit = false) => {
    if (!trim(party.clientName)) return showToast('Bill To — client name required', 'error');
    if (!items.some((it) => it.name.trim() && Number(it.rate) > 0)) return showToast('Add at least one item', 'error');
    setBusy(true);
    try {
      const billed = items.filter((it) => it.name.trim());
      // One rate across the whole bill is still sent as the invoice-level
      // gstRate — the server's original path, and what every existing invoice,
      // report and printed document reads. Only a bill that genuinely mixes
      // rates switches to per-line tax, where gstRate would be a lie.
      const noTaxDoc = isCash || isComposition || form.reverseCharge;
      // The rate SENT comes from the lines, never straight from the dropdown.
      // Setting every row to 12% while the bill-level box still reads 18% used
      // to save 18%: the screen showed one figure and the invoice kept another,
      // and an edit that changed only the rate appeared to do nothing at all.
      const billRate = billGst;
      const lineRates = new Set(billed.map((it) => effectiveRate(it, billGst)));
      const mixed = !noTaxDoc && lineRates.size > 1;
      const agreedRate = lineRates.size === 1 ? [...lineRates][0] : (Number(billRate) || 0);
      const body = {
        type,
        // Snapshotted on the document, so a reprint draws it the way it was
        // sent rather than the way today's default would draw it.
        ...(gstIsOptional(type) ? { nonGst: !!nonGst } : {}),
        // Only a quotation has a shelf life. The server defaults to 7 days.
        ...(type === 'quotation' && validDays ? { validDays: Number(validDays) } : {}),
        attachKyc,
        showQuantity: form.showQuantity,
        // Raised FROM an earlier document — a quotation, a proforma, or goods
        // already sent on a challan. The create route uses this to close that
        // document in the same request, so there is no window where the bill
        // exists and the offer still looks open.
        //
        // This used to carry `quotationId` alone, which meant a proforma
        // converted to a tax invoice never closed the proforma: the server
        // reads `proformaId` and the form never sent it. Listing the links
        // keeps a new kind from being forgotten the same way.
        ...(!isEdit && prefill
          ? ['quotation', 'proforma', 'challan'].reduce((acc, k) => (
            prefill[`${k}Id`]
              ? { ...acc, [`${k}Id`]: prefill[`${k}Id`], [`${k}No`]: prefill[`${k}No`] }
              : acc
          ), {})
          : {}),
        // Set only after the user confirms the credit-limit warning below.
        overrideCreditLimit: overrideCreditLimit || undefined,
        clientId: party.clientId, clientName: trim(party.clientName),
        clientPhone: trim(party.clientPhone), clientAddress: trim(party.clientAddress),
        gstNo: trim(party.gstNo), clientPan: trim(party.clientPan),
        // Omit when shipping to the billing address — the server then mirrors
        // Bill To into Ship To rather than storing a blank block.
        shipToName: party.shipDifferent ? trim(party.shipToName) : undefined,
        shipToAddress: party.shipDifferent ? trim(party.shipToAddress) : undefined,
        companyLogo: tenantLogo || undefined,
        jobId: job?.id, jobNo: form.jobNo, // server stamps job.billNumber when jobId is set
        date: form.date,
        ewayBillNo: form.ewayBillNo, vehicleNo: form.vehicleNo, poNumber: form.poNumber, approvedBy: form.approvedBy,
        eventType: form.eventType, salesPerson: form.salesPerson, deliveryType: form.deliveryType,
        branchId: form.branchId || undefined,
        invoicePrefix: form.invoicePrefix,
        // On a NEW invoice, only send it when the user actually changed it;
        // otherwise let the server allocate the next number. On an EDIT it is
        // always sent — the server compares it with the number on file and
        // renumbers only if it differs (and only for a role allowed to).
        invoiceNumber: isEdit || form.invoiceNumber !== prefilledNumber ? form.invoiceNumber : undefined,
        paymentTermDays: form.paymentTermDays, dueDate: form.dueDate,
        placeOfSupply: form.placeOfSupply,
        gstRate: mixed ? undefined : (noTaxDoc ? 0 : agreedRate),
        reverseCharge: !!form.reverseCharge,
        // Bill-level only; each line carries its own below. The server adds the
        // two up into the invoice's total `discount`.
        discount: totals.billDiscount,
        additionalCharges: charges
          .filter((ch) => Number(ch.amount))
          .map((ch) => ({
            label: ch.label.trim() || 'Charge',
            amount: Number(ch.amount),
            // Resolved to a number here: BILL_RATE and the "Other…" token are
            // the dropdown's business, not the invoice's. 0 = billed without GST.
            taxRate: noTaxDoc ? 0 : chargeRate(ch, billRate),
          })),
        discountMode: form.discountMode,
        markFullyPaid: form.markFullyPaid,
        applyAdvance: useAdvance || undefined,
        amountReceived: form.markFullyPaid ? undefined : Number(form.amountReceived) || 0,
        paymentMode: form.paymentMode,
        bankAccountId: form.bankAccountId || undefined,
        sendPaymentLink: form.sendPaymentLink,
        notes: form.notes, terms: form.terms, attachments,
        tdsRate: Number(form.tdsRate) || 0,
        tdsAmount: form.tdsAmount !== '' ? round2(Number(form.tdsAmount) || 0) : (Number(form.tdsRate) > 0 ? round2((totals.taxableValue * Number(form.tdsRate)) / 100) : 0),
        tdsSection: form.tdsSection || null,
        items: billed.map((it) => ({
          name: it.name, hsn: it.hsn, qty: Number(it.qty), rate: Number(it.rate),
          unit: it.unit || null, description: it.description || null,
          taxRate: effectiveRate(it, billGst), itemId: it.itemId || null,
          // Blank rows are the ones somebody opened and thought better of.
          extras: (it.extras || [])
            .filter((x) => (x.label || '').trim() || (x.value || '').trim() || Number(x.amount) > 0)
            .map((x) => ({ label: x.label || '', value: x.value || '', amount: Number(x.amount) || 0 })),
          ...(Number(it.discountValue) > 0
            ? { discountType: it.discountType === 'amount' ? 'amount' : 'percent', discountValue: Number(it.discountValue) }
            : {}),
          // The job itself. The server derives the area from L × W × Qty when
          // both sides are present, or trusts the manually entered `area`.
          jobCategory: (it.jobCategory || '').trim() || null,
          length: Number(it.length) > 0 ? Number(it.length) : null,
          width: Number(it.width) > 0 ? Number(it.width) : null,
          area: !(Number(it.length) > 0 && Number(it.width) > 0) && Number(it.area) > 0 ? Number(it.area) : null,
          weight: Number(it.weight) > 0 ? Number(it.weight) : null,
          rateOn: it.rateOn === 'area' && lineArea(it) > 0 ? 'area' : 'qty',
        })),
      };
      if (isReturnOrCredit) {
        if (!returnInvoiceId) {
          showToast(`Please select the original ${isPurchaseSide ? 'Purchase Invoice / Bill' : 'Sales Invoice / Bill'}`, 'error');
          setBusy(false);
          return;
        }
        const itemsPayload = billed.map((it) => ({
          name: it.name,
          hsn: it.hsn,
          qty: Number(it.qty),
          rate: Number(it.rate),
          unit: it.unit || null,
          taxRate: effectiveRate(it, billGst),
          itemId: it.itemId || null,
          condition: it.condition || 'good',
          // Without its size, work sold by area would be credited by the piece.
          jobCategory: (it.jobCategory || '').trim() || null,
          length: Number(it.length) > 0 ? Number(it.length) : null,
          width: Number(it.width) > 0 ? Number(it.width) : null,
          area: lineArea(it) || null,
          weight: Number(it.weight) > 0 ? Number(it.weight) : null,
          rateOn: it.rateOn === 'area' && lineArea(it) > 0 ? 'area' : 'qty',
        }));
        const extraSum = round2(charges.reduce((s, ch) => s + (Number(ch.amount) || 0), 0));
        if (isPurchaseReturn) {
          const payload = {
            purchaseId: returnInvoiceId,
            nonGst: !!nonGst,
            status: isEdit ? (invoice.status || 'confirmed') : 'confirmed',
            items: itemsPayload,
            additionalCharges: extraSum,
            total: totals.total,
            referenceNo: form.poNumber || null,
            reason: form.notes || 'Purchase Return',
            notes: form.notes || null,
            date: form.date,
          };
          const pr = isEdit && invoice?.id
            ? await accountingApi.updatePurchaseReturn(invoice.id, payload)
            : await accountingApi.purchaseReturn(payload);
          showToast(`${pr.returnNo || 'Purchase Return'} ${isEdit ? 'updated' : 'created'}`, 'success');
          onCreated?.(pr);
          onClose();
          return;
        }
        if (isDebitNote) {
          const payload = {
            ...(isPurchaseSide ? { purchaseId: returnInvoiceId } : { invoiceId: returnInvoiceId }),
            nonGst: !!nonGst,
            items: itemsPayload,
            total: totals.total,
            referenceNo: form.poNumber || null,
            reason: form.notes || 'Debit Note',
            notes: form.notes || null,
            date: form.date,
          };
          const dn = isEdit && invoice?.id
            ? await accountingApi.updateDebitNote(invoice.id, payload)
            : await accountingApi.debitNote(payload);
          showToast(`${dn.debitNo || 'Debit Note'} ${isEdit ? 'updated' : 'created'}`, 'success');
          onCreated?.(dn);
          onClose();
          return;
        }
        const payload = {
          invoiceId: returnInvoiceId,
          kind: isSalesReturn ? 'sales_return' : 'credit_note',
          nonGst: !!nonGst,
          status: isEdit ? (invoice.status || 'confirmed') : 'confirmed',
          items: itemsPayload,
          additionalCharges: extraSum,
          total: totals.total,
          referenceNo: form.poNumber || null,
          reason: form.notes || (isSalesReturn ? 'Sales Return' : 'Credit Note'),
          notes: form.notes || null,
          date: form.date,
        };
        const sr = isEdit && invoice?.id
          ? await accountingApi.updateCreditNote(invoice.id, payload)
          : await accountingApi.creditNote(payload);
        showToast(`${sr.creditNo || (isSalesReturn ? 'Sales Return' : 'Credit Note')} ${isEdit ? 'updated' : 'created'}`, 'success');
        onCreated?.(sr);
        onClose();
        return;
      }

      const inv = isEdit
        ? await accountingApi.updateInvoice(invoice.id, body)
        : await accountingApi.createInvoice(body);
      // An HSN typed here against a catalog item that hasn't got one is worth
      // keeping: the next bill then fills it in by itself. Only ever FILLS a
      // blank — it never overwrites the HSN already recorded on the item, which
      // would let a typo on one bill rewrite the item for everyone.
      await backfillItemHsn(billed, catalog);
      showToast(
        `${inv.invoiceNo} ${isEdit ? 'updated' : 'created'}`
        + (inv.advanceApplied > 0 ? ` · ${inr(inv.advanceApplied)} advance applied` : ''),
        'success'
      );
      // The number asked for was already in use, so a free one was issued.
      // Saying nothing would leave someone looking for an invoice number that
      // does not exist.
      if (inv.requestedInvoiceNo && inv.requestedInvoiceNo !== inv.invoiceNo) {
        showToast(`${inv.requestedInvoiceNo} was already used — issued as ${inv.invoiceNo}`, 'error');
      }
      onCreated?.(inv);
      onClose();
    } catch (e) {
      // The server refuses an invoice that would push the customer past their
      // credit limit. That's a business decision, not an error — surface the
      // numbers and let an authorised user proceed deliberately.
      if (e?.response?.status === 409 && e.response.data?.code === 'CREDIT_LIMIT_EXCEEDED') {
        setCreditWarning(e.response.data);
      } else {
        showToast(describeError(e, t('failed')), 'error');
      }
    }
    finally { setBusy(false); }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}>
      {/* Leave room for the full-width item grid on desktop. */}
      <div className="card" style={{ maxWidth: FORM_MODAL_WIDTH, width: '100%', maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', padding: 20, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.35)' }}>
        <div className="flex items-center justify-between form-head-sticky">
          <h3 style={{ margin: 0 }}>
            {isEdit
              ? `${isSalesReturn ? 'Edit Sales Return' : isPurchaseReturn ? 'Edit Purchase Return' : isCreditNote ? 'Edit Credit Note' : isDebitNote ? 'Edit Debit Note' : 'Edit Invoice'} ${invoice.invoiceNo || ''}`
              : (isSalesReturn ? '↩ Create Sales Return' : isPurchaseReturn ? '↩ Create Purchase Return' : isCreditNote ? '📝 Create Credit Note' : isDebitNote ? '📝 Create Debit Note' : 'Create Sales Invoice')}
          </h3>
          <div className="flex gap-2">
            <button className="btn btn-ghost" onClick={onClose} disabled={busy}>{t('cancel')}</button>
            {/* Must be wrapped: passing `submit` directly hands the click event
                in as overrideCreditLimit, which is truthy. */}
            <button className="btn btn-primary" onClick={() => submit(false)} disabled={busy}>
              {busy ? '…' : (isEdit ? 'Save changes' : 'Save')}
            </button>
          </div>
        </div>

        {isEdit && (
          <div style={{ marginBottom: 12, padding: '9px 12px', borderRadius: 8, background: 'var(--amber-light)', color: 'var(--amber, #B45309)', fontSize: 12.5 }}>
            ⚠ Saving replaces this invoice's ledger entry and re-applies its stock
            deduction. The invoice number stays the same and the previous version is
            kept in its revision history.
            {Array.isArray(invoice.revisions) && invoice.revisions.length > 0
              && ` Edited ${invoice.revisions.length} time${invoice.revisions.length > 1 ? 's' : ''} already.`}
          </div>
        )}

        {isReturnOrCredit && (
          <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 8, background: 'var(--surface2, #f8fafc)', border: '1px solid var(--border)', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              {isPurchaseSide ? 'Original Purchase Invoice / Bill *:' : 'Original Sales Invoice / Bill *:'}
            </div>
            <select
              className="input"
              style={{ flex: '1 1 320px', maxWidth: 520 }}
              value={returnInvoiceId}
              onChange={(e) => pickSourceInvoice(e.target.value)}
            >
              <option value="">
                {isPurchaseSide ? '— Select Original Purchase Bill to auto-fill supplier & items —' : '— Select Original Invoice to auto-fill party & items —'}
              </option>
              {(party.clientId
                ? [...sourceInvoices.filter((i) => (isPurchaseSide ? i.vendorId : i.clientId) === party.clientId), ...sourceInvoices.filter((i) => (isPurchaseSide ? i.vendorId : i.clientId) !== party.clientId)]
                : sourceInvoices
              ).map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {isPurchaseSide
                    ? `${inv.purchaseNo || inv.poNo || inv.id} — ${inv.vendorName || 'Supplier'} (${inr(inv.total)}) · ${inv.date}`
                    : `${inv.invoiceNo} — ${inv.clientName} (${inr(inv.total)}) · ${inv.date}`}
                </option>
              ))}
            </select>
            <div className="flex" style={{ gap: 4, alignItems: 'center' }}>
              <button
                type="button"
                className={`btn btn-xs ${!nonGst ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setNonGst(false)}
              >
                GST Bill
              </button>
              <button
                type="button"
                className={`btn btn-xs ${nonGst ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setNonGst(true)}
              >
                Non-GST Bill
              </button>
            </div>
          </div>
        )}

        <div className="invoice-form-pair">
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', marginBottom: 6 }}>
              {isPurchaseSide ? 'Supplier Name' : isReturnOrCredit ? 'Party Name' : 'Bill To'}
            </div>
            {party.clientName && !typingParty ? (
              <div className="card" style={{ background: 'var(--surface2)', marginBottom: 8, padding: 12 }}>
                <div className="flex items-center justify-between">
                  <b>{party.clientName}</b>
                  <button className="btn btn-ghost btn-xs" onClick={() => setParty({ ...EMPTY_PARTY })}>Change</button>
                </div>
                {type !== 'quotation' && party.clientPhone && <div style={{ fontSize: 12.5, color: 'var(--text2)' }}>📞 {party.clientPhone}</div>}
                {type !== 'quotation' && party.clientAddress && <div style={{ fontSize: 12.5, color: 'var(--text2)' }}>📍 {party.clientAddress}</div>}
                {isCash && party.gstNo && <div style={{ fontSize: 12, color: 'var(--text3)' }}>GSTIN: {party.gstNo}</div>}
              </div>
            ) : null}
            <div style={{ position: 'relative', marginBottom: 10 }}>
              <input className="input" placeholder="Search party by name or number" value={clientQ} onChange={(e) => setClientQ(e.target.value)} />
              {clientMatches.length > 0 && (
                <div className="card" style={{ position: 'absolute', zIndex: 5, left: 0, right: 0, top: '100%', marginTop: 2, padding: 0, maxHeight: 180, overflow: 'auto' }}>
                  {clientMatches.map((c) => (
                    <div key={c.id} onClick={() => pickClient(c)} style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid var(--border)' }}>
                      <div style={{ fontSize: 13 }}><b>{c.name || '—'}</b> <span style={{ color: 'var(--text3)' }}>{c.phone || ''}</span></div>
                      {c.address && <div style={{ fontSize: 11, color: 'var(--text3)' }}>{c.address}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
            {(!party.clientName || typingParty) && (
              <div className="flex gap-2" style={{ marginBottom: 10 }}>
                <input className="input" style={{ flex: 1 }} placeholder="Or type a new party name" value={party.clientName} onChange={(e) => { setTypingParty(true); setP('clientName', e.target.value); }} />
                {type !== 'quotation' && <input className="input" style={{ flex: 1 }} placeholder="Mobile" value={party.clientPhone} onChange={(e) => setP('clientPhone', e.target.value)} />}
              </div>
            )}
            {type === 'quotation' && (
              <div className="flex gap-2">
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Phone No.</label>
                  <input className="input" data-testid="quote-phone" type="tel" value={party.clientPhone} onChange={(e) => setP('clientPhone', e.target.value)} />
                </div>
                <div className="form-group" style={{ flex: 2 }}>
                  <label>Address</label>
                  <textarea className="input" data-testid="quote-address" rows={2} value={party.clientAddress} onChange={(e) => setP('clientAddress', e.target.value)} />
                </div>
              </div>
            )}

            {/* Filled from the party when it is saved there, typed here when it
                is not. A bill without GST has no use for it. */}
            {!isCash && (
              <div className="form-group">
                <label htmlFor="bill-gstin">{isPurchaseSide ? 'Supplier GST No. (GSTIN)' : 'Party GST No. (GSTIN)'}</label>
                <input
                  id="bill-gstin"
                  className="input"
                  maxLength={15}
                  placeholder="27AAACU8310N1Z5"
                  value={party.gstNo}
                  onChange={(e) => setP('gstNo', e.target.value.toUpperCase().replace(/\s/g, ''))}
                />
                {party.gstNo && !GSTIN_RE.test(party.gstNo) && (
                  <div role="alert" style={{ fontSize: 11, color: 'var(--red)', marginTop: 4 }}>This GST number is not complete or not correct.</div>
                )}
              </div>
            )}
            <div className="flex gap-2">
              <div className="form-group" style={{ flex: 1 }}>
                <label>Client PAN</label>
                <input className="input" placeholder="AAACU8310N" value={party.clientPan} onChange={(e) => setP('clientPan', e.target.value.toUpperCase())} />
              </div>
              <div className="form-group" style={{ flex: 2 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={party.shipDifferent} onChange={(e) => setP('shipDifferent', e.target.checked)} />
                  Ship to a different address
                </label>
                {!party.shipDifferent && (
                  <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>Ship To will match Bill To.</div>
                )}
              </div>
            </div>
            {party.shipDifferent && (
              <>
              {party.shipOptions.length > 0 && (
                <div className="form-group">
                  <label>Deliver to</label>
                  <select
                    className="input"
                    data-testid="ship-addr-pick"
                    value={party.shipOptions.findIndex((a) => a.address === party.shipToAddress)}
                    onChange={(e) => {
                      const a = party.shipOptions[Number(e.target.value)];
                      if (!a) return;
                      setParty((p) => ({
                        ...p, shipToAddress: a.address, shipToName: a.contactName || p.shipToName,
                      }));
                    }}
                  >
                    {/* Only shown while the typed address matches none of them —
                        so a hand-edited address is not silently relabelled. */}
                    {party.shipOptions.every((a) => a.address !== party.shipToAddress) && (
                      <option value={-1}>Typed below</option>
                    )}
                    {party.shipOptions.map((a, i) => (
                      <option key={a.id || i} value={i}>
                        {a.label || `Address ${i + 1}`}{a.isDefault ? ' (default)' : ''} — {String(a.address).replace(/\s+/g, ' ').slice(0, 60)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex gap-2">
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Ship To — name</label>
                  <input className="input" data-testid="ship-to-name" value={party.shipToName} onChange={(e) => setP('shipToName', e.target.value)} />
                </div>
                <div className="form-group" style={{ flex: 2 }}>
                  <label>Ship To — address</label>
                  <input className="input" data-testid="ship-to-address" value={party.shipToAddress} onChange={(e) => setP('shipToAddress', e.target.value)} />
                </div>
              </div>
              </>
            )}

            <div className="flex gap-2">
              <div className="form-group" style={{ flex: 1 }}><label>E-way Bill No.</label><input className="input" value={form.ewayBillNo} onChange={(e) => setF('ewayBillNo', e.target.value)} /></div>
              <div className="form-group" style={{ flex: 1 }}><label>Vehicle No.</label><input className="input" value={form.vehicleNo} onChange={(e) => setF('vehicleNo', e.target.value)} /></div>
              <div className="form-group" style={{ flex: 1 }}><label>PO Number</label><input className="input" value={form.poNumber} onChange={(e) => setF('poNumber', e.target.value)} /></div>
              <div className="form-group" style={{ flex: 1 }}><label>Approved By</label><input className="input" value={form.approvedBy} onChange={(e) => setF('approvedBy', e.target.value)} /></div>
            </div>
            <div className="flex gap-2">
              <div className="form-group" style={{ flex: 1 }}><label>Event Type</label><input className="input" value={form.eventType} onChange={(e) => setF('eventType', e.target.value)} /></div>
              <div className="form-group" style={{ flex: 1 }}><label>Sales Person</label><input className="input" value={form.salesPerson} onChange={(e) => setF('salesPerson', e.target.value)} /></div>
              <div className="form-group" style={{ flex: 1 }}><label>Delivery Type</label><input className="input" value={form.deliveryType} onChange={(e) => setF('deliveryType', e.target.value)} /></div>
              <div className="form-group" style={{ flex: 1 }}><label>Branch</label><BranchSelect value={form.branchId} onChange={(v) => setF('branchId', v)} /></div>
            </div>
          </div>
          <div>
            <div className="flex gap-2">
              <div className="form-group" style={{ flex: 1 }}>
                <label>{(isSalesReturn || isPurchaseReturn) ? 'Return Prefix' : isCreditNote ? 'Credit Note Prefix' : isDebitNote ? 'Debit Note Prefix' : 'Invoice Prefix'}</label>
                <input className="input" data-testid="invoice-prefix" value={form.invoicePrefix} disabled={numberLocked}
                  onChange={(e) => setF('invoicePrefix', e.target.value)} />
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label>{(isSalesReturn || isPurchaseReturn) ? 'Return Number' : isCreditNote ? 'Credit Note Number' : isDebitNote ? 'Debit Note Number' : 'Invoice Number'}</label>
                <input className="input" data-testid="invoice-number" value={form.invoiceNumber} disabled={numberLocked}
                  onChange={(e) => setF('invoiceNumber', e.target.value)} />
              </div>
            </div>
            {numberLocked && (
              <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: -6, marginBottom: 8 }} data-testid="number-locked">
                A GST invoice keeps its number for life — cancel this one and raise another to change it.
              </div>
            )}
            {/* Editable, but not casually: the number is the document's identity
                in the GST series, and anything already issued to the customer
                quotes the old one. */}
            {isEdit && canRenumber && (
              <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: -6, marginBottom: 8 }} data-testid="number-editable">
                Changing this renumbers the bill. Only do it for a number typed wrong — a bill the customer already
                has should be cancelled and raised again.
              </div>
            )}
            <div className="form-group">
              <label>Sales Invoice Date</label>
              <input className="input" type="date" value={form.date} onChange={(e) => setF('date', e.target.value)} />
            </div>
            <div className="flex gap-2">
              <div className="form-group" style={{ flex: 1 }}><label>Payment Terms (days)</label><input className="input" type="number" min="0" value={form.paymentTermDays} onChange={(e) => setPaymentDays(e.target.value)} /></div>
              <div className="form-group" style={{ flex: 1 }}><label>Due Date</label><input className="input" type="date" value={form.dueDate} onChange={(e) => setF('dueDate', e.target.value)} /></div>
            </div>
            {/* How long the quoted price stands. Shown only for a quotation,
                because nothing else expires. */}
            {isChallan && (
              <div className="form-group" data-testid="challan-note" style={{
                fontSize: 12, color: 'var(--text2)', background: 'var(--surface2)',
                borderRadius: 6, padding: '8px 10px',
              }}>
                Goods go out on this challan. Nothing is owed until you raise the
                bill from it — the challan stays out of the ledger and the GST returns.
              </div>
            )}
            {isQuote && (
              <div className="form-group">
                <label>Valid for (days)</label>
                <input className="input" type="number" min="1" max="365" style={{ maxWidth: 140 }}
                  data-testid="quote-valid-days"
                  value={validDays} onChange={(e) => setValidDays(e.target.value)} />
                <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 3 }}>
                  After this the quote shows as expired. It can still be accepted.
                </div>
              </div>
            )}
            <div className="form-group">
              <label>Document Type</label>
              <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
                {DOC_TYPES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </div>
            {/* Answered on the way in, and changeable here — somebody who
                picks wrong should not have to throw the form away. */}
            {gstIsOptional(type) && (
              <div className="form-group">
                <label>GST</label>
                <select className="input" data-testid="quote-gst-mode"
                  value={nonGst ? 'none' : 'gst'}
                  onChange={(e) => setNonGst(e.target.value === 'none')}>
                  <option value="gst">{t('gstQuote')}</option>
                  <option value="none">{t('flatQuote')}</option>
                </select>
              </div>
            )}
            {!isCash && (
              <div className="form-group">
                <label>Place of Supply</label>
                <select className="input" value={form.placeOfSupply} onChange={(e) => setF('placeOfSupply', e.target.value)}>
                  <option value="auto">Auto (from GSTIN){buyerStatePreview ? ` — ${buyerStatePreview}` : ''}</option>
                  {(defaults?.states || []).map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
                </select>
                <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 3 }}>Override if supply location is different from buyer state</div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between" style={{ gap: 8, flexWrap: 'wrap', margin: '10px 0 6px' }}>
          <div id="invoice-form-items-title" style={{ fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase' }}>Items / Services</div>
          <label className="flex items-center gap-2" style={{ fontSize: 12.5 }}>
            <input type="checkbox" checked={form.showQuantity} onChange={(e) => setF('showQuantity', e.target.checked)} />
            Show quantity on bill
          </label>
        </div>
        {!form.showQuantity && ((!isCash && type === 'invoice' && !isComposition) || isChallan) && (
          <p className="text-sm" style={{ color: 'var(--text2)', margin: '0 0 6px' }}>
            Keep quantity visible on GST tax invoices for goods and on delivery challans for goods transport.
          </p>
        )}
        <div className="invoice-form-item-scroll" role="region" aria-labelledby="invoice-form-items-title" tabIndex={0}>
            <table className={`line-table invoice-form-item-table${taxedBill ? ' invoice-form-item-table-gst' : ''}`}>
              <colgroup>
                <col style={{ width: 38 }} />
                <col style={{ width: 110 }} />
                <col />
                <col style={{ width: 52 }} />
                <col style={{ width: 52 }} />
                <col style={{ width: 55 }} />
                <col style={{ width: 72 }} />
                <col style={{ width: 70 }} />
                <col style={{ width: 83 }} />
                <col style={{ width: 75 }} />
                <col style={{ width: 84 }} />
                <col style={{ width: 103 }} />
                {taxedBill && <col style={{ width: 64 }} />}
                {taxedBill && <col style={{ width: 73 }} />}
                {taxedBill && <col style={{ width: 85 }} />}
                <col style={{ width: 51 }} />
              </colgroup>
              <thead>
                <tr>
                  <th className="lt-c">Sr No.</th>
                  <th>Job Category</th>
                  <th>Particular</th>
                  <th className="lt-r">Length</th>
                  <th className="lt-r">Width</th>
                  <th className="lt-r">Qty</th>
                  <th className="lt-r">Area</th>
                  <th>Unit</th>
                  <th>HSN Code</th>
                  <th className="lt-r">Rate</th>
                  <th className="lt-r">Amount</th>
                  <th>Discount ₹/%</th>
                  {taxedBill && <th className="lt-r">GST</th>}
                  {taxedBill && <th className="lt-r">Tax Amt</th>}
                  {taxedBill && <th className="lt-r">G Total</th>}
                  <th />
                </tr>
              </thead>
              {items.map((it, i) => {
              const gross = lineGross(it);
              const itemDisc = lineDiscount(it, gross);
              const lineExtras = lineExtrasTotal(it);
              const amount = round2(gross - itemDisc);
              const q = (it.name || '').trim().toLowerCase();
              const exactMatch = catalog.some((c) => c.name === it.name);
              const itemMatches = (q.length < 1 || exactMatch)
                ? []
                : catalog.filter((p) => (p.name || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q)).slice(0, 8);
              const picked = it.itemId ? catalog.find((c) => c.id === it.itemId) : null;
              // Items carrying this HSN, offered while the line is still
              // unlinked and no name has been typed to search by instead.
              const hsnQ = String(it.hsn || '').trim();
              const hsnMatches = (!it.itemId && hsnQ.length >= 2 && q.length < 1)
                ? catalog.filter((p2) => String(p2.hsn || '').trim().startsWith(hsnQ)).slice(0, 8)
                : [];
              // Worth offering only when there is a name, it is not already a
              // catalog line, and nothing in the catalog already has that name.
              const canCreate = q.length >= 2 && !it.itemId && !exactMatch
                && !catalog.some((c) => String(c.name || '').trim().toLowerCase() === q);
              const trackable = picked && picked.trackStock !== 'no' && picked.type !== 'service';
              const overStock = trackable && picked.stock != null && (Number(it.qty) || 0) > Number(picked.stock);
              const lineTax = round2((round2(amount + lineExtras) * effectiveRate(it, billGst)) / 100);
              return (
                <tbody key={i}>
                <tr>
                  <td className="lt-c lt-muted" style={{ paddingTop: 10 }}>{i + 1}</td>
                  <td>
                    <JobCategorySelect testId="line-category"
                      value={it.jobCategory} onChange={(v) => setItem(i, 'jobCategory', v)} />
                  </td>
                  <td>
                    <div className="lt-pop">
                      <input className="input" placeholder="Item" value={it.name} onChange={(e) => setItem(i, 'name', e.target.value)} />
                      {(itemMatches.length > 0 || canCreate) && (
                        <div className="card" style={{ position: 'absolute', zIndex: 5, left: 0, right: 0, top: '100%', marginTop: 2, padding: 0, maxHeight: 200, overflow: 'auto' }}>
                          {itemMatches.map((p) => (
                            <div key={p.id} onClick={() => pickCatalogItem(i, p)} style={{ padding: '7px 9px', cursor: 'pointer', borderBottom: '1px solid var(--border)', fontSize: 12.5 }}>
                              <b>{p.name}</b>
                              {p.sku ? <span style={{ color: 'var(--text3)', marginLeft: 6 }}>{p.sku}</span> : null}
                              <span style={{ float: 'right', color: 'var(--text2)' }}>
                                {p.trackStock !== 'no' && p.type !== 'service' && p.stock != null ? `stock ${Number(p.stock)}${p.unit ? ' ' + p.unit : ''}` : ''}
                                {p.price ? ` · ₹${Number(p.price).toLocaleString('en-IN')}` : ''}
                              </span>
                            </div>
                          ))}
                          {/* Offered, never automatic. Creating an item behind
                              someone's back would fill the catalog with typos,
                              and a typo with an opening stock figure attached is
                              worse than loose text. */}
                          {canCreate && (
                            <div
                              onClick={() => setNewItemFor(i)}
                              style={{ padding: '8px 9px', cursor: 'pointer', fontSize: 12.5, color: 'var(--primary, #2563EB)', fontWeight: 600, background: 'var(--surface2)' }}
                            >
                              + Add &ldquo;{it.name.trim()}&rdquo; to your items
                              <span style={{ display: 'block', fontWeight: 400, fontSize: 11, color: 'var(--text3)' }}>
                                so its stock is counted on every bill
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    {/* Printed under the item name on the bill, so it is typed
                        under the item name here. */}
                    <input
                      className="input" style={{ fontSize: 11.5 }}
                      placeholder="Description (optional)" aria-label="Description (optional) — printed under the item name"
                      value={it.description}
                      onChange={(e) => setItem(i, 'description', e.target.value)}
                    />
                    {picked && (
                      <div className="lt-muted" style={{ color: overStock ? 'var(--red, #DC2626)' : undefined, padding: '0 6px' }}>
                        {trackable ? `stock ${Number(picked.stock)}${picked.unit ? ' ' + picked.unit : ''}` : 'service / no stock tracking'}
                        {overStock ? ' — qty exceeds available stock' : ''}
                      </div>
                    )}
                    {/* Says the quiet part out loud: this line bills fine but
                        moves no stock, which is exactly the case that leaves a
                        stock report claiming goods that were sold months ago. */}
                    {!picked && canCreate && (
                      <div className="lt-muted" style={{ color: 'var(--amber, #B45309)', padding: '0 6px' }}>
                        not in your items — stock won&apos;t be counted for this line
                      </div>
                    )}
                    <div className="invoice-form-item-extras">
                      {(it.extras || []).map((field, k) => (
                        <div className="invoice-form-item-extra" key={k}>
                          <input className="input" placeholder="e.g. Transport" aria-label="Field name"
                            data-testid="line-extra-label" list={`xf${i}`}
                            value={field.label} onChange={(e) => setExtra(i, k, 'label', e.target.value)} />
                          <input className="input input-num" type="number" min="0" step="0.01"
                            placeholder="₹0.00" aria-label="Amount added to this line before GST"
                            title="This amount is added to the line and is excluded from the line discount"
                            data-testid="line-extra-amount" autoFocus={!!field.label && !field.amount}
                            value={field.amount} onChange={(e) => setExtra(i, k, 'amount', e.target.value)} />
                          <button type="button" className="btn btn-ghost btn-xs" aria-label="Remove this field"
                            title="Remove this field" onClick={() => removeExtra(i, k)}>×</button>
                          <input className="input invoice-form-item-extra-note" placeholder="Note (optional)"
                            data-testid="line-extra-value"
                            value={field.value} onChange={(e) => setExtra(i, k, 'value', e.target.value)} />
                        </div>
                      ))}
                      <datalist id={`xf${i}`}>
                        {EXTRA_PRESETS.map((preset) => <option key={preset} value={preset} />)}
                      </datalist>
                      <button type="button" className="btn btn-ghost btn-xs invoice-form-add-extra"
                        data-testid="line-extra-add" onClick={() => addExtra(i)}>
                        + Transport / Installation / other field
                      </button>
                    </div>
                  </td>
                  {/* The size the job was quoted at, a column each as the job
                      sheet has them. Nothing converts between units, so
                      8 × 5 inches stays 40 of them. */}
                  <td>
                    <input className="input input-num" data-testid="line-length" type="number" min="0" step="any"
                      placeholder="L" title="Length, in this line's unit"
                      value={it.length} onChange={(e) => setItem(i, 'length', e.target.value)} />
                  </td>
                  <td>
                    <input className="input input-num" data-testid="line-width" type="number" min="0" step="any"
                      placeholder="W" title="Width, in this line's unit — this is what the area is taken from"
                      value={it.width} onChange={(e) => setItem(i, 'width', e.target.value)} />
                  </td>
                  <td>
                    <input className="input input-num" placeholder="Qty" type="number" value={it.qty} onChange={(e) => setItem(i, 'qty', e.target.value)} />
                  </td>
                  {/* Derived from Length × Width × Qty when both sides are
                      known; directly editable when you know the total area
                      without Length and Width. */}
                  <td>
                    <input
                      className="input input-num"
                      data-testid="line-area"
                      type="number"
                      min="0"
                      step="any"
                      placeholder="Area"
                      title={
                        Number(it.length) > 0 && Number(it.width) > 0
                          ? 'Auto-calculated from Length × Width × Qty — edit to override manually'
                          : 'Enter total area directly if Length and Width are not known'
                      }
                      value={
                        Number(it.length) > 0 && Number(it.width) > 0
                          ? String(lineArea(it))
                          : (it.area ?? '')
                      }
                      onChange={(e) => setItem(i, 'area', e.target.value)}
                    />
                  </td>
                  <td>
                    <UnitSelect testId="line-unit" value={it.unit} onChange={(v) => setItem(i, 'unit', v)} />
                  </td>
                  {/* HSN is a way IN to the catalog, not just a field to fill:
                      people work from a rate chart and know the code before the
                      name. Typing one that belongs to an item offers it. */}
                  <td>
                    <div className="lt-pop">
                      <input className="input" placeholder="HSN/SAC" value={it.hsn}
                        onChange={(e) => setItem(i, 'hsn', e.target.value)} />
                      {hsnMatches.length > 0 && (
                        <div className="card" data-testid="hsn-matches" style={{ position: 'absolute', zIndex: 5, right: 0, minWidth: 220, top: '100%', marginTop: 2, padding: 0, maxHeight: 200, overflow: 'auto' }}>
                          {hsnMatches.map((pr) => (
                            <div key={pr.id} onClick={() => pickCatalogItem(i, pr)}
                              style={{ padding: '7px 9px', cursor: 'pointer', borderBottom: '1px solid var(--border)', fontSize: 12.5 }}>
                              <b>{pr.name}</b>
                              <span style={{ float: 'right', color: 'var(--text2)' }}>{pr.hsn}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </td>
                  <td>
                    <input className="input input-num" placeholder="Price" type="number" value={it.rate} onChange={(e) => setItem(i, 'rate', e.target.value)} />
                    {/* Which figure the rate multiplies. Offered only once
                        there IS an area, because "× Area" against no area
                        would price the line at zero. */}
                    <select
                      className="input" data-testid="line-rate-on" style={{ fontSize: 11 }}
                      title="Is the price per piece, or per unit of area?"
                      disabled={lineArea(it) <= 0}
                      value={it.rateOn === 'area' && lineArea(it) > 0 ? 'area' : 'qty'}
                      onChange={(e) => setItem(i, 'rateOn', e.target.value)}
                    >
                      <option value="qty">× Qty</option>
                      <option value="area">× Area</option>
                    </select>
                  </td>
                  {/* The goods alone, before this line's discount and
                      charges; what those bring it to is written beneath. */}
                  <td className="lt-amt" data-testid="line-amount">
                    <LineAmount item={it} onAmount={(v) => setLineAmount(i, v)} />
                    {(lineExtras > 0 || itemDisc > 0) && (
                      <span style={{ display: 'block', paddingTop: 2 }}>{inr(round2(amount + lineExtras))}</span>
                    )}
                    {lineExtras > 0 && (
                      <span className="lt-muted" style={{ display: 'block', fontWeight: 400 }}>
                        incl. {inr(lineExtras)} charges
                      </span>
                    )}
                  </td>
                  {/* Discount on this product only — % of the line or flat ₹.
                      Blank = none; the bill Discount below still applies. */}
                  <td>
                    <div className="invoice-form-item-discount">
                      <input
                        className="input input-num"
                        data-testid="line-disc"
                        placeholder="Disc"
                        type="number"
                        min="0"
                        value={it.discountValue}
                        onChange={(e) => setItem(i, 'discountValue', e.target.value)}
                      />
                      <select
                        className="input"
                        data-testid="line-disc-type"
                        title="Discount as a % of this line, or a flat ₹ amount"
                        style={{ width: 46, fontSize: 12, padding: '0 2px' }}
                        value={it.discountType}
                        onChange={(e) => setItem(i, 'discountType', e.target.value)}
                      >
                        <option value="percent">%</option>
                        <option value="amount">₹</option>
                      </select>
                    </div>
                    {itemDisc > 0 && (
                      <div className="lt-muted lt-r" style={{ padding: '2px 6px 0' }}>− {inr(itemDisc)}</div>
                    )}
                  </td>
                  {/* Blank = whatever the invoice's GST Rate is, so a normal
                      single-rate bill needs nothing here. */}
                  {taxedBill && (
                    <td>
                      <select
                        className="input"
                        data-testid="line-gst"
                        title={it.taxRate === '' ? `Taxed at the invoice rate (${billGst}%)` : 'This line has its own GST rate'}
                        style={{ fontSize: 12, color: it.taxRate === '' ? 'var(--text3)' : 'var(--text)' }}
                        value={lineRateSelect(it.taxRate)}
                        onChange={(e) => setItem(i, 'taxRate', e.target.value)}
                      >
                        <option value="">{billGst}% ▾</option>
                        {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                        <option value={CUSTOM_RATE}>Other…</option>
                      </select>
                      {/* A rate off the slab list, per line — job work at 1.5%
                          beside goods at 18% is an ordinary bill. The select
                          holds the token until a figure is typed here, so the
                          row reads 0% in the meantime rather than guessing. */}
                      {lineRateSelect(it.taxRate) === CUSTOM_RATE && (
                        <input
                          className="input input-num"
                          data-testid="line-custom-gst"
                          type="number" step="0.01" min="0" max="100"
                          placeholder="%"
                          title="This line's own GST %"
                          value={it.taxRate === CUSTOM_RATE ? '' : it.taxRate}
                          onChange={(e) => setItem(i, 'taxRate', e.target.value === '' ? CUSTOM_RATE : e.target.value)}
                        />
                      )}
                    </td>
                  )}
                  {/* What that rate comes to on this line, and what the line
                      comes to with it on — the two figures a customer checks a
                      job against, which only the totals used to know. */}
                  {taxedBill && (
                    <td className="lt-r" style={{ paddingTop: 10, fontSize: 12.5 }} data-testid="line-tax-amt">
                      {lineTax > 0 ? inr(lineTax) : <span className="lt-muted">—</span>}
                    </td>
                  )}
                  {taxedBill && (
                    <td className="lt-amt" style={{ paddingTop: 10 }} data-testid="line-gtotal">
                      {inr(round2(round2(amount + lineExtras) + lineTax))}
                    </td>
                  )}
                  <td className="lt-c" style={{ paddingTop: 8 }}>
                    {/* The offer inside the name dropdown is easy to miss, and it
                        never appears at all for someone who starts from the HSN.
                        This is the same dialog, always reachable. */}
                    {!it.itemId && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        data-testid="new-item-btn"
                        style={{ whiteSpace: 'nowrap', color: 'var(--primary, #2563EB)', padding: '0 2px' }}
                        title="Add this line to your items list"
                        onClick={() => setNewItemFor(i)}
                      >
                        + Item
                      </button>
                    )}
                    <button className="btn btn-ghost btn-xs" title="Remove this line"
                      onClick={() => setItems((a) => a.filter((_, idx) => idx !== i))} disabled={items.length === 1}>×</button>
                  </td>
                </tr>
                </tbody>
              );
            })}
              <tfoot>
                <tr>
                  <td colSpan={2}>
                    <button className="btn btn-ghost btn-sm" style={{ color: 'var(--primary, #2563EB)' }}
                      onClick={() => setItems((a) => [...a, blankItem()])}>+ Add Item</button>
                  </td>
                  <td colSpan={3} className="lt-r">Items subtotal</td>
                  <td className="lt-r" data-testid="lines-qty-total">
                    {items.reduce((a, it) => a + (Number(it.qty) || 0), 0)}
                  </td>
                  <td />
                  <td />
                  <td />
                  <td />
                  <td className="lt-amt" data-testid="lines-amount-total">
                    {inr(round2(items.reduce((a, it) => {
                      const g = lineGross(it);
                      return a + round2(g - lineDiscount(it, g)) + lineExtrasTotal(it);
                    }, 0)))}
                  </td>
                  <td />
                  {taxedBill && <td />}
                  {taxedBill && <td />}
                  {taxedBill && <td />}
                  <td />
                </tr>
              </tfoot>
            </table>
        </div>

        <div className="invoice-form-pair invoice-form-after-items">
          <div>
            {/* Always shown, even with nothing uploaded — hiding it meant
                nobody could tell the option existed. Without the documents on
                file it is disabled and says where to put them. */}
            <div style={{ marginTop: 14 }}>
              <label className="flex items-center gap-2"
                style={{ cursor: hasKycDocs ? 'pointer' : 'not-allowed', fontSize: 13, opacity: hasKycDocs ? 1 : 0.65 }}>
                <input type="checkbox" data-testid="attach-kyc" checked={attachKyc && hasKycDocs}
                  disabled={!hasKycDocs}
                  onChange={(e) => setAttachKyc(e.target.checked)} style={{ width: 16, height: 16 }} />
                <span>
                  Attach {hasKycDocs
                    ? [defaults?.hasPanCard && 'PAN card', defaults?.hasCancelledCheque && 'cancelled cheque'].filter(Boolean).join(' and ')
                    : 'PAN card / cancelled cheque'} to this bill
                </span>
              </label>
              {!hasKycDocs && (
                <div style={{ fontSize: 11, color: 'var(--text3)', marginLeft: 24 }}>
                  Upload them once in Company Settings — Invoicing, then this can be ticked on any bill.
                </div>
              )}
            </div>

            <div className="flex items-center justify-between" style={{ margin: '14px 0 8px' }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>📎 Attachments / Images</div>
              <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
                {uploading ? 'Uploading…' : '+ Add Image'}
                <input type="file" accept="image/*" style={{ display: 'none' }} onChange={addAttachment} disabled={uploading} />
              </label>
            </div>
            {attachments.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                {attachments.map((url, i) => (
                  <div key={i} style={{ position: 'relative' }}>
                    <img src={url} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)' }} />
                    <button onClick={() => setAttachments((a) => a.filter((_, idx) => idx !== i))} style={{ position: 'absolute', top: -6, right: -6, width: 18, height: 18, borderRadius: '50%', background: 'var(--red, #DC2626)', color: '#fff', border: 'none', fontSize: 11, cursor: 'pointer' }}>×</button>
                  </div>
                ))}
              </div>
            )}

            {!form.showNotes ? (
              <button className="btn btn-ghost btn-xs" onClick={() => setF('showNotes', true)} style={{ padding: '4px 0' }}>+ Add Notes</button>
            ) : (
              <div className="form-group">
                <label>Notes</label>
                <textarea className="input" rows={2} value={form.notes} onChange={(e) => setF('notes', e.target.value)} />
              </div>
            )}

            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 12, marginBottom: 4 }}>Terms and Conditions</div>
            {form.editingTerms ? (
              <textarea className="input" rows={5} value={form.terms} onChange={(e) => setF('terms', e.target.value)} onBlur={() => setF('editingTerms', false)} autoFocus />
            ) : (
              <div className="card" style={{ background: 'var(--surface2)', fontSize: 12.5, color: 'var(--text2)', whiteSpace: 'pre-line', maxHeight: 110, overflow: 'auto' }}>
                {form.terms || '—'}
              </div>
            )}
            <button className="btn btn-ghost btn-xs" onClick={() => setF('editingTerms', true)} style={{ padding: '4px 0' }}><Icon name="Pencil" /> Edit Terms</button>

            {defaults?.bank?.accountNumber && (
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>Bank Details</div>
                <div style={{ fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.7 }}>
                  Account Number: {defaults.bank.accountNumber}<br />
                  IFSC Code: {defaults.bank.ifsc}<br />
                  Bank &amp; Branch: {defaults.bank.branch}<br />
                  Account Holder: {defaults.bank.holderName}
                </div>
              </div>
            )}
          </div>
          <div>

            <div className="card" style={{ background: 'var(--surface2)', marginTop: 8 }}>
              <Row label="Subtotal" value={inr(totals.subtotal)} />
              {/* A composition dealer may not collect GST at all — the rate
                  picker is hidden rather than shown and ignored. */}
              {isComposition && (
                <div style={{ padding: '6px 0', fontSize: 11.5, color: 'var(--amber, #B45309)' }}>
                  Bill of Supply — composition scheme, no tax collected.
                </div>
              )}
              {!isCash && !isComposition && (
                <>
                  <label className="flex items-center" style={{ gap: 6, padding: '4px 0', fontSize: 12.5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={!!form.reverseCharge}
                      onChange={(e) => setF('reverseCharge', e.target.checked)} />
                    Reverse charge (recipient pays the GST)
                  </label>
                  {form.reverseCharge && (
                    <div style={{ padding: '2px 0 6px', fontSize: 11.5, color: 'var(--amber, #B45309)' }}>
                      No tax is charged on this invoice; it must state that tax is
                      payable under reverse charge.
                    </div>
                  )}
                </>
              )}
              {!isCash && !isComposition && !form.reverseCharge && (
                <>
                  <div className="flex items-center justify-between" style={{ padding: '3px 0' }}>
                    <span>GST Rate</span>
                    <select
                      className="input"
                      data-testid="invoice-gst"
                      style={{ width: 90 }}
                      value={form.gstRate}
                      onChange={(e) => {
                        const next = e.target.value;
                        setF('gstRate', next);
                        // Rows carrying their own rate would silently ignore this
                        // box, so picking a rate here puts every line back on it.
                        // Someone who wants a line taxed differently sets that on
                        // the row afterwards, which is the explicit gesture.
                        setItems((arr) => arr.map((it) => (it.taxRate === '' ? it : { ...it, taxRate: '' })));
                      }}
                    >
                      {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                      <option value={CUSTOM_RATE}>Other…</option>
                    </select>
                  </div>
                  {form.gstRate === CUSTOM_RATE && (
                    <div className="flex items-center justify-between" style={{ padding: '3px 0' }}>
                      <span style={{ fontSize: 12, color: 'var(--text2)' }}>GST % (typed)</span>
                      <input
                        className="input input-num"
                        data-testid="custom-gst"
                        type="number" step="0.01" min="0" max="100"
                        style={{ width: 90, textAlign: 'right' }}
                        value={form.customRate}
                        onChange={(e) => setF('customRate', e.target.value)}
                        placeholder="e.g. 1.5"
                      />
                    </div>
                  )}
                  {items.some((it) => it.taxRate !== '') && (
                    <div style={{ fontSize: 11, color: 'var(--text3)', paddingBottom: 4 }} data-testid="own-rate-note">
                      {items.filter((it) => it.taxRate !== '').length} line(s) have their own GST % — change it on the row.
                    </div>
                  )}
                  {/* Lines that set their own rate make the single figure below
                      ambiguous, so the taxable value is listed rate by rate —
                      the same split the printed invoice and GSTR-1 show. */}
                  {totals.rates.length > 1 && (
                    <div data-testid="gst-split" style={{ padding: '2px 0 4px' }}>
                      {totals.rates.map((r) => (
                        <div key={r.rate} className="flex items-center justify-between" style={{ fontSize: 11.5, color: 'var(--text2)' }}>
                          <span>GST @{r.rate}% on {inr(r.taxable)}</span>
                          <span>{inr(r.tax)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {interStatePreview ? (
                    <Row label={totals.rates.length > 1 ? 'IGST' : `IGST @${shownRate}%`} value={inr(totals.igst)} />
                  ) : (
                    <>
                      <Row label={totals.rates.length > 1 ? 'CGST' : `CGST @${round2(shownRate / 2)}%`} value={inr(totals.cgst)} />
                      <Row label={totals.rates.length > 1 ? 'SGST' : `SGST @${round2(shownRate / 2)}%`} value={inr(totals.sgst)} />
                    </>
                  )}
                </>
              )}
              {totals.itemDiscount > 0 && (
                <div data-testid="item-discount-total">
                  <Row label="Item discounts" value={`− ${inr(totals.itemDiscount)}`} />
                </div>
              )}
              <div className="flex items-center justify-between" style={{ padding: '3px 0', gap: 6 }}>
                <span>Discount</span>
                <div className="flex" style={{ gap: 6, alignItems: 'center' }}>
                  {/* Which side of the tax it falls on. "after GST" leaves the
                      tax alone and takes the discount off the total; "before
                      GST" reduces the value the tax is charged on. */}
                  {!isCash && !isComposition && !form.reverseCharge && (
                    <select
                      className="input"
                      data-testid="discount-mode"
                      style={{ width: 118, fontSize: 12 }}
                      value={form.discountMode}
                      onChange={(e) => setF('discountMode', e.target.value)}
                      title="after GST: tax is charged on the full amount. before GST: the discount reduces the taxable value."
                    >
                      <option value="after">after GST</option>
                      <option value="before">before GST</option>
                    </select>
                  )}
                  <input className="input" type="number" style={{ width: 90, textAlign: 'right' }} value={form.discount} onChange={(e) => setF('discount', e.target.value)} />
                </div>
              </div>
              {/* Says which figure the GST above was charged on — without it a
                  discounted bill looks like the tax does not match the rate. */}
              {totals.discount > 0 && (
                <div style={{ fontSize: 11, color: 'var(--text3)', paddingBottom: 4 }} data-testid="taxable-note">
                  {form.discountMode === 'before'
                    ? `GST charged on ${inr(totals.taxableValue)} (after discount)`
                    : `GST charged on ${inr(totals.taxableValue)} — the discount comes off the total`}
                </div>
              )}
              {/* Freight, packing, insurance. Untaxed by default and added after
                  the tax; a row set to a GST rate joins the taxable value
                  instead, which is what a composite supply requires. */}
              {charges.map((ch, i) => {
                const setCh = (k, v) => setCharges((a) => a.map((c2, idx) => (idx === i ? { ...c2, [k]: v } : c2)));
                const sel = chargeRateSelect(ch.taxRate);
                return (
                  <div key={i} data-testid="charge-row" style={{ padding: '3px 0' }}>
                    <div className="flex items-center" style={{ gap: 6 }}>
                      <input
                        className="input" style={{ flex: 1, fontSize: 12.5 }} placeholder="Freight / packing…"
                        value={ch.label}
                        onChange={(e) => setCh('label', e.target.value)}
                      />
                      {!isCash && !isComposition && !form.reverseCharge && (
                        <select
                          className="input"
                          data-testid="charge-gst"
                          title="Whether GST is charged on this amount, and at what rate"
                          style={{ width: 86, fontSize: 12, color: sel === '' ? 'var(--text3)' : 'var(--text)' }}
                          value={sel}
                          onChange={(e) => setCh('taxRate', e.target.value)}
                        >
                          <option value="">No GST</option>
                          <option value={BILL_RATE}>+GST {billGst}%</option>
                          {GST_RATES.map((r) => <option key={r} value={r}>+{r}%</option>)}
                          <option value={CUSTOM_RATE}>Other…</option>
                        </select>
                      )}
                      {sel === CUSTOM_RATE && (
                        <input
                          className="input input-num"
                          data-testid="charge-custom-gst"
                          type="number" step="0.01" min="0" max="100"
                          style={{ width: 52, fontSize: 12, padding: '0 4px' }}
                          placeholder="%"
                          title="GST % on this charge"
                          value={ch.taxRate === CUSTOM_RATE ? '' : ch.taxRate}
                          onChange={(e) => setCh('taxRate', e.target.value === '' ? CUSTOM_RATE : e.target.value)}
                        />
                      )}
                      <input
                        className="input input-num" type="number" style={{ width: 90, textAlign: 'right' }}
                        data-testid="charge-amount"
                        value={ch.amount}
                        onChange={(e) => setCh('amount', e.target.value)}
                      />
                      <button type="button" className="btn btn-ghost btn-xs" onClick={() => setCharges((a) => a.filter((_, idx) => idx !== i))}>×</button>
                    </div>
                    {/* The amount typed is the pre-tax figure, so say what the
                        charge actually adds to the bill — otherwise a taxed
                        charge looks like the total does not add up. */}
                    {totals.chargeRates[i] > 0 && Number(ch.amount) > 0 && (
                      <div style={{ fontSize: 10.5, color: 'var(--text3)', textAlign: 'right', paddingRight: 28 }} data-testid="charge-tax-note">
                        + {inr(round2((Number(ch.amount) * totals.chargeRates[i]) / 100))} GST at {totals.chargeRates[i]}% — taxed with the goods
                      </div>
                    )}
                  </div>
                );
              })}
              <button type="button" className="btn btn-ghost btn-xs" data-testid="add-charge" style={{ marginBottom: 4 }}
                onClick={() => setCharges((a) => [...a, { label: '', amount: '', taxRate: '' }])}>
                + Add charge (freight, packing…)
              </button>

              <div style={{ borderTop: '1px solid var(--border)', margin: '6px 0' }} />
              {totals.roundOff !== 0 && (
                <Row label="Round Off" value={`${totals.roundOff > 0 ? '+' : '−'} ${inr(Math.abs(totals.roundOff))}`} />
              )}
              <Row label="Total Amount" value={inr(totals.total)} bold />
              {!isReturnOrCredit && !['proforma', 'quotation', 'challan'].includes(type) && (() => {
                const tdsVal = form.tdsAmount !== ''
                  ? round2(Number(form.tdsAmount) || 0)
                  : (Number(form.tdsRate) > 0 ? round2((totals.taxableValue * Number(form.tdsRate)) / 100) : 0);
                const netReceivable = round2(Math.max(0, totals.total - tdsVal));
                return (
                  <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed var(--border)' }}>
                    <div className="flex items-center justify-between" style={{ gap: 6, padding: '3px 0' }}>
                      <span style={{ fontSize: 12.5 }}>TDS (Party)</span>
                      <div className="flex" style={{ gap: 6, alignItems: 'center' }}>
                        <select
                          className="input"
                          style={{ width: 92, fontSize: 12 }}
                          value={form.tdsRate}
                          onChange={(e) => {
                            const r = Number(e.target.value) || 0;
                            setForm((f) => ({
                              ...f,
                              tdsRate: e.target.value,
                              tdsAmount: r > 0 ? String(round2((totals.taxableValue * r) / 100)) : '',
                            }));
                          }}
                        >
                          <option value="0">0%</option>
                          <option value="1">1%</option>
                          <option value="2">2%</option>
                          <option value="5">5%</option>
                          <option value="10">10%</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="₹ 0"
                          className="input input-num"
                          style={{ width: 90, textAlign: 'right' }}
                          value={form.tdsAmount}
                          onChange={(e) => setF('tdsAmount', e.target.value)}
                        />
                      </div>
                    </div>
                    {tdsVal > 0 && (
                      <Row label="Net Receivable (after TDS)" value={inr(netReceivable)} bold />
                    )}
                  </div>
                );
              })()}
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 13 }}>
              <input type="checkbox" checked={form.markFullyPaid} onChange={(e) => setF('markFullyPaid', e.target.checked)} /> Mark as fully paid
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 13, color: 'var(--text2)' }}>
              <input type="checkbox" checked={form.sendPaymentLink} onChange={(e) => setF('sendPaymentLink', e.target.checked)} />
              Send payment link on WhatsApp
            </label>
            {!form.markFullyPaid && (
              <div className="flex gap-2">
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Amount Received</label>
                  <input className="input input-num" type="number" value={form.amountReceived} onChange={(e) => setF('amountReceived', e.target.value)} />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Mode</label>
                  <select className="input" value={form.paymentMode} onChange={(e) => setF('paymentMode', e.target.value)}>
                    {PAY_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
              </div>
            )}
            {/* Shown whenever money is actually being received — including
                "mark as fully paid", which is still a receipt that has to land
                in a real account. */}
            {(form.markFullyPaid || Number(form.amountReceived) > 0) && !isEdit && (
              <BankAccountSelect
                label="Received in"
                mode={form.paymentMode}
                value={form.bankAccountId}
                onChange={(v) => setF('bankAccountId', v)}
              />
            )}
            {/* Advance the customer is already holding. Offered, never applied
                automatically — silently consuming someone's advance is exactly
                the kind of surprise that costs trust in the numbers. */}
            {advance && advance.available > 0 && (
              <div style={{ padding: '9px 10px', margin: '6px 0', borderRadius: 8, background: 'var(--blue-light)', fontSize: 12.5 }}>
                <label className="flex items-center" style={{ gap: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={useAdvance} onChange={(e) => setUseAdvance(e.target.checked)} />
                  <span>
                    Apply advance — <b>{inr(advance.available)}</b> on account
                    <span style={{ display: 'block', color: 'var(--text3)', fontSize: 11.5 }}>
                      {useAdvance
                        ? `${inr(Math.min(advance.available, totals.balance))} will settle this invoice`
                        : 'Received earlier with no bill against it'}
                    </span>
                  </span>
                </label>
              </div>
            )}

            <Row
              label="Balance Amount"
              value={inr(useAdvance && advance
                ? Math.max(0, round2(totals.balance - Math.min(advance.available, totals.balance)))
                : totals.balance)}
              bold
              color={totals.balance > 0 ? 'var(--red, #DC2626)' : 'var(--green, #16A34A)'}
            />

            <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 14, textAlign: 'right' }}>
              Authorized signatory for<br /><b style={{ color: 'var(--text2)' }}>{defaults?.authorizedSignatory || ''}</b>
            </div>
          </div>
        </div>
      </div>

      {newItemFor != null && items[newItemFor] && (
        <NewItemDialog
          name={items[newItemFor].name}
          billingQty={items[newItemFor].qty}
          defaultRate={items[newItemFor].rate}
          defaultGst={effectiveRate(items[newItemFor], billGst)}
          defaultHsn={items[newItemFor].hsn}
          context="sales"
          onCreated={(product) => linkNewItem(newItemFor, product)}
          onClose={() => setNewItemFor(null)}
        />
      )}

      {creditWarning && (
        <CreditLimitDialog
          info={creditWarning}
          busy={busy}
          onCancel={() => setCreditWarning(null)}
          onProceed={() => { setCreditWarning(null); submit(true); }}
        />
      )}
    </div>
  );
}

// Shown when the server rejects an invoice for breaching the customer's credit
// limit. Deliberately states the three numbers that led to the block, so the
// decision to proceed is an informed one — the override is recorded on the
// invoice and in the audit trail.
function CreditLimitDialog({ info, busy, onCancel, onProceed }) {
  const money = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN');
  const Row = ({ label, value, strong }) => (
    <div className="flex items-center justify-between" style={{ padding: '6px 0', fontSize: 13 }}>
      <span style={{ color: 'var(--text2)' }}>{label}</span>
      <span style={{ fontWeight: strong ? 800 : 600 }}>{value}</span>
    </div>
  );
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', zIndex: 1100, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}>
      <div className="card" style={{ maxWidth: 420, width: '100%', maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', padding: 20, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.35)' }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px' }}>⚠ Credit limit exceeded</h3>
        <p style={{ fontSize: 12.5, color: 'var(--text3)', margin: '0 0 12px' }}>
          Saving this invoice would take the customer past their approved credit limit.
        </p>
        <div style={{ borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', padding: '4px 0', margin: '4px 0 14px' }}>
          <Row label="Already outstanding" value={money(info.outstanding)} />
          <Row label="This invoice (unpaid part)" value={money(info.projected - info.outstanding)} />
          <Row label="Exposure after saving" value={money(info.projected)} strong />
          <Row label="Approved credit limit" value={money(info.creditLimit)} />
          <div className="flex items-center justify-between" style={{ padding: '6px 0', fontSize: 13, color: 'var(--red, #DC2626)' }}>
            <span>Over limit by</span>
            <span style={{ fontWeight: 800 }}>{money(info.projected - info.creditLimit)}</span>
          </div>
        </div>
        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost btn-sm" onClick={onCancel}>Cancel</button>
          <button className="btn btn-sm" onClick={onProceed} disabled={busy}
            style={{ background: 'var(--red, #DC2626)', color: '#fff', border: 'none' }}>
            {busy ? '…' : 'Save anyway'}
          </button>
        </div>
      </div>
    </div>
  );
}

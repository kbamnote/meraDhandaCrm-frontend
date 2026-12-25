import Icon from './Icon';
/**
 * The job-card form — the whole thing, in one place.
 *
 * Lifted out of JobCardsPage so a shop visit can open the SAME card. A rep who
 * has just won an order should file a complete job card, not a cut-down one the
 * floor then has to chase the details for — and a second, smaller form would
 * have drifted out of step with this one the first time a field was added.
 *
 * Props
 *   onClose()         dismiss
 *   onCreated(job)    the created job, for the caller to react to
 *   job               an existing card to correct (same form, by design)
 *   prefill           starting values for a new card (a visit knows the client)
 *   extra             sent with the card but not shown as fields (visitId,
 *                     salesPersonId)
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ordersApi, uploadApi } from '../../services/api';
import { lineArea, lineGross } from '../../utils/lineSize';
import JobCategorySelect from './JobCategorySelect';
import { FORM_MODAL_WIDTH } from '../../utils/formModal';
import UnitSelect from './UnitSelect';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from './toast';

// Only the strings this form uses, so a caller need not supply a dictionary.
const S = {
  newJob:  { en: 'New Job Card', hi: 'नया जॉब कार्ड', hinglish: 'Naya Job Card', gu: 'નવું જોબ કાર્ડ', mr: 'नवीन जॉब कार्ड', mwr: 'नयो जॉब कार्ड' },
  editJob: { en: 'Edit Job Card', hi: 'जॉब कार्ड बदलें', hinglish: 'Job Card edit karein', gu: 'જોબ કાર્ડ બદલો', mr: 'जॉब कार्ड बदला', mwr: 'जॉब कार्ड बदलो' },
  nameReq: { en: 'Client name is required', hi: 'क्लाइंट का नाम ज़रूरी है', hinglish: 'Client ka naam zaroori hai', gu: 'ક્લાયન્ટનું નામ જરૂરી', mr: 'क्लायंटचे नाव आवश्यक', mwr: 'क्लाइंट रो नाम जरूरी' },
  created: { en: 'Job card created', hi: 'जॉब कार्ड बन गया', hinglish: 'Job card ban gaya', gu: 'જોબ કાર્ડ બન્યું', mr: 'जॉब कार्ड तयार झाले', mwr: 'जॉब कार्ड बण ग्यो' },
  saved:   { en: 'Job card updated', hi: 'जॉब कार्ड अपडेट हुआ', hinglish: 'Job card update hua', gu: 'જોબ કાર્ડ અપડેટ થયું', mr: 'जॉब कार्ड अपडेट झाले', mwr: 'जॉब कार्ड अपडेट हुयो' },
  failed:  { en: 'Failed', hi: 'नहीं हुआ', hinglish: 'Fail hua', gu: 'નિષ્ફળ', mr: 'अयशस्वी', mwr: 'कोनी हुयो' },
};

function JobSection({ icon, title, children }) {
  return (
    <div style={{ background: 'var(--surface2)', borderRadius: 12, padding: 14, marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10 }}>
        {icon} {title}
      </div>
      {children}
    </div>
  );
}

const lbl = { fontSize: 12, color: 'var(--text2)', marginBottom: 3, display: 'block' };
const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;

/**
 * Fields sit in columns of a sensible width rather than stretching to the
 * card.
 *
 * The card is as wide as the screen because the LINE TABLE needs to be. A
 * name or a mobile number does not, and stretched across 1700px it reads as
 * a mistake — the eye has to travel the whole width to find a ten-digit box
 * with two characters in it. auto-fit means the same markup is three columns
 * on a desktop and one on a laptop, without a breakpoint to maintain.
 */
const fieldGrid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
  gap: '0 14px',
  alignItems: 'start',
};
// For the one or two fields that genuinely want room (a search box, an
// address) without taking the whole card.
const wideField = { maxWidth: 560 };
// The slabs, same list the bill offers.
const JOB_GST_RATES = ['0', '5', '12', '18', '28'];
// Plain rupees, no symbol: the column is already headed Amount and the
// figures have to line up under each other.
const inrPlain = (n) => round2(n).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/**
 * A job line, in the same shape an invoice line takes.
 *
 * The names match CreateInvoiceFlow's blankItem() deliberately: the bill
 * raised from a job inherits these lines whole, so a mismatch here would
 * silently drop a size or a catalog link on the way to the invoice — and
 * with the catalog link goes the stock movement.
 */
const blankLine = () => ({
  name: '', description: '', jobCategory: '', length: '', width: '', weight: '',
  qty: '1', unit: '', rate: '', hsn: '',
  // Blank, not 0 or 18: a card is what was agreed, and plenty are agreed
  // before anyone decides whether the bill carries GST. Set here, the rate
  // travels to the bill rather than being decided twice.
  taxRate: '',
  // Both ids, same catalog item: the job's own screens read productId and an
  // invoice reads itemId.
  productId: null, itemId: null,
  rateOn: 'qty',
});

// Matches CreateInvoiceFlow's form card. Exported so the two cannot drift.



const asArr = (d) => (Array.isArray(d) ? d : d ? Object.values(d) : []);
const idOf = (x) => x.id || x._id;

let lookupCache = null;
export function prefetchJobLookups() {
  if (!lookupCache) {
    ordersApi.lookups().then((d) => { lookupCache = d; }).catch(() => {});
  }
}

export default function NewJobModal({ onClose, onCreated, job, prefill, extra, createdBy }) {
  const t = useT(S);
  // `job` = correcting an existing card. Same form, because a second one would
  // drift from this one field by field.
  const isEdit = !!job;
  const BLANK = {
    clientName: '', clientMobile: '', clientEmail: '', address: '', gstNo: '', pan: '', creditLimit: '',
    work: '', notes: '', salesPerson: '', deliveryDate: '', priority: 'normal', designNeeded: 'yes',
    designerId: '', eventType: '', billNumber: '', amount: '', advance: '',
  };
  const [form, setForm] = useState(() => (job ? {
    ...BLANK,
    clientName: job.clientName || '', clientMobile: job.clientMobile || '',
    clientEmail: job.clientEmail || '', address: job.address || '',
    gstNo: job.gstNo || '', pan: job.pan || '',
    creditLimit: job.creditLimit != null ? String(job.creditLimit) : '',
    work: job.work || '', notes: job.notes || '', salesPerson: job.salesPerson || '',
    deliveryDate: job.deliveryDate || '', priority: job.priority || 'normal',
    // A job already past the designer must not be flung back into the pool by
    // an edit, so this is only meaningful while it is still at enquiry.
    designNeeded: (job.designNeeded || job.designerId) ? 'yes' : 'no',
    designerId: job.designerId || '',
    eventType: job.eventType || '', billNumber: job.billNumber || '',
    amount: job.amount != null ? String(job.amount) : '',
    advance: job.advance != null ? String(job.advance) : '',
    description: job.description || '',
  } : { ...BLANK, ...(prefill || {}) }));
  // The job's lines, in the same shape an invoice line takes — so the bill
  // raised from this job inherits them whole, catalog link and all, instead
  // of one line of free text that counts no stock.
  const [items, setItems] = useState(() => (Array.isArray(job && job.items)
    ? job.items.map((it) => ({ ...blankLine(), ...it, qty: it.qty != null ? String(it.qty) : '1' }))
    : []));
  const [attachments, setAttachments] = useState(() => (Array.isArray(job && job.attachments) ? job.attachments : []));
  // Delivery time as 12-hour + AM/PM. Stored as "5:00 PM" to match the format
  // already used by every existing job (170 of 180 carried this shape).
  const parsedTime = (() => {
    const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(String((job && job.deliveryTime) || '').trim());
    return m ? { h: m[1], m: m[2], ap: m[3].toUpperCase() } : { h: '', m: '', ap: 'PM' };
  })();
  const [dh, setDh] = useState(parsedTime.h); const [dm, setDm] = useState(parsedTime.m); const [dap, setDap] = useState(parsedTime.ap);
  const [showGst, setShowGst] = useState(false);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [products, setProducts] = useState(() => lookupCache?.products || []);
  const [salespeople, setSalespeople] = useState(() => lookupCache?.salespeople || []);
  const [designers, setDesigners] = useState(() => lookupCache?.designers || []);
  const [clientQ, setClientQ] = useState('');
  const [clientMatches, setClientMatches] = useState([]);
  const [existingClient, setExistingClient] = useState(null);
  const [prodQty, setProdQty] = useState('');
  // One box that searches AND lists: it used to be a search field beside a
  // dropdown, so the list only narrowed if you typed BEFORE opening it — and
  // opening it first showed hundreds of products in DOM order.
  const [prodSearch, setProdSearch] = useState('');
  const [prodOpen, setProdOpen] = useState(false);
  const [picked, setPicked] = useState(null);   // the chosen product, if any
  const [addingProd, setAddingProd] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    // An existing card keeps its number; only a new one previews the next.
    if (isEdit) { setPreview(job.jobNo || ''); } else {
      ordersApi.nextNumber().then((r) => setPreview(r.jobNo)).catch(() => {});
    }
    if (!lookupCache) {
      ordersApi.lookups().then((d) => {
        lookupCache = d;
        setProducts(d.products || []);
        setSalespeople(d.salespeople || []);
        setDesigners(d.designers || []);
      }).catch(() => {});
    }
  }, []);

  // Debounced, server-backed client autocomplete — searches after 2+ chars and
  // works for any job-card creator (independent of the Customers section grant).
  useEffect(() => {
    const q = clientQ.trim();
    if (q.length < 2) { setClientMatches([]); return undefined; }
    const id = setTimeout(() => {
      ordersApi.searchClients(q).then((r) => setClientMatches(Array.isArray(r) ? r : [])).catch(() => setClientMatches([]));
    }, 250);
    return () => clearTimeout(id);
  }, [clientQ]);

  const pickClient = (c) => {
    setForm((f) => ({ ...f, clientName: c.name || '', clientMobile: c.phone || '', clientEmail: c.email || '', address: c.address || '', gstNo: c.gstNo || '', pan: c.pan || '' }));
    setClientQ('');
    setExistingClient(c);
    if (c.gstNo || c.pan) setShowGst(true);
  };

  // Dismiss the returning-customer banner and blank the auto-filled identity so
  // the entered details can't silently belong to the previous client.
  const clearExistingClient = () => {
    setExistingClient(null);
    setForm((f) => ({ ...f, clientName: '', clientMobile: '', clientEmail: '', address: '', gstNo: '', pan: '' }));
  };

  // Matches on the typed text; an exact hit is not "no match", so the add-new
  // row cannot offer to create something that already exists.
  const prodQ = prodSearch.trim().toLowerCase();
  const prodMatches = products.filter((p) => !prodQ || String(p.name || p.title || '').toLowerCase().includes(prodQ));
  const exactProd = products.find((p) => String(p.name || p.title || '').trim().toLowerCase() === prodQ);
  const canAddProd = prodQ.length >= 2 && !exactProd;

  const choose = (p) => {
    setPicked(p);
    setProdSearch(p.name || p.title || '');
    setProdOpen(false);
  };

  // A product nobody has entered yet: add it to the list right here, rather
  // than sending someone to the Items screen (which they may not be allowed to
  // open) in the middle of writing a job card.
  const addNewProduct = async () => {
    const name = prodSearch.trim();
    if (!name) return;
    setAddingProd(true);
    try {
      const made = await ordersApi.createProduct(name);
      const p = { id: made.id, name: made.name };
      setProducts((arr) => (arr.some((x) => String(idOf(x)) === String(made.id)) ? arr : [...arr, p]));
      choose(p);
      showToast(made.created ? `${made.name} added to your products` : `${made.name} was already in your products`, 'success');
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not add that product', 'error');
    } finally { setAddingProd(false); }
  };

  const addItem = () => {
    // Whatever is typed counts, even without picking from the list — the line
    // then reads as loose text, exactly as it did before.
    const name = picked ? (picked.name || picked.title) : prodSearch.trim();
    if (!name) return;
    const p = picked;
    setItems((arr) => [...arr, {
      ...blankLine(),
      name,
      description: (p && p.description) || '',
      qty: String(Math.max(0, Number(prodQty) || 1)),
      // Both names: the job's own screens read productId, an invoice reads
      // itemId, and it is the SAME catalog item. Carrying both is what lets
      // a bill raised from this job move stock.
      productId: p ? idOf(p) : null,
      itemId: p ? idOf(p) : null,
      unit: (p && p.unit) || '',
      rate: p && p.rate != null ? String(p.rate) : '',
      hsn: (p && p.hsn) || '',
    }]);
    setPicked(null); setProdSearch(''); setProdQty('');
  };

  // Named lines are what actually get saved; unnamed rows with numbers shouldn't
  // silently alter orderAmount or wipe a legacy card's saved amount.
  const namedItems = items.filter((it) => String(it.name || '').trim());
  const allLinesTotal = round2(items.reduce((a, it) => a + lineGross(it), 0));
  const allLinesTaxRaw = items.reduce(
    (a, it) => a + (lineGross(it) * Math.max(0, Number(it.taxRate) || 0)) / 100, 0,
  );
  // Round tax ONCE across lines to match CreateInvoiceFlow & accounting.js.
  const allLinesTax = round2(allLinesTaxRaw);
  const allLinesGross = round2(allLinesTotal + allLinesTax);

  const linesTotal = round2(namedItems.reduce((a, it) => a + lineGross(it), 0));
  const linesTax = round2(namedItems.reduce(
    (a, it) => a + (lineGross(it) * Math.max(0, Number(it.taxRate) || 0)) / 100, 0,
  ));
  // What the customer is told the job comes to — the lines WITH their tax,
  // which is the G Total the table shows.
  const linesGross = round2(linesTotal + linesTax);
  const hasAnyLineRate = namedItems.some((it) => Number(it.rate) > 0);
  // Preserve legacy job.amount if no named line has a rate entered yet;
  // otherwise the named lines decide the job's value.
  const orderAmount = (namedItems.length && hasAnyLineRate)
    ? linesGross
    : round2(Math.max(0, Number(form.amount) || 0));
  const advanceVal = form.advance === '' ? 0 : round2(Number(form.advance) || 0);
  const balanceDue = round2(Math.max(0, orderAmount - Math.max(0, advanceVal)));

  /**
   * One line of plain words saying what the job is.
   *
   * Filter the line objects BEFORE reading qty so a blank row ahead of a named
   * row can never shift the index and borrow the wrong quantity.
   */
  const workFromLines = () => {
    const named = namedItems.map((it) => {
      const name = String(it.name || '').trim();
      const q = Math.max(0, Number(it.qty) || 0);
      return q > 1 ? `${name} x${round2(q)}` : name;
    });
    return named.length ? named.join(', ').slice(0, 300) : String(form.work || '').trim();
  };
  const setLine = (i, k, v) => setItems((arr) => arr.map((it, idx) => {
    if (idx !== i) return it;
    const next = { ...it, [k]: v };
    // Clear hidden rateOn='area' when dimensions are cleared so re-entering a
    // width later doesn't silently flip pricing back to × Area.
    if ((k === 'length' || k === 'width' || k === 'qty') && next.rateOn === 'area' && lineArea(next) <= 0) {
      next.rateOn = 'qty';
    }
    return next;
  }));

  const suggestDate = () => {
    // Most urgent = same day; urgent = next day; otherwise size-based.
    const days = form.priority === 'most_urgent' ? 0
      : form.priority === 'urgent' ? 1
        : (items.length > 3 ? 5 : 3);
    const d = new Date(); d.setDate(d.getDate() + days);
    set('deliveryDate', d.toISOString().slice(0, 10));
  };
  const autoBill = () => set('billNumber', preview || ('BILL-' + String(Date.now()).slice(-6)));

  const onPickImages = async (e) => {
    const files = Array.from(e.target.files || []); e.target.value = '';
    const room = 3 - attachments.length;
    if (!files.length || room <= 0) return;
    setUploading(true);
    try {
      for (const f of files.slice(0, room)) {
        const r = await uploadApi.upload(f);
        setAttachments((a) => [...a, r.url]);
      }
    } catch (err) { showToast(err.response?.data?.error || 'Upload failed', 'error'); }
    finally { setUploading(false); }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.clientName.trim()) return showToast(t('nameReq'), 'error');
    if (form.clientMobile && !/^\d{10}$/.test(form.clientMobile.trim())) return showToast('Enter a valid 10-digit mobile', 'error');
    const unnamedPriced = items.some((it) => !String(it.name || '').trim() && Number(it.rate) > 0);
    if (unnamedPriced) return showToast('Enter a Particular name for every priced line', 'error');
    if (advanceVal < 0) return showToast('Advance cannot be negative', 'error');
    if (orderAmount > 0 && advanceVal > orderAmount) {
      return showToast('Advance cannot be greater than Order Amount', 'error');
    }
    setBusy(true);
    try {
      const hasDesigner = !!form.designerId;
      const isDesignNeeded = form.designNeeded === 'yes' || hasDesigner;
      const chosenDesigner = hasDesigner ? designers.find((d) => String(d.id) === String(form.designerId)) : null;

      const payload = {
        ...form,
        work: workFromLines(),
        ...(extra || {}),
        designNeeded: isDesignNeeded,
        designerId: hasDesigner ? form.designerId : null,
        designerName: chosenDesigner ? chosenDesigner.name : null,
        creditLimit: form.creditLimit ? Number(form.creditLimit) : null,
        amount: orderAmount,
        subtotal: (namedItems.length && hasAnyLineRate) ? linesTotal : undefined,
        taxTotal: (namedItems.length && hasAnyLineRate) ? linesTax : undefined,
        advance: form.advance === '' ? null : round2(advanceVal),
        // Saved as numbers, because an input hands back strings and the next
        // screen to read these — the bill, the materials picker — does
        // arithmetic on them. Blank stays blank rather than becoming 0: a
        // line with no width is a line with no width, not one 0 wide.
        items: namedItems
          .map((it) => {
            const n = (v) => (String(v ?? '').trim() === '' || !(Number(v) > 0) ? null : Number(v));
            const area = lineArea(it);
            return {
              ...it,
              name: String(it.name).trim(),
              description: String(it.description || '').trim() || null,
              jobCategory: String(it.jobCategory || '').trim() || null,
              unit: String(it.unit || '').trim() || null,
              hsn: String(it.hsn || '').trim() || null,
              qty: Math.max(0, Number(it.qty) || 0),
              rate: n(it.rate),
              length: n(it.length),
              width: n(it.width),
              weight: n(it.weight),
              area: area > 0 ? area : null,
              rateOn: it.rateOn === 'area' && area > 0 ? 'area' : 'qty',
              // Blank stays blank — "no rate agreed yet" is not 0%.
              taxRate: String(it.taxRate ?? '').trim() === '' ? null : Math.max(0, Number(it.taxRate) || 0),
              // What the line comes to, stamped so the job's own screens and
              // the WhatsApp summary need not re-derive it.
              amount: lineGross(it),
            };
          }),
        attachments,
        deliveryTime: (dh !== '' && dm !== '') ? `${dh}:${dm} ${dap}` : null,
      };
      if (isEdit) {
        const saved = await ordersApi.update(job.id, payload);
        showToast(`${t('saved')} — ${saved.jobNo || job.jobNo}`, 'success');
      } else {
        const made = await ordersApi.create(payload);
        showToast(`${t('created')} — ${made.jobNo}`, 'success');
        onCreated?.(made);
      }
      onClose();
    } catch (err) {
      showToast(err.response?.data?.error || t('failed'), 'error');
    } finally { setBusy(false); }
  };

  return createPortal(
    <div
      data-testid="job-modal-backdrop"
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      // Deliberately NOT closed by a click on the backdrop. This card holds a
      // customer, a line table and a delivery promise — a mis-aimed click
      // while reaching for a field used to throw all of it away with no
      // warning and no undo. The ✕ is the way out, and it is always on screen.
    >
      <form
        className="card"
        onSubmit={submit}
        // The same shell the bill opens in — 1300, not 460. A job card is a
        // priced document with a line table on it, and read down a phone-wide
        // column the table had to scroll sideways to show a row. Keep this in
        // step with CreateInvoiceFlow's form card; the two are opened for the
        // same work minutes apart and a different size reads as a different
        // kind of screen.
        style={{ maxWidth: FORM_MODAL_WIDTH, width: '100%', maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', padding: 20, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.35)' }}
      >
        <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}><Icon name="ClipboardList" className="crm-icon-inline" /> {isEdit ? t('editJob') : t('newJob')}</h3>
          <div className="flex items-center gap-2">
            {preview ? <span className="badge badge-green" style={{ fontFamily: 'monospace' }}>{preview}</span> : null}
            <button aria-label="Close"
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={onClose}
              style={{ fontSize: 16, lineHeight: 1, padding: '4px 8px' }}
            >
              <Icon name="X" size={14} />
            </button>
          </div>
        </div>

        {/* CUSTOMER DETAILS */}
        <JobSection icon="👤" title="Customer Details">
          <div className="form-group" style={{ position: 'relative', ...wideField }}>
            <label style={lbl}>Search Existing Client (Mobile / Name / GST)</label>
            <input className="input" placeholder="Mobile number ya naam type karein..." value={clientQ} onChange={(e) => setClientQ(e.target.value)} />
            {clientMatches.length > 0 && (
              <div className="card" style={{ position: 'absolute', zIndex: 5, left: 0, right: 0, top: '100%', marginTop: 2, padding: 0, maxHeight: 180, overflow: 'auto' }}>
                {clientMatches.map((c) => (
                  <div key={c.id} onClick={() => pickClient(c)} style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <b>{c.name || '—'}</b>
                      <span style={{ color: 'var(--text3)' }}>{c.phone || ''}</span>
                      {c.jobCount > 0 && (
                        <span className="badge badge-green" style={{ fontSize: 10 }}>
                          {c.jobCount} {c.jobCount === 1 ? 'job' : 'jobs'}
                        </span>
                      )}
                    </div>
                    {c.lastJobNo ? (
                      <div style={{ fontSize: 11, color: 'var(--text2)' }}>
                        Last: <b style={{ fontFamily: 'monospace' }}>{c.lastJobNo}</b>
                        {c.lastStage ? ` · ${c.lastStage}` : ''}
                      </div>
                    ) : null}
                    {(c.email || c.gstNo || c.address) ? (
                      <div style={{ fontSize: 11, color: 'var(--text3)' }}>{[c.email, c.gstNo, c.address].filter(Boolean).join(' · ')}</div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Returning-customer banner — makes it obvious the details were filled
              from an existing record, so nobody creates a near-duplicate client. */}
          {existingClient && (
            <div
              className="card"
              style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                marginBottom: 10, background: 'var(--surface2)', borderLeft: '3px solid var(--green)',
              }}
            >
              <span style={{ fontSize: 18 }}>🔁</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>
                  Existing client — {existingClient.name}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text2)' }}>
                  {existingClient.jobCount > 0 ? (
                    <>
                      {existingClient.jobCount} total {existingClient.jobCount === 1 ? 'job' : 'jobs'}
                      {existingClient.lastJobNo ? (
                        <> · last <b style={{ fontFamily: 'monospace' }}>{existingClient.lastJobNo}</b>
                          {existingClient.lastStage ? ` (${existingClient.lastStage})` : ''}</>
                      ) : null}
                    </>
                  ) : 'No jobs yet — this will be their first.'}
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-xs" onClick={clearExistingClient}>Clear</button>
            </div>
          )}
          <div style={fieldGrid}>
            <div className="form-group">
              <label style={lbl}>Client Name *</label>
              <input className="input" placeholder="Client ka poora naam..." value={form.clientName} onChange={(e) => set('clientName', e.target.value)} autoFocus required />
            </div>
            <div className="form-group">
              <label style={lbl}>Mobile * (10 digits)</label>
              <input className="input" type="tel" placeholder="10 digit mobile..." value={form.clientMobile} onChange={(e) => set('clientMobile', e.target.value)} />
            </div>
            <div className="form-group">
              <label style={lbl}>Email</label>
              <input className="input" type="email" placeholder="email@example.com" value={form.clientEmail} onChange={(e) => set('clientEmail', e.target.value)} />
            </div>
            <div className="form-group" style={{ gridColumn: 'span 2' }}>
              <label style={lbl}>Address</label>
              <input className="input" placeholder="Client address..." value={form.address} onChange={(e) => set('address', e.target.value)} />
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => setShowGst((v) => !v)}>
            {showGst ? '▲' : '▼'} GST / PAN / Credit Details (optional)
          </button>
          {showGst && (
            <div style={{ ...fieldGrid, marginTop: 8 }}>
              <div className="form-group" style={{ flex: 1 }}><label style={lbl}>GST No.</label><input className="input" value={form.gstNo} onChange={(e) => set('gstNo', e.target.value)} /></div>
              <div className="form-group" style={{ flex: 1 }}><label style={lbl}>PAN</label><input className="input" value={form.pan} onChange={(e) => set('pan', e.target.value)} /></div>
              <div className="form-group" style={{ flex: 1 }}><label style={lbl}>Credit ₹</label><input className="input" type="number" min="0" value={form.creditLimit} onChange={(e) => set('creditLimit', e.target.value)} /></div>
            </div>
          )}
        </JobSection>

        {/* JOB DETAILS */}
        <JobSection icon="🗒" title="Job Details">
          {/* A card written before the line table, reopened. The lines are
              the work now, but this one has none and its words would
              otherwise vanish from the screen — kept on save either way, so
              showing them is the difference between a card that still says
              what it is for and one that looks blank. Add a line and the
              lines take over.  */}
          {!items.length && String(form.work || '').trim() && (
            <div data-testid="job-legacy-work"
              style={{ marginBottom: 10, padding: '8px 10px', borderRadius: 8, background: 'var(--surface2)', fontSize: 12.5 }}>
              <span style={{ color: 'var(--text3)' }}>Work: </span>{form.work}
            </div>
          )}
          {/* Who sold it and anything special about it — above the lines,
              because they are about the JOB and the lines are the detail. */}
          <div style={fieldGrid}>
            <div className="form-group">
              <label style={lbl}>Sales Person</label>
              <input className="input" list="np-salespeople" placeholder="Sales person ka naam" value={form.salesPerson} onChange={(e) => set('salesPerson', e.target.value)} />
              <datalist id="np-salespeople">{salespeople.map((u) => <option key={idOf(u)} value={u.name || u.email} />)}</datalist>
            </div>
            <div className="form-group" style={{ gridColumn: 'span 2' }}>
              <label style={lbl}>Special Notes</label>
              <input className="input" placeholder="Any special instructions..." value={form.notes} onChange={(e) => set('notes', e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label style={lbl}>🛍 Products/Items (optional — product list se select karein)</label>
            <div className="flex gap-2">
              <div style={{ position: 'relative', flex: 1 }}>
                <input
                  className="input"
                  style={{ width: '100%' }}
                  data-testid="product-search"
                  placeholder="🔍 Type to search, or a new product name"
                  value={prodSearch}
                  onFocus={() => setProdOpen(true)}
                  onChange={(e) => { setProdSearch(e.target.value); setPicked(null); setProdOpen(true); }}
                  onKeyDown={(e) => { if (e.key === 'Escape') setProdOpen(false); }}
                />
                {prodOpen && (
                  <div
                    className="card"
                    data-testid="product-list"
                    style={{ position: 'absolute', zIndex: 6, left: 0, right: 0, top: '100%', marginTop: 2, padding: 0, maxHeight: 220, overflow: 'auto' }}
                  >
                    {prodMatches.slice(0, 50).map((p) => (
                      <div
                        key={idOf(p)}
                        data-testid="product-option"
                        onMouseDown={(e) => { e.preventDefault(); choose(p); }}
                        style={{ padding: '7px 10px', cursor: 'pointer', borderBottom: '1px solid var(--border)', fontSize: 13 }}
                      >
                        {p.name || p.title}
                      </div>
                    ))}
                    {!prodMatches.length && !canAddProd && (
                      <div style={{ padding: '8px 10px', fontSize: 12.5, color: 'var(--text3)' }}>No product matches that.</div>
                    )}
                    {canAddProd && (
                      <div
                        data-testid="product-add-new"
                        onMouseDown={(e) => { e.preventDefault(); addNewProduct(); }}
                        style={{ padding: '8px 10px', cursor: 'pointer', fontSize: 12.5, fontWeight: 600, color: 'var(--primary, #2563EB)', background: 'var(--surface2)' }}
                      >
                        {addingProd ? 'Adding…' : `+ Add "${prodSearch.trim()}" to your products`}
                        <span style={{ display: 'block', fontWeight: 400, fontSize: 11, color: 'var(--text3)' }}>
                          so it is on the list next time
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <input className="input" style={{ width: 70 }} type="number" min="1" placeholder="Qty" value={prodQty} onChange={(e) => setProdQty(e.target.value)} />
              <button type="button" className="btn btn-primary btn-sm" onClick={addItem}>+ Add</button>
            </div>
            {/* Clicking away closes the list without stealing the click that
                chose an option (hence onMouseDown above). */}
            {prodOpen && (
              <div onClick={() => setProdOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 5 }} />
            )}
            {/* The lines, laid out as they are on the bill — so what is
                quoted here is what gets billed, and the catalog link that
                moves stock survives the trip. Everything but the name is
                optional: a job that is just "500 visiting cards" fills in
                Qty and nothing else. */}
            {/* The shop's own job-sheet, column for column — the same table
                the bill uses, because a card and the bill raised from it are
                read side by side and a line typed on one is the line billed
                on the other.

                Tax is here too: the sheet carries it, and a rate agreed at
                the counter travels to the bill instead of being decided
                again. Width and Weight are both columns — the sheet's second
                size column is labelled Weight but its arithmetic is a WIDTH,
                and a shop that really does quote by weight needs somewhere
                to put it. Width feeds the area; Weight is recorded only. */}
            <div style={{ marginTop: 8, overflowX: 'auto' }} data-testid="job-lines">
              <table className="line-table" style={{ minWidth: 1360 }}>
                <colgroup>
                  <col style={{ width: 44 }} />
                  <col style={{ width: 118 }} />
                  <col />
                  <col style={{ width: 62 }} />
                  <col style={{ width: 62 }} />
                  <col style={{ width: 66 }} />
                  <col style={{ width: 84 }} />
                  <col style={{ width: 92 }} />
                  <col style={{ width: 84 }} />
                  <col style={{ width: 92 }} />
                  <col style={{ width: 88 }} />
                  <col style={{ width: 74 }} />
                  <col style={{ width: 82 }} />
                  <col style={{ width: 92 }} />
                  <col style={{ width: 34 }} />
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
                    <th className="lt-r">Rate</th>
                    <th className="lt-r">Amount</th>
                    <th>HSN Code</th>
                    <th className="lt-r">Tax</th>
                    <th className="lt-r">Tax Amt</th>
                    <th className="lt-r">G Total</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((it, i) => {
                    const amt = lineGross(it);
                    const tax = round2((amt * (Number(it.taxRate) || 0)) / 100);
                    return (
                    <tr key={i} data-testid="job-line">
                      <td className="lt-c lt-muted" style={{ paddingTop: 10 }}>{i + 1}</td>
                      <td>
                        <JobCategorySelect testId="job-line-category"
                          value={it.jobCategory} onChange={(v) => setLine(i, 'jobCategory', v)} />
                      </td>
                      <td>
                        <input className="input" data-testid="job-line-name"
                          placeholder="Particular" value={it.name || ''}
                          onChange={(e) => setLine(i, 'name', e.target.value)} />
                        {/* Printed under the item name on the bill, so it is
                            typed under the item name here too. */}
                        <input className="input" data-testid="job-line-description" style={{ fontSize: 11.5 }}
                          placeholder="Description (optional)" value={it.description || ''}
                          onChange={(e) => setLine(i, 'description', e.target.value)} />
                      </td>
                      <td>
                        <input className="input input-num" data-testid="job-line-length" type="number" min="0" step="any"
                          placeholder="L" value={it.length || ''} onChange={(e) => setLine(i, 'length', e.target.value)} />
                      </td>
                      <td>
                        <input className="input input-num" data-testid="job-line-width" type="number" min="0" step="any"
                          placeholder="W" title="This is what the area is taken from"
                          value={it.width || ''} onChange={(e) => setLine(i, 'width', e.target.value)} />
                      </td>
                      <td>
                        <input className="input input-num" data-testid="job-line-qty" type="number" min="0" step="any"
                          placeholder="Qty" value={it.qty} onChange={(e) => setLine(i, 'qty', e.target.value)} />
                      </td>
                      {/* DERIVED, never typed — so the figure on the card
                          cannot disagree with the numbers it came from. */}
                      <td className="lt-r" data-testid="job-line-area" style={{ paddingTop: 10, fontSize: 12.5 }}>
                        {lineArea(it) > 0 ? lineArea(it) : <span className="lt-muted">—</span>}
                      </td>
                      <td>
                        <UnitSelect testId="job-line-unit" value={it.unit} onChange={(v) => setLine(i, 'unit', v)} />
                      </td>
                      <td>
                        <input className="input input-num" data-testid="job-line-rate" type="number" min="0" step="any"
                          placeholder="Rate" value={it.rate || ''} onChange={(e) => setLine(i, 'rate', e.target.value)} />
                        {/* Which figure the rate multiplies. Offered only once
                            the line HAS an area, because "× Area" against no
                            area would price it at zero. */}
                        <select className="input" data-testid="job-line-rate-on" style={{ fontSize: 11 }}
                          title="Is the price per piece, or per unit of area?"
                          disabled={lineArea(it) <= 0}
                          value={it.rateOn === 'area' && lineArea(it) > 0 ? 'area' : 'qty'}
                          onChange={(e) => setLine(i, 'rateOn', e.target.value)}>
                          <option value="qty">× Qty</option>
                          <option value="area">× Area</option>
                        </select>
                      </td>
                      <td className="lt-amt" style={{ paddingTop: 10 }} data-testid="job-line-amount">
                        {inrPlain(amt)}
                      </td>
                      <td>
                        {/* The bill needs it and the catalog often knows it,
                            so it is filled in here rather than retyped there. */}
                        <input className="input" data-testid="job-line-hsn"
                          placeholder="HSN" value={it.hsn || ''}
                          onChange={(e) => setLine(i, 'hsn', e.target.value)} />
                      </td>
                      <td>
                        {/* Blank is the honest default: a card is what was
                            agreed, and plenty are agreed before anyone decides
                            whether the bill carries GST. Set here, it travels
                            to the bill rather than being decided twice. */}
                        <select className="input" data-testid="job-line-tax" style={{ fontSize: 12 }}
                          title="GST on this line, carried to the bill"
                          value={it.taxRate === '' || it.taxRate == null ? '' : String(it.taxRate)}
                          onChange={(e) => setLine(i, 'taxRate', e.target.value)}>
                          <option value="">—</option>
                          {JOB_GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                        </select>
                      </td>
                      <td className="lt-r" data-testid="job-line-tax-amt" style={{ paddingTop: 10, fontSize: 12.5 }}>
                        {tax > 0 ? inrPlain(tax) : <span className="lt-muted">—</span>}
                      </td>
                      <td className="lt-amt" style={{ paddingTop: 10 }} data-testid="job-line-gtotal">
                        {inrPlain(round2(amt + tax))}
                      </td>
                      <td className="lt-c" style={{ paddingTop: 8 }}>
                        <button type="button" className="btn btn-ghost btn-xs" title="Remove this line"
                          onClick={() => setItems((a) => a.filter((_, idx) => idx !== i))}>×</button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}>
                      {/* The bill lets a line be typed straight in; so does
                          this. The search above is the way to a CATALOG item
                          — which is what carries stock — but work nobody
                          stocks is still work. */}
                      <button type="button" className="btn btn-ghost btn-sm" data-testid="job-add-line"
                        style={{ color: 'var(--primary, #2563EB)' }}
                        onClick={() => setItems((a) => [...a, blankLine()])}>
                        + Add line
                      </button>
                    </td>
                    <td colSpan={3} className="lt-r">Items subtotal</td>
                    <td className="lt-r" data-testid="job-lines-qty">
                      {round2(items.reduce((a, it) => a + Math.max(0, Number(it.qty) || 0), 0))}
                    </td>
                    <td />
                    <td />
                    <td />
                    <td className="lt-amt" data-testid="job-lines-total">{inrPlain(allLinesTotal)}</td>
                    <td />
                    <td />
                    <td className="lt-r" data-testid="job-lines-tax">{inrPlain(allLinesTax)}</td>
                    <td className="lt-amt" data-testid="job-lines-gtotal">{inrPlain(allLinesGross)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
          {/* Order value and what was taken up front. Part of the job card in
              the data model all along, but there was nowhere to enter them —
              they only survived an edit. Without the amount a job raised from a
              shop visit records a ₹0 order, which is exactly the number the
              rep's own dashboard adds up. The invoice later carries the real
              money; this is what was agreed at the shop. */}
          <div style={fieldGrid}>
            {/* What the job is worth is the table's G Total — typing it a
                second time here only gave the two a way to disagree. Shown,
                not typed, because the shop visit's order value and the rep's
                dashboard both read it and a blank would read as a ₹0 order. */}
            <div className="form-group">
              <label style={lbl}>Order Amount ₹</label>
              <div data-testid="job-amount" className="input"
                style={{ display: 'flex', alignItems: 'center', fontWeight: 700, background: 'var(--surface2)' }}>
                ₹{inrPlain(orderAmount)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                {namedItems.length && hasAnyLineRate ? 'From the lines above, with tax.' : 'Add a priced line and this fills in.'}
              </div>
            </div>
            <div className="form-group">
              <label style={lbl}>Advance ₹</label>
              <input className="input" type="number" min="0" step="0.01" placeholder="0" data-testid="job-advance"
                value={form.advance} onChange={(e) => set('advance', e.target.value)} />
              {orderAmount > 0 && advanceVal > orderAmount && (
                <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 2 }}>
                  Advance exceeds Order Amount (₹{inrPlain(orderAmount)}).
                </div>
              )}
            </div>
            <div className="form-group">
              <label style={lbl}>Balance Due ₹</label>
              <div data-testid="job-balance" className="input"
                style={{ display: 'flex', alignItems: 'center', fontWeight: 700, background: 'var(--surface2)', color: balanceDue > 0 ? 'var(--text)' : 'var(--green)' }}>
                ₹{inrPlain(balanceDue)}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                Order Amount minus Advance
              </div>
            </div>
          </div>

          <div style={fieldGrid}>
            <div className="form-group">
              <label style={lbl}>Delivery Date *
                <button type="button" className="btn btn-ghost btn-xs" style={{ marginLeft: 6 }} onClick={suggestDate}><Icon name="Zap" /> AI Suggest</button>
              </label>
              <input className="input" type="date" value={form.deliveryDate} onChange={(e) => set('deliveryDate', e.target.value)} />
            </div>
            <div className="form-group">
              <label style={lbl}>Delivery Time</label>
              <div className="flex gap-2">
                <select className="input" value={dh} onChange={(e) => setDh(e.target.value)}>
                  <option value="">Hr</option>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
                <select className="input" value={dm} onChange={(e) => setDm(e.target.value)}>
                  <option value="">Min</option>
                  {['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'].map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <select className="input" value={dap} onChange={(e) => setDap(e.target.value)}>
                  <option value="AM">AM</option>
                  <option value="PM">PM</option>
                </select>
              </div>
              {(dh !== '' && dm !== '') ? (
                <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>
                  Delivery by <b>{dh}:{dm} {dap}</b>
                </div>
              ) : null}
            </div>
          </div>
          <div style={fieldGrid}>
            <div className="form-group">
              <label style={lbl}>Priority</label>
              <select className="input" value={form.priority} onChange={(e) => set('priority', e.target.value)}>
                <option value="normal">Normal</option>
                <option value="urgent">⚡ Urgent</option>
                <option value="most_urgent">🔥 Most Urgent</option>
              </select>
            </div>
            <div className="form-group">
              <label style={lbl}>Design Required?</label>
              <select className="input" value={form.designNeeded} onChange={(e) => {
                const v = e.target.value;
                set('designNeeded', v);
                if (v === 'no') set('designerId', '');
              }}>
                <option value="yes">Yes — Design banana hai</option>
                <option value="no">No — Ready design (→ Job Setter)</option>
              </select>
            </div>
          </div>
          {form.designNeeded === 'yes' && (
            <div className="form-group" style={wideField}>
              <label style={lbl}>Assign Designer (optional)</label>
              <select className="input" value={form.designerId || ''} onChange={(e) => set('designerId', e.target.value)}>
                <option value="">Broadcast to All Designers (Open Pool)</option>
                {designers.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
          )}
          <div style={fieldGrid}>
            <div className="form-group">
              <label style={lbl}>Event Type</label>
              <input className="input" placeholder="e.g. Wedding, Birthday, Corporate" value={form.eventType} onChange={(e) => set('eventType', e.target.value)} />
            </div>
            <div className="form-group">
              <label style={lbl}>Bill Number (optional)
                <button type="button" className="btn btn-ghost btn-xs" style={{ marginLeft: 6 }} onClick={autoBill}><Icon name="Zap" /> Auto</button>
              </label>
              <input className="input" placeholder="e.g. BILL-001" value={form.billNumber} onChange={(e) => set('billNumber', e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label style={lbl}>📎 Reference Images (optional)</label>
            <input id="np-images" type="file" accept="image/jpeg,image/png" multiple style={{ display: 'none' }} onChange={onPickImages} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => document.getElementById('np-images').click()} disabled={uploading || attachments.length >= 3}>
              {uploading ? 'Uploading…' : `🖼 Click to add images (max 3, JPG/PNG)`}
            </button>
            {attachments.length > 0 && (
              <div className="flex gap-2" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                {attachments.map((u, i) => (
                  <div key={i} style={{ position: 'relative' }}>
                    <img src={u} alt="ref" style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)' }} />
                    <button aria-label="Remove" type="button" onClick={() => setAttachments((a) => a.filter((_, idx) => idx !== i))}
                      style={{ position: 'absolute', top: -6, right: -6, background: 'var(--red)', color: '#fff', border: 'none', borderRadius: '50%', width: 18, height: 18, fontSize: 11, cursor: 'pointer' }}><Icon name="X" size={14} /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </JobSection>

        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost flex-1" onClick={onClose}>{t('cancel')}</button>
          <button type="submit" className="btn btn-primary flex-1" disabled={busy}>{busy ? '…' : `✅ ${t('create')}`}</button>
        </div>
      </form>
    </div>,
    document.body
  );
}

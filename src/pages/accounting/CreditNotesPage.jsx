/**
 * Credit Notes — lists all credit notes and allows issuing new ones against
 * existing GST invoices. Posts reverse ledger entries automatically.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { returnFromDocument } from '../../utils/documentNavigation';
import { accountingApi, dbApi, describeError } from '../../services/api';
import { showToast } from '../../components/common/toast';
import { useT } from '../../i18n/LanguageContext';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';
import InvoiceDocument from '../../components/common/InvoiceDocument';
import CreateInvoiceFlow from '../../components/common/CreateInvoiceFlow';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;
const today = () => new Date().toISOString().slice(0, 10);

const S = {
  title:    { en: 'Credit Notes', hi: 'क्रेडिट नोट', hinglish: 'Credit Notes' },
  newCN:    { en: 'New Credit Note', hinglish: 'New Credit Note' },
  creditNo: { en: 'Credit No', hinglish: 'Credit No' },
  date:     { en: 'Date', hinglish: 'Date', gu: 'તારીખ', mr: 'तारीख' },
  invoice:  { en: 'Invoice', hinglish: 'Invoice', gu: 'ઇન્વોઇસ', mr: 'बीजक' },
  client:   { en: 'Client', hinglish: 'Client', gu: 'ગ્રાહક', mr: 'ग्राहक' },
  amount:   { en: 'Amount', hinglish: 'Amount', gu: 'રકમ', mr: 'रक्कम' },
  reason:   { en: 'Reason', hinglish: 'Reason', gu: 'કારણ', mr: 'कारण' },
  total:    { en: 'Total', hinglish: 'Total', gu: 'કુલ', mr: 'एकूण' },
  count:    { en: 'Notes', hinglish: 'Notes', gu: 'નોંધો', mr: 'नोंदी' },
  save:     { en: 'Issue Credit Note', hinglish: 'Issue Credit Note' },
  cancel:   { en: 'Cancel', hinglish: 'Cancel', gu: 'રદ કરો', mr: 'रद्द करा', mwr: 'रद्द करो' },
  del:      { en: 'Delete', hi: 'हटाएँ', hinglish: 'Delete', gu: 'મિટાવો', mr: 'हटवा' },
  delAsk:   {
    en: 'Delete credit note {no} for {amt}?\n\nThe customer will owe that amount again on {inv}, and the ledger entry is reversed. This cannot be undone.',
    hi: 'क्रेडिट नोट {no} ({amt}) हटाएँ?\n\nग्राहक को {inv} पर यह राशि फिर से देनी होगी, और लेजर एंट्री पलट दी जाएगी। यह वापस नहीं होगा।',
    hinglish: 'Credit note {no} ({amt}) delete karein?\n\nCustomer ko {inv} par yeh amount dobara dena hoga, aur ledger entry reverse hogi. Wapas nahi hoga.',
  },
  deleted:  { en: 'Credit note deleted', hi: 'क्रेडिट नोट हट गया', hinglish: 'Credit note delete ho gaya' },
  delFail:  { en: 'Could not delete that credit note', hi: 'क्रेडिट नोट नहीं हटा', hinglish: 'Credit note delete nahi hua' },
  close:    { en: 'Close', hinglish: 'Close', gu: 'બંધ', mr: 'बंद' },
  noCN:     { en: 'No credit notes issued yet.', hinglish: 'No credit notes yet.' },
  selectInvoice: { en: 'Select Invoice', hinglish: 'Select Invoice' },
  creditAmount:  { en: 'Credit Amount (₹)', hinglish: 'Credit Amount' },
  search:   { en: 'Search…', hinglish: 'Search…' },
  reasonPH: { en: 'e.g. Goods returned, pricing error', hinglish: 'Reason' },
  taxable:  { en: 'Taxable', hinglish: 'Taxable' },
  cgst:     { en: 'CGST', hinglish: 'CGST' },
  sgst:     { en: 'SGST', hinglish: 'SGST' },
  igst:     { en: 'IGST', hinglish: 'IGST' },
};

export default function CreditNotesPage() {
  const t = useT(S);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const viewId = searchParams.get('view');
  const openedViewRef = useRef(null);
  const [notes, setNotes] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [q, setQ] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [viewingDoc, setViewingDoc] = useState(null);
  const [editingDoc, setEditingDoc] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const buildCreditDoc = async (cn) => {
    let orig = invoices.find((x) => x.id === cn.invoiceId) || {};
    if (cn.invoiceId && !orig.company) {
      try {
        const fetched = await dbApi.get('invoices', cn.invoiceId);
        if (fetched) orig = { ...orig, ...fetched };
      } catch {}
    }
    const totalTaxAmt = round2((Number(cn.cgst) || 0) + (Number(cn.sgst) || 0) + (Number(cn.igst) || 0));
    const items = (Array.isArray(cn.items) ? cn.items : []).map((it) => {
      const qty = Number(it.qty) || 1;
      const rate = Number(it.rate ?? it.amount) || 0;
      const amt = it.amount != null ? Number(it.amount) : round2(qty * rate);
      const taxRate = Number(it.taxRate ?? it.gstRate ?? orig.gstRate ?? 0);
      const tax = it.tax != null ? Number(it.tax) : round2((amt * taxRate) / 100);
      return { ...it, qty, rate, amount: amt, taxable: amt, taxRate, tax };
    });
    const firstRate = items.find((i) => i.taxRate > 0)?.taxRate || orig.gstRate || 0;
    const parts = String(cn.creditNo || '').match(/^(.*)-(\d+)$/);
    return {
      ...orig,
      id: cn.id,
      invoiceId: cn.invoiceId,
      type: 'credit_note',
      docTitle: 'CREDIT NOTE',
      invoiceNo: cn.creditNo,
      invoicePrefix: parts ? parts[1] : 'CRN',
      invoiceNumber: parts ? parts[2] : cn.creditNo,
      date: cn.date,
      dueDate: null,
      poNumber: cn.referenceNo || orig.poNumber || cn.invoiceNo || '',
      notes: cn.notes || cn.reason || '',
      clientName: cn.clientName || orig.clientName || '',
      items,
      subtotal: cn.subtotal ?? round2(items.reduce((s, i) => s + i.amount, 0)),
      taxableValue: cn.subtotal ?? round2(items.reduce((s, i) => s + i.amount, 0)),
      cgst: cn.cgst || 0,
      sgst: cn.sgst || 0,
      igst: cn.igst || 0,
      roundOff: cn.roundOff || 0,
      total: cn.total || 0,
      gstRate: firstRate,
      nonGst: orig.type === 'cash' || totalTaxAmt === 0,
      status: cn.status || 'confirmed',
    };
  };

  const openEditCredit = async (cn) => {
    setEditingDoc(await buildCreditDoc(cn));
  };

  const reloadNotes = () => {
    accountingApi.creditNotes({ kind: 'credit_note' }).then(setNotes).catch(() => setNotes([]));
  };

  const openCreditDoc = async (cn) => {
    let orig = invoices.find((x) => x.id === cn.invoiceId) || {};
    if (cn.invoiceId && !orig.company) {
      try {
        const fetched = await dbApi.get('invoices', cn.invoiceId);
        if (fetched) orig = { ...orig, ...fetched };
      } catch {}
    }
    const totalTaxAmt = round2((Number(cn.cgst) || 0) + (Number(cn.sgst) || 0) + (Number(cn.igst) || 0));
    const items = (Array.isArray(cn.items) ? cn.items : []).map((it) => {
      const qty = Number(it.qty) || 1;
      const rate = Number(it.rate ?? it.amount) || 0;
      const amt = it.amount != null ? Number(it.amount) : round2(qty * rate);
      const taxRate = Number(it.taxRate ?? it.gstRate ?? orig.gstRate ?? 0);
      const tax = it.tax != null ? Number(it.tax) : round2((amt * taxRate) / 100);
      return { ...it, qty, rate, amount: amt, taxable: amt, taxRate, tax };
    });
    const firstRate = items.find((i) => i.taxRate > 0)?.taxRate || orig.gstRate || 0;
    setViewingDoc({
      ...orig,
      id: cn.id,
      type: 'credit_note',
      docTitle: 'CREDIT NOTE',
      invoiceNo: cn.creditNo,
      date: cn.date,
      dueDate: null,
      poNumber: orig.poNumber || cn.invoiceNo || '',
      clientName: cn.clientName || orig.clientName || '',
      items,
      subtotal: cn.subtotal ?? round2(items.reduce((s, i) => s + i.amount, 0)),
      taxableValue: cn.subtotal ?? round2(items.reduce((s, i) => s + i.amount, 0)),
      cgst: cn.cgst || 0,
      sgst: cn.sgst || 0,
      igst: cn.igst || 0,
      roundOff: cn.roundOff || 0,
      total: cn.total || 0,
      gstRate: firstRate,
      nonGst: orig.type === 'cash' || totalTaxAmt === 0,
      status: cn.status || 'confirmed',
    });
  };

  const downloadCreditPdf = async () => {
    if (!viewingDoc || pdfBusy) return;
    setPdfBusy(true);
    try {
      const { downloadInvoicePdf } = await import('../../components/common/invoicePdf');
      const safe = (v) => String(v == null ? '' : v).replace(/[\\/:*?"<>|]+/g, '-').trim();
      const fname = [safe(viewingDoc.clientName), safe(viewingDoc.invoiceNo)].filter(Boolean).join(' - ') || 'Credit Note';
      await downloadInvoicePdf(viewingDoc, 1, fname);
    } catch {
      showToast('Could not build PDF. Use Print instead.', 'error');
    } finally {
      setPdfBusy(false);
    }
  };

  /**
   * Undo a credit note raised by mistake.
   *
   * A correction can itself be wrong — the wrong invoice, the wrong figure,
   * or one raised twice — and the only remedy was a DEBIT note cancelling it
   * out, which leaves two wrong documents on the customer's statement
   * instead of none.
   *
   * Named in full before anything happens, because the customer owes the
   * amount again the moment it goes and the next statement they see will be
   * different.
   */
  const remove = async (cn) => {
    const ask = t('delAsk')
      .replace('{no}', cn.creditNo || 'this note')
      .replace('{amt}', inr(cn.total))
      .replace('{inv}', cn.invoiceNo || 'the invoice');
    if (!window.confirm(ask)) return;
    setDeleting(cn.id);
    try {
      await accountingApi.deleteCreditNote(cn.id);
      showToast(t('deleted'), 'success');
      // A delete the user just asked for should not wait on a reload to
      // disappear from the list in front of them.
      setNotes((prev) => (Array.isArray(prev) ? prev.filter((r) => r.id !== cn.id) : prev));
    } catch (e) {
      showToast(describeError(e, t('delFail')), 'error');
    } finally { setDeleting(null); }
  };

  const load = () => {
    accountingApi.creditNotes({ kind: 'credit_note' }).then(setNotes).catch(() => setNotes([]));
    accountingApi.ledger().then((list) => {
      // Get unpaid/partial invoices
      accountingApi.gstReport({}).then((r) => {
        const paid = new Set();
        (r.rows || []).forEach(() => {}); // we need full invoice list
      }).catch(() => {});
    }).catch(() => {});
    // Fetch invoices for the dropdown
    import('../../services/api').then(({ default: api }) => {});
  };

  useEffect(() => {
    accountingApi.creditNotes({ kind: 'credit_note' }).then(setNotes).catch(() => setNotes([]));
    // We need invoice list — use the ledger endpoint which has all clients/invoices
    // Actually, let's fetch from a lightweight endpoint. The gst-report has invoice data.
    accountingApi.gstReport({}).then((r) => {
      // Build invoice list from GST report rows — but we need invoice IDs too.
      // Let's use the realtime db directly for the invoice list.
    }).catch(() => {});
    // Simplest: read invoices from the realtime db
    import('../../services/realtime').then(({ ref, onValue, db }) => {
      const unsub = onValue(ref(db, 'mpw/invoices'), (snap) => {
        const data = snap.val() || {};
        const list = Object.entries(data).map(([id, v]) => ({ id, ...v }))
          .filter((i) => i.type !== 'proforma' && i.status !== 'void');
        setInvoices(list);
      });
      return unsub;
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!viewId || openedViewRef.current === viewId || !notes.length) return;
    const match = notes.find((n) => n.id === viewId);
    if (match) {
      openedViewRef.current = viewId;
      openCreditDoc(match);
    }
  }, [viewId, notes]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    if (!q) return notes;
    const s = q.toLowerCase();
    return notes.filter((n) => (n.creditNo || '').toLowerCase().includes(s) || (n.clientName || '').toLowerCase().includes(s) || (n.invoiceNo || '').toLowerCase().includes(s));
  }, [notes, q]);

  const totalAll = round2(notes.reduce((s, n) => s + (Number(n.total) || 0), 0));

  if (viewingDoc) {
    return (
      <div>
        <div className="flex items-center justify-between mb-3 no-print" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
            setViewingDoc(null);
            if (location.state?.from) returnFromDocument(navigate, location, '/accounting/credit-notes');
            else if (viewId) setSearchParams({}, { replace: true });
          }}>
            ← Back to Credit Notes
          </button>
          <div className="flex" style={{ gap: 8 }}>
            {viewingDoc.status !== 'cancelled' && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditingDoc(viewingDoc)}>
                ✏️ Edit
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={downloadCreditPdf} disabled={pdfBusy}>
              {pdfBusy ? '⏳ Preparing…' : '⬇ Download PDF'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
              🖨 Print PDF
            </button>
          </div>
        </div>
        <InvoiceDocument invoice={viewingDoc} copies={1} />
        {editingDoc && (
          <CreateInvoiceFlow
            invoice={editingDoc}
            forceType="credit_note"
            onClose={() => setEditingDoc(null)}
            onCreated={() => { setEditingDoc(null); setViewingDoc(null); reloadNotes(); }}
          />
        )}
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>{t('title')}</h2>
        <button className="btn btn-primary" onClick={() => setShowForm(true)}>+ {t('newCN')}</button>
      </div>

      <KpiGrid>
        <Kpi label={t('count')} value={notes.length} icon="📝" color="var(--text)" />
        <Kpi label={t('total')} value={inr(totalAll)} icon="💰" color="var(--amber)" />
      </KpiGrid>

      <input type="text" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)}
        style={{ width: '100%', maxWidth: 320, padding: '7px 12px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13, marginBottom: 12, boxSizing: 'border-box' }} />

      {filtered.length === 0 ? (
        <div style={{ color: 'var(--text3)', fontSize: 13, padding: '24px 0', textAlign: 'center' }}>{t('noCN')}</div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'auto' }}>
          <table className="table table-sm" style={{ minWidth: 600, margin: 0 }}>
            <thead>
              <tr>
                <th>{t('creditNo')}</th>
                <th>{t('date')}</th>
                <th>{t('invoice')}</th>
                <th>{t('client')}</th>
                <th style={{ textAlign: 'right' }}>{t('amount')}</th>
                <th>{t('reason')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((cn) => (
                <tr key={cn.id}>
                  <td style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 600 }}>
                    <button
                      type="button"
                      onClick={() => openCreditDoc(cn)}
                      style={{ background: 'none', border: 'none', padding: 0, color: 'var(--primary, #2563EB)', fontWeight: 700, fontFamily: 'monospace', cursor: 'pointer' }}
                    >
                      {cn.creditNo}
                    </button>
                  </td>
                  <td style={{ fontSize: 12 }}>{cn.date}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{cn.invoiceNo}</td>
                  <td>{cn.clientName || '—'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: 'var(--amber)' }}>{inr(cn.total)}</td>
                  <td style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>{cn.reason || '—'}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => openCreditDoc(cn)} style={{ marginRight: 6 }}>
                      👁 View / PDF
                    </button>
                    {cn.status !== 'cancelled' && (
                      <button type="button" className="btn btn-ghost btn-xs" onClick={() => openEditCredit(cn)} style={{ marginRight: 6 }}>
                        ✏️ Edit
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-xs" data-testid="cn-delete"
                      style={{ color: 'var(--red)' }} disabled={deleting === cn.id}
                      onClick={() => remove(cn)}>
                      {deleting === cn.id ? '…' : t('del')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700, borderTop: '2px solid var(--border)' }}>
                <td colSpan={4}>{t('total')}</td>
                <td style={{ textAlign: 'right', color: 'var(--amber)' }}>{inr(totalAll)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {showForm && (
        <CreateInvoiceFlow
          forceType="credit_note"
          onClose={() => setShowForm(false)}
          onCreated={() => { setShowForm(false); reloadNotes(); }}
        />
      )}
      {editingDoc && (
        <CreateInvoiceFlow
          invoice={editingDoc}
          forceType="credit_note"
          onClose={() => setEditingDoc(null)}
          onCreated={() => { setEditingDoc(null); reloadNotes(); }}
        />
      )}
    </div>
  );
}

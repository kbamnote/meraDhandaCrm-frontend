/**
 * Debit Notes — lists all customer & supplier debit notes, supports ?view=<id>,
 * A4 DEBIT NOTE view/print/PDF, Edit, Delete, and CreateInvoiceFlow.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { returnFromDocument } from '../../utils/documentNavigation';
import { ref, onValue, db } from '../../services/realtime';
import { accountingApi, dbApi, describeError } from '../../services/api';
import { showToast } from '../../components/common/toast';
import { useT } from '../../i18n/LanguageContext';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';
import InvoiceDocument from '../../components/common/InvoiceDocument';
import CreateInvoiceFlow from '../../components/common/CreateInvoiceFlow';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;

const S = {
  title:    { en: 'Debit Notes', hi: 'डेबिट नोट', hinglish: 'Debit Notes' },
  newDN:    { en: 'New Debit Note', hi: 'नया डेबिट नोट', hinglish: 'Naya Debit Note' },
  debitNo:  { en: 'Debit No', hi: 'डेबिट नंबर', hinglish: 'Debit No' },
  date:     { en: 'Date', hi: 'दिनांक', hinglish: 'Date', gu: 'તારીખ', mr: 'तारीख' },
  invoice:  { en: 'Bill / Invoice', hi: 'बिल / इनवॉइस', hinglish: 'Bill / Invoice' },
  client:   { en: 'Party', hi: 'पार्टी', hinglish: 'Party' },
  amount:   { en: 'Amount', hi: 'राशि', hinglish: 'Amount', gu: 'રકમ', mr: 'रक्कम' },
  reason:   { en: 'Reason', hi: 'कारण', hinglish: 'Reason', gu: 'કારણ', mr: 'कारण' },
  total:    { en: 'Total', hi: 'कुल', hinglish: 'Total', gu: 'કુલ', mr: 'एकूण' },
  count:    { en: 'Notes', hi: 'नोट', hinglish: 'Notes', gu: 'નોંધો', mr: 'नोंदी' },
  del:      { en: 'Delete', hi: 'हटाएँ', hinglish: 'Delete', gu: 'મિટાવો', mr: 'हटवा' },
  delAsk:   {
    en: 'Delete debit note {no} for {amt}?\n\nIts ledger entry will be reversed. This cannot be undone.',
    hi: 'डेबिट नोट {no} ({amt}) हटाएँ?\n\nइसकी लेजर एंट्री पलट दी जाएगी। यह वापस नहीं होगा।',
    hinglish: 'Debit note {no} ({amt}) delete karein?\n\nIski ledger entry reverse hogi. Wapas nahi hoga.',
  },
  deleted:  { en: 'Debit note deleted', hi: 'डेबिट नोट हट गया', hinglish: 'Debit note delete ho gaya' },
  delFail:  { en: 'Could not delete that debit note', hi: 'डेबिट नोट नहीं हटा', hinglish: 'Debit note delete nahi hua' },
  noDN:     { en: 'No debit notes issued yet.', hi: 'अभी कोई डेबिट नोट नहीं।', hinglish: 'Abhi koi debit note nahi.' },
  search:   { en: 'Search…', hinglish: 'Search…' },
};

export default function DebitNotesPage() {
  const t = useT(S);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const viewId = searchParams.get('view');
  const openedViewRef = useRef(null);

  const [notes, setNotes] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [createPartyType, setCreatePartyType] = useState(null); // 'vendor' | 'client' | null
  const [q, setQ] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [viewingDoc, setViewingDoc] = useState(null);
  const [editingDoc, setEditingDoc] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const reloadNotes = () => {
    accountingApi.debitNotes().then(setNotes).catch(() => setNotes([]));
  };

  useEffect(() => {
    reloadNotes();
    const unsubInv = onValue(ref(db, 'mpw/invoices'), (snap) => {
      const data = snap.val() || {};
      setInvoices(Object.entries(data).map(([id, v]) => ({ id, ...v })));
    });
    const unsubPo = onValue(ref(db, 'mpw/purchaseOrders'), (snap) => {
      const data = snap.val() || {};
      setPurchases(Object.entries(data).map(([id, v]) => ({ id, ...v })));
    });
    return () => { unsubInv(); unsubPo(); };
  }, []);

  const buildDebitDoc = async (dn) => {
    const isVendor = dn.partyType === 'vendor' || !!dn.purchaseId;
    let orig = isVendor
      ? (purchases.find((x) => x.id === dn.purchaseId) || {})
      : (invoices.find((x) => x.id === dn.invoiceId) || {});
    if (isVendor && dn.purchaseId && !orig.items) {
      try { const fetched = await dbApi.get('purchaseOrders', dn.purchaseId); if (fetched) orig = { ...orig, ...fetched }; } catch {}
    } else if (!isVendor && dn.invoiceId && !orig.company) {
      try { const fetched = await dbApi.get('invoices', dn.invoiceId); if (fetched) orig = { ...orig, ...fetched }; } catch {}
    }
    let companySnap = orig.company || null;
    if (!companySnap) {
      try { const defs = await accountingApi.invoiceDefaults('debit_note'); companySnap = defs?.company || null; } catch {}
    }
    const totalTaxAmt = round2((Number(dn.cgst) || 0) + (Number(dn.sgst) || 0) + (Number(dn.igst) || 0));
    const items = (Array.isArray(dn.items) ? dn.items : []).map((it) => {
      const qty = Number(it.qty) || 1;
      const rate = Number(it.rate ?? it.amount) || 0;
      const amt = it.amount != null ? Number(it.amount) : round2(qty * rate);
      const taxRate = Number(it.taxRate ?? it.gstRate ?? orig.gstRate ?? 0);
      const tax = it.tax != null ? Number(it.tax) : round2((amt * taxRate) / 100);
      return { ...it, qty, rate, amount: amt, taxable: amt, taxRate, tax };
    });
    const firstRate = items.find((i) => i.taxRate > 0)?.taxRate || orig.gstRate || 0;
    const parts = String(dn.debitNo || '').match(/^(.*)-(\d+)$/);
    return {
      ...orig,
      company: companySnap || orig.company || {},
      id: dn.id,
      partyType: isVendor ? 'vendor' : 'client',
      invoiceId: dn.invoiceId || null,
      purchaseId: dn.purchaseId || null,
      type: 'debit_note',
      docTitle: 'DEBIT NOTE',
      invoiceNo: dn.debitNo,
      invoicePrefix: parts ? parts[1] : 'DBN',
      invoiceNumber: parts ? parts[2] : dn.debitNo,
      date: dn.date,
      dueDate: null,
      poNumber: dn.referenceNo || orig.poNumber || dn.purchaseNo || dn.invoiceNo || '',
      notes: dn.notes || dn.reason || '',
      clientId: (isVendor ? dn.vendorId : dn.clientId) || null,
      clientName: (isVendor ? (dn.vendorName || orig.vendorName) : (dn.clientName || orig.clientName)) || '',
      clientAddress: (isVendor ? orig.vendorAddress : orig.clientAddress) || '',
      clientPhone: (isVendor ? orig.vendorPhone : orig.clientPhone) || '',
      clientGstNo: (isVendor ? (dn.vendorGstNo || orig.vendorGstNo) : (dn.clientGstNo || orig.clientGstNo)) || '',
      items,
      subtotal: dn.subtotal ?? round2(items.reduce((s, i) => s + i.amount, 0)),
      taxableValue: dn.subtotal ?? round2(items.reduce((s, i) => s + i.amount, 0)),
      cgst: dn.cgst || 0,
      sgst: dn.sgst || 0,
      igst: dn.igst || 0,
      total: dn.total || 0,
      gstRate: firstRate,
      nonGst: dn.nonGst === true || orig.type === 'cash' || totalTaxAmt === 0,
      status: 'confirmed',
    };
  };

  const openDebitDoc = async (dn) => {
    setViewingDoc(await buildDebitDoc(dn));
  };

  const openEditDebit = async (dn) => {
    setEditingDoc(await buildDebitDoc(dn));
  };

  useEffect(() => {
    if (!viewId || openedViewRef.current === viewId || !notes.length) return;
    const match = notes.find((n) => n.id === viewId);
    if (match) {
      openedViewRef.current = viewId;
      openDebitDoc(match);
    }
  }, [viewId, notes]); // eslint-disable-line react-hooks/exhaustive-deps

  const downloadDebitPdf = async () => {
    if (!viewingDoc || pdfBusy) return;
    setPdfBusy(true);
    try {
      const { downloadInvoicePdf } = await import('../../components/common/invoicePdf');
      const safe = (v) => String(v == null ? '' : v).replace(/[\\/:*?"<>|]+/g, '-').trim();
      const fname = [safe(viewingDoc.clientName), safe(viewingDoc.invoiceNo)].filter(Boolean).join(' - ') || 'Debit Note';
      await downloadInvoicePdf(viewingDoc, 1, fname);
    } catch {
      showToast('Could not build PDF. Use Print instead.', 'error');
    } finally {
      setPdfBusy(false);
    }
  };

  const remove = async (dn) => {
    const ask = t('delAsk')
      .replace('{no}', dn.debitNo || 'this note')
      .replace('{amt}', inr(dn.total));
    if (!window.confirm(ask)) return;
    setDeleting(dn.id);
    try {
      await accountingApi.deleteDebitNote(dn.id);
      showToast(t('deleted'), 'success');
      setNotes((prev) => (Array.isArray(prev) ? prev.filter((r) => r.id !== dn.id) : prev));
    } catch (e) {
      showToast(describeError(e, t('delFail')), 'error');
    } finally { setDeleting(null); }
  };

  const filtered = useMemo(() => {
    if (!q) return notes;
    const s = q.toLowerCase();
    return notes.filter((n) =>
      (n.debitNo || '').toLowerCase().includes(s)
      || (n.vendorName || n.clientName || '').toLowerCase().includes(s)
      || (n.purchaseNo || n.invoiceNo || '').toLowerCase().includes(s)
    );
  }, [notes, q]);

  const totalAll = round2(notes.reduce((s, n) => s + (Number(n.total) || 0), 0));

  if (viewingDoc) {
    return (
      <div>
        <div className="flex items-center justify-between mb-3 no-print" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
            setViewingDoc(null);
            if (location.state?.from) returnFromDocument(navigate, location, '/accounting/debit-notes');
            else if (viewId) setSearchParams({}, { replace: true });
          }}>
            ← Back to Debit Notes
          </button>
          <div className="flex" style={{ gap: 8 }}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditingDoc(viewingDoc)}>
              ✏️ Edit
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ color: 'var(--red)' }}
              disabled={deleting === viewingDoc.id}
              onClick={async () => {
                await remove({ id: viewingDoc.id, debitNo: viewingDoc.invoiceNo, total: viewingDoc.total });
                setViewingDoc(null);
              }}
            >
              🗑 Delete
            </button>
            <button type="button" className="btn btn-sm" onClick={downloadDebitPdf} disabled={pdfBusy}>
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
            forceType="debit_note"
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
        <div className="flex" style={{ gap: 8 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setCreatePartyType('client')}>+ Customer Debit Note</button>
          <button className="btn btn-primary btn-sm" onClick={() => setCreatePartyType('vendor')}>+ Supplier Debit Note</button>
        </div>
      </div>

      <KpiGrid>
        <Kpi label={t('count')} value={notes.length} icon="📝" color="var(--text)" />
        <Kpi label={t('total')} value={inr(totalAll)} icon="💰" color="var(--amber)" />
      </KpiGrid>

      <input type="text" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)}
        style={{ width: '100%', maxWidth: 320, padding: '7px 12px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13, marginBottom: 12, boxSizing: 'border-box' }} />

      {filtered.length === 0 ? (
        <div style={{ color: 'var(--text3)', fontSize: 13, padding: '24px 0', textAlign: 'center' }}>{t('noDN')}</div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'auto' }}>
          <table className="table table-sm" style={{ minWidth: 640, margin: 0 }}>
            <thead>
              <tr>
                <th>{t('debitNo')}</th>
                <th>{t('date')}</th>
                <th>{t('invoice')}</th>
                <th>{t('client')}</th>
                <th style={{ textAlign: 'right' }}>{t('amount')}</th>
                <th>{t('reason')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((dn) => (
                <tr key={dn.id}>
                  <td style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 600 }}>
                    <button
                      type="button"
                      onClick={() => openDebitDoc(dn)}
                      style={{ background: 'none', border: 'none', padding: 0, color: 'var(--primary, #2563EB)', fontWeight: 700, fontFamily: 'monospace', cursor: 'pointer' }}
                    >
                      {dn.debitNo}
                    </button>
                  </td>
                  <td style={{ fontSize: 12 }}>{dn.date}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{dn.purchaseNo || dn.invoiceNo}</td>
                  <td>
                    {dn.vendorName || dn.clientName || '—'}
                    {dn.partyType === 'vendor' && (
                      <span style={{ marginLeft: 6, fontSize: 10, padding: '1px 6px', borderRadius: 99, background: 'rgba(37,99,235,.12)', color: '#1d4ed8', fontWeight: 600 }}>Supplier</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: 'var(--amber)' }}>{inr(dn.total)}</td>
                  <td style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>{dn.reason || '—'}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => openDebitDoc(dn)} style={{ marginRight: 6 }}>
                      👁 View / PDF
                    </button>
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => openEditDebit(dn)} style={{ marginRight: 6 }}>
                      ✏️ Edit
                    </button>
                    <button type="button" className="btn btn-ghost btn-xs" data-testid="dn-delete"
                      style={{ color: 'var(--red)' }} disabled={deleting === dn.id}
                      onClick={() => remove(dn)}>
                      {deleting === dn.id ? '…' : t('del')}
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

      {createPartyType && (
        <CreateInvoiceFlow
          party={createPartyType === 'vendor' ? { type: 'vendor' } : undefined}
          forceType="debit_note"
          onClose={() => setCreatePartyType(null)}
          onCreated={() => { setCreatePartyType(null); reloadNotes(); }}
        />
      )}
      {editingDoc && (
        <CreateInvoiceFlow
          invoice={editingDoc}
          forceType="debit_note"
          onClose={() => setEditingDoc(null)}
          onCreated={() => { setEditingDoc(null); reloadNotes(); }}
        />
      )}
    </div>
  );
}

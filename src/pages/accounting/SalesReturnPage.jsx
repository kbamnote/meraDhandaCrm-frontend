/**
 * Sales Return — /accounting/sales-returns.
 * Full accountant-grade Sales Return & Credit Note module:
 *  - Multi-status lifecycle: Draft, Pending Approval, Approved, Confirmed,
 *    Partially Refunded, Refunded, Cancelled (with reversal journal + stock).
 *  - Remaining returnable qty validation against original invoice.
 *  - Item-wise discounts, additional charges, GST (CGST/SGST/IGST), auto round-off.
 *  - Product condition: Good (restocks saleable inventory) vs Damaged/Defective
 *    (records stock movement history without inflating saleable stock).
 *  - Refund via Cash / Bank / UPI, Excel/CSV register export, A4 Print & PDF.
 */
import { useEffect, useMemo, useState } from 'react';
import { accountingApi, dbApi, describeError } from '../../services/api';
import { ref, onValue, db } from '../../services/realtime';
import { showToast } from '../../components/common/toast';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';
import InvoiceDocument from '../../components/common/InvoiceDocument';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;
const today = () => new Date().toISOString().slice(0, 10);

const STATUS_META = {
  draft:              { label: 'Draft',              bg: 'rgba(100,116,139,.14)', color: '#475569' },
  pending_approval:   { label: 'Pending Approval',   bg: 'rgba(245,158,11,.14)',  color: '#b45309' },
  approved:           { label: 'Approved',           bg: 'rgba(59,130,246,.14)',  color: '#1d4ed8' },
  confirmed:          { label: 'Confirmed',          bg: 'rgba(22,163,74,.14)',   color: '#15803d' },
  partially_refunded: { label: 'Partially Refunded', bg: 'rgba(139,92,246,.14)',  color: '#6d28d9' },
  refunded:           { label: 'Refunded',           bg: 'rgba(16,185,129,.16)',  color: '#047857' },
  cancelled:          { label: 'Cancelled',          bg: 'rgba(220,38,38,.12)',   color: '#b91c1c' },
};

function StatusBadge({ status }) {
  const s = STATUS_META[status] || STATUS_META.confirmed;
  return (
    <span style={{
      display: 'inline-block', padding: '3px 8px', borderRadius: 999,
      fontSize: 11, fontWeight: 700, background: s.bg, color: s.color, whiteSpace: 'nowrap',
    }}>
      {s.label}
    </span>
  );
}

export default function SalesReturnPage() {
  const [returns, setReturns] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [showForm, setShowForm] = useState(false);

  // Filters
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [clientFilter, setClientFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Create form state
  const [invoiceId, setInvoiceId] = useState('');
  const [selectedInv, setSelectedInv] = useState(null);
  const [returnItems, setReturnItems] = useState([]);
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [autoRoundOff, setAutoRoundOff] = useState(true);
  const [referenceNo, setReferenceNo] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(today());
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  // Document view / PDF
  const [viewingDoc, setViewingDoc] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  // Refund modal
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundAmt, setRefundAmt] = useState('');
  const [refundMode, setRefundMode] = useState('bank');
  const [refundRef, setRefundRef] = useState('');
  const [refundDate, setRefundDate] = useState(today());
  const [refundNotes, setRefundNotes] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);

  const loadReturns = () => {
    accountingApi.creditNotes({ kind: 'sales_return' })
      .then(setReturns)
      .catch(() => setReturns([]));
  };

  useEffect(() => {
    loadReturns();
    const unsub = onValue(ref(db, 'mpw/invoices'), (snap) => {
      const data = snap.val() || {};
      const list = Object.entries(data)
        .map(([id, v]) => ({ id, ...v }))
        .filter((i) => !['proforma', 'quotation', 'challan'].includes(i.type) && i.status !== 'void' && !i.voided)
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      setInvoices(list);
    });
    return unsub;
  }, []);

  const pickInvoice = async (id) => {
    setInvoiceId(id);
    if (!id) {
      setSelectedInv(null);
      setReturnItems([]);
      return;
    }
    let full = invoices.find((x) => x.id === id) || null;
    try {
      const [fetched, retInfo] = await Promise.all([
        dbApi.get('invoices', id),
        accountingApi.creditNoteReturnable(id).catch(() => null),
      ]);
      if (fetched) full = { ...full, ...fetched, id };
      const remList = Array.isArray(retInfo?.items) ? retInfo.items : [];
      setSelectedInv(full);
      const items = Array.isArray(full?.items) ? full.items : [];
      const isNonGst = full?.type === 'cash' || full?.nonGst === true;
      setReturnItems(items.map((it, idx) => {
        const origQty = Number(it.qty) || 1;
        const remMeta = remList[idx];
        const remainingQty = remMeta ? Number(remMeta.remainingQty) : origQty;
        const rate = Number(it.rate ?? it.price) || 0;
        const taxRate = isNonGst ? 0 : Number(it.gstRate ?? it.taxRate ?? full?.gstRate ?? 0);
        const origDiscount = Number(it.itemDiscount) || 0;
        return {
          selected: remainingQty > 0,
          itemId: it.itemId || null,
          sku: it.sku || null,
          name: it.name || 'Item',
          hsn: it.hsn || '',
          unit: it.unit || 'pcs',
          origQty,
          remainingQty,
          qty: remainingQty,
          rate,
          taxRate,
          origDiscount,
          condition: 'good',
        };
      }));
    } catch {
      setSelectedInv(full);
    }
  };

  const preview = useMemo(() => {
    let gross = 0;
    let discount = 0;
    let taxable = 0;
    let tax = 0;
    returnItems.forEach((it) => {
      if (!it.selected) return;
      const qVal = Math.max(0, Math.min(it.remainingQty, Number(it.qty) || 0));
      if (!(qVal > 0)) return;
      const lineGross = round2(qVal * (Number(it.rate) || 0));
      const lineDisc = it.origQty > 0 && it.origDiscount > 0
        ? round2((it.origDiscount * qVal) / it.origQty)
        : 0;
      const lineTaxable = round2(Math.max(0, lineGross - lineDisc));
      const lineTax = round2((lineTaxable * (Number(it.taxRate) || 0)) / 100);
      gross += lineGross;
      discount += lineDisc;
      taxable += lineTaxable;
      tax += lineTax;
    });
    const extra = round2(Number(additionalCharges) || 0);
    const subtotal = round2(taxable + extra);
    const rawTotal = round2(subtotal + tax);
    const roundOff = autoRoundOff ? round2(Math.round(rawTotal) - rawTotal) : 0;
    const total = round2(rawTotal + roundOff);
    return { gross: round2(gross), discount: round2(discount), subtotal, tax: round2(tax), roundOff, total };
  }, [returnItems, additionalCharges, autoRoundOff]);

  const submit = async (targetStatus = 'confirmed') => {
    if (!invoiceId) return showToast('Select an invoice first', 'error');
    const chosen = returnItems
      .filter((it) => it.selected)
      .map((it) => {
        const qVal = Math.max(0, Math.min(it.remainingQty, Number(it.qty) || 0));
        const lineDisc = it.origQty > 0 && it.origDiscount > 0
          ? round2((it.origDiscount * qVal) / it.origQty)
          : 0;
        return {
          itemId: it.itemId,
          sku: it.sku,
          name: it.name,
          hsn: it.hsn,
          unit: it.unit,
          qty: qVal,
          rate: it.rate,
          taxRate: it.taxRate,
          itemDiscount: lineDisc,
          condition: it.condition || 'good',
        };
      })
      .filter((it) => it.qty > 0);
    if (!chosen.length || preview.total <= 0) {
      return showToast('Select at least one item with a valid return quantity', 'error');
    }
    setSaving(true);
    try {
      await accountingApi.creditNote({
        invoiceId,
        kind: 'sales_return',
        status: targetStatus,
        items: chosen,
        additionalCharges: round2(Number(additionalCharges) || 0),
        roundOff: preview.roundOff,
        total: preview.total,
        referenceNo: referenceNo.trim() || null,
        reason: reason.trim() || 'Sales Return',
        notes: notes.trim() || null,
        date,
      });
      showToast(
        targetStatus === 'confirmed' ? 'Sales Return confirmed & posted' : `Sales Return saved (${STATUS_META[targetStatus]?.label || targetStatus})`,
        'success'
      );
      setShowForm(false);
      setInvoiceId('');
      setSelectedInv(null);
      setReturnItems([]);
      setAdditionalCharges('0');
      setReferenceNo('');
      setReason('');
      setNotes('');
      loadReturns();
    } catch (e) {
      showToast(describeError(e, 'Failed to record sales return'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (sr, nextStatus) => {
    const label = STATUS_META[nextStatus]?.label || nextStatus;
    if (nextStatus === 'cancelled') {
      if (!window.confirm(`Cancel Sales Return ${sr.creditNo}? This will post a reversal journal entry and reverse restocked inventory.`)) return;
    }
    setBusyId(sr.id);
    try {
      await accountingApi.creditNoteStatus(sr.id, nextStatus);
      showToast(`${sr.creditNo} marked ${label}`, 'success');
      loadReturns();
    } catch (e) {
      showToast(describeError(e, `Failed to update status`), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (sr) => {
    if (!window.confirm(`Delete Sales Return ${sr.creditNo}? This will reverse its entries.`)) return;
    setBusyId(sr.id);
    try {
      await accountingApi.deleteCreditNote(sr.id);
      showToast('Sales Return deleted', 'success');
      loadReturns();
    } catch (e) {
      showToast(describeError(e, 'Delete failed'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openRefundModal = (sr) => {
    const remaining = round2((Number(sr.total) || 0) - (Number(sr.refundedAmount) || 0));
    setRefundTarget(sr);
    setRefundAmt(String(Math.max(0, remaining)));
    setRefundMode('bank');
    setRefundRef('');
    setRefundDate(today());
    setRefundNotes('');
  };

  const submitRefund = async (e) => {
    e.preventDefault();
    if (!refundTarget) return;
    const amt = round2(Number(refundAmt) || 0);
    if (!(amt > 0)) return showToast('Enter a valid refund amount', 'error');
    setRefundBusy(true);
    try {
      await accountingApi.creditNoteRefund(refundTarget.id, {
        amount: amt,
        mode: refundMode,
        reference: refundRef.trim() || null,
        date: refundDate,
        notes: refundNotes.trim() || null,
      });
      showToast(`Refund of ${inr(amt)} recorded`, 'success');
      setRefundTarget(null);
      loadReturns();
    } catch (err) {
      showToast(describeError(err, 'Failed to record refund'), 'error');
    } finally {
      setRefundBusy(false);
    }
  };

  const openReturnDoc = async (sr) => {
    let orig = invoices.find((x) => x.id === sr.invoiceId) || {};
    if (sr.invoiceId && !orig.company) {
      try {
        const fetched = await dbApi.get('invoices', sr.invoiceId);
        if (fetched) orig = { ...orig, ...fetched };
      } catch {}
    }
    const totalTaxAmt = round2((Number(sr.cgst) || 0) + (Number(sr.sgst) || 0) + (Number(sr.igst) || 0));
    const items = (Array.isArray(sr.items) ? sr.items : []).map((it) => {
      const qty = Number(it.qty) || 1;
      const rate = Number(it.rate) || 0;
      const amt = it.amount != null ? Number(it.amount) : round2(qty * rate);
      const taxRate = Number(it.taxRate ?? it.gstRate ?? orig.gstRate ?? 0);
      const tax = it.tax != null ? Number(it.tax) : round2((amt * taxRate) / 100);
      return { ...it, qty, rate, amount: amt, taxable: amt, taxRate, tax };
    });
    const firstRate = items.find((i) => i.taxRate > 0)?.taxRate || orig.gstRate || 0;
    setViewingDoc({
      ...orig,
      id: sr.id,
      type: 'sales_return',
      docTitle: 'SALES RETURN',
      invoiceNo: sr.creditNo,
      date: sr.date,
      dueDate: null,
      poNumber: orig.poNumber || sr.invoiceNo || '',
      clientName: sr.clientName || orig.clientName || '',
      items,
      subtotal: sr.subtotal ?? round2(items.reduce((s, i) => s + i.amount, 0)),
      taxableValue: sr.subtotal ?? round2(items.reduce((s, i) => s + i.amount, 0)),
      cgst: sr.cgst || 0,
      sgst: sr.sgst || 0,
      igst: sr.igst || 0,
      roundOff: sr.roundOff || 0,
      total: sr.total || 0,
      gstRate: firstRate,
      nonGst: orig.type === 'cash' || totalTaxAmt === 0,
      status: sr.status || 'confirmed',
    });
  };

  const downloadReturnPdf = async () => {
    if (!viewingDoc || pdfBusy) return;
    setPdfBusy(true);
    try {
      const { downloadInvoicePdf } = await import('../../components/common/invoicePdf');
      const safe = (v) => String(v == null ? '' : v).replace(/[\\/:*?"<>|]+/g, '-').trim();
      const fname = [safe(viewingDoc.clientName), safe(viewingDoc.invoiceNo)].filter(Boolean).join(' - ') || 'Sales Return';
      await downloadInvoicePdf(viewingDoc, 1, fname);
    } catch {
      showToast('Could not build PDF. Use Print instead.', 'error');
    } finally {
      setPdfBusy(false);
    }
  };

  const clientsList = useMemo(() => {
    const map = new Map();
    returns.forEach((r) => {
      if (r.clientId && r.clientName) map.set(r.clientId, r.clientName);
    });
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [returns]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return returns.filter((r) => {
      const st = r.status || 'confirmed';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (clientFilter !== 'all' && r.clientId !== clientFilter) return false;
      if (fromDate && String(r.date || '') < fromDate) return false;
      if (toDate && String(r.date || '') > toDate) return false;
      if (!s) return true;
      return (r.creditNo || '').toLowerCase().includes(s)
        || (r.invoiceNo || '').toLowerCase().includes(s)
        || (r.clientName || '').toLowerCase().includes(s)
        || (r.referenceNo || '').toLowerCase().includes(s)
        || (r.reason || '').toLowerCase().includes(s);
    });
  }, [returns, q, statusFilter, clientFilter, fromDate, toDate]);

  const activeFiltered = filtered.filter((r) => !['draft', 'pending_approval', 'approved', 'cancelled'].includes(r.status || 'confirmed'));
  const totalReturned = round2(activeFiltered.reduce((s, r) => s + (r.total || 0), 0));
  const totalTaxable = round2(activeFiltered.reduce((s, r) => s + (r.subtotal || 0), 0));
  const totalTax = round2(activeFiltered.reduce((s, r) => s + (r.cgst || 0) + (r.sgst || 0) + (r.igst || 0), 0));

  const exportCsv = () => {
    const headers = ['Return No', 'Date', 'Status', 'Invoice No', 'Client', 'Reference No', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total', 'Refunded', 'Reason'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map((r) => [
      r.creditNo, r.date, STATUS_META[r.status || 'confirmed']?.label || 'Confirmed',
      r.invoiceNo, r.clientName, r.referenceNo || '', r.subtotal || 0,
      r.cgst || 0, r.sgst || 0, r.igst || 0, r.total || 0, r.refundedAmount || 0, r.reason || '',
    ].map(esc).join(','));
    const csv = [headers.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-return-register-${today()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const thStyle = { padding: '10px 12px', textAlign: 'left', fontSize: 12, fontWeight: 700, color: 'var(--text2)', background: 'var(--surface2, #f8fafc)', borderBottom: '1px solid var(--border)' };
  const tdStyle = { padding: '10px 12px', fontSize: 13, borderBottom: '1px solid var(--border)', verticalAlign: 'middle' };

  if (viewingDoc) {
    return (
      <div>
        <div className="flex items-center justify-between mb-3 no-print" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewingDoc(null)}>
            ← Back to Sales Returns
          </button>
          <div className="flex" style={{ gap: 8, alignItems: 'center' }}>
            <StatusBadge status={viewingDoc.status} />
            <button type="button" className="btn btn-sm" onClick={downloadReturnPdf} disabled={pdfBusy}>
              {pdfBusy ? '⏳ Preparing…' : '⬇ Download PDF'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
              🖨 Print PDF
            </button>
          </div>
        </div>
        <InvoiceDocument invoice={viewingDoc} copies={1} />
      </div>
    );
  }

  return (
    <div>
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>↩️ Sales Return Register</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 2 }}>
            Manage item-wise returns, inventory restocking, GST reversals &amp; customer refunds
          </div>
        </div>
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv}>⬇ Export Excel/CSV</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}>🖨 Print Register</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}>+ New Sales Return</button>
        </div>
      </div>

      <KpiGrid>
        <Kpi label="Confirmed Returns" value={activeFiltered.length} icon="↩️" color="var(--blue)" />
        <Kpi label="Total Return Value" value={inr(totalReturned)} icon="₹" color="var(--amber)" />
        <Kpi label="Taxable Returned" value={inr(totalTaxable)} icon="📊" />
        <Kpi label="GST Reversed" value={inr(totalTax)} icon="🧮" color="var(--red)" />
      </KpiGrid>

      <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14, alignItems: 'center' }}>
        <input
          type="text"
          className="input"
          placeholder="Search Return No, Invoice No, Party, Ref…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ width: 240 }}
        />
        <select className="input" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Statuses</option>
          {Object.entries(STATUS_META).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
        <select className="input" style={{ width: 'auto', maxWidth: 200 }} value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
          <option value="all">All Customers</option>
          {clientsList.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <input type="date" className="input" style={{ width: 'auto' }} value={fromDate} onChange={(e) => setFromDate(e.target.value)} title="From Date" />
        <input type="date" className="input" style={{ width: 'auto' }} value={toDate} onChange={(e) => setToDate(e.target.value)} title="To Date" />
        {(q || statusFilter !== 'all' || clientFilter !== 'all' || fromDate || toDate) && (
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setQ(''); setStatusFilter('all'); setClientFilter('all'); setFromDate(''); setToDate(''); }}>
            Clear
          </button>
        )}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {filtered.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text3)' }}>No sales returns match the selected filters.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={thStyle}>Return No</th>
                <th style={thStyle}>Date</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Invoice No</th>
                <th style={thStyle}>Client</th>
                <th style={thStyle}>Items</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Total</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Refunded</th>
                <th style={{ ...thStyle, textAlign: 'right' }} className="no-print">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((sr) => {
                const st = sr.status || 'confirmed';
                const canRefund = ['confirmed', 'partially_refunded'].includes(st) && round2(sr.total - (sr.refundedAmount || 0)) > 0;
                return (
                  <tr key={sr.id}>
                    <td style={{ ...tdStyle, fontFamily: 'monospace', fontWeight: 700 }}>
                      <button
                        type="button"
                        onClick={() => openReturnDoc(sr)}
                        style={{ background: 'none', border: 'none', padding: 0, color: 'var(--primary, #2563EB)', fontWeight: 700, fontFamily: 'monospace', cursor: 'pointer' }}
                      >
                        {sr.creditNo}
                      </button>
                    </td>
                    <td style={tdStyle}>{sr.date}</td>
                    <td style={tdStyle}><StatusBadge status={st} /></td>
                    <td style={{ ...tdStyle, fontFamily: 'monospace' }}>{sr.invoiceNo}</td>
                    <td style={tdStyle}>
                      <div style={{ fontWeight: 600 }}>{sr.clientName || '—'}</div>
                      {sr.referenceNo && <div style={{ fontSize: 11, color: 'var(--text3)' }}>Ref: {sr.referenceNo}</div>}
                    </td>
                    <td style={{ ...tdStyle, fontSize: 12, color: 'var(--text2)' }}>
                      {Array.isArray(sr.items) && sr.items.length > 0
                        ? sr.items.map((it) => `${it.name} (${it.qty || 1}${it.condition && it.condition !== 'good' ? ` · ${it.condition}` : ''})`).join(', ')
                        : '—'}
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 700, color: 'var(--amber)' }}>{inr(sr.total)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', fontSize: 12, color: 'var(--text2)' }}>
                      {sr.refundedAmount > 0 ? inr(sr.refundedAmount) : '—'}
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right', whiteSpace: 'nowrap' }} className="no-print">
                      <button type="button" className="btn btn-xs btn-ghost" onClick={() => openReturnDoc(sr)} style={{ marginRight: 4 }}>
                        👁 View / PDF
                      </button>
                      {(st === 'draft' || st === 'pending_approval') && (
                        <button type="button" className="btn btn-xs btn-ghost" disabled={busyId === sr.id} onClick={() => changeStatus(sr, 'approved')} style={{ color: '#1d4ed8', marginRight: 4 }}>
                          ✓ Approve
                        </button>
                      )}
                      {['draft', 'pending_approval', 'approved'].includes(st) && (
                        <button type="button" className="btn btn-xs btn-ghost" disabled={busyId === sr.id} onClick={() => changeStatus(sr, 'confirmed')} style={{ color: '#15803d', marginRight: 4 }}>
                          ✔ Confirm
                        </button>
                      )}
                      {canRefund && (
                        <button type="button" className="btn btn-xs btn-ghost" disabled={busyId === sr.id} onClick={() => openRefundModal(sr)} style={{ color: '#6d28d9', marginRight: 4 }}>
                          💸 Refund
                        </button>
                      )}
                      {['confirmed', 'partially_refunded', 'refunded'].includes(st) && (
                        <button type="button" className="btn btn-xs btn-ghost" disabled={busyId === sr.id} onClick={() => changeStatus(sr, 'cancelled')} style={{ color: '#b91c1c', marginRight: 4 }}>
                          ✕ Cancel
                        </button>
                      )}
                      {['draft', 'pending_approval', 'approved'].includes(st) && (
                        <button type="button" className="btn btn-xs btn-ghost" disabled={busyId === sr.id} onClick={() => remove(sr)} style={{ color: 'var(--red)' }}>
                          🗑
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {showForm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: '32px 16px', overflowY: 'auto' }}
          onClick={() => setShowForm(false)}>
          <div className="card" style={{ width: '100%', maxWidth: 820, padding: 20 }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between" style={{ marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>↩️ New Sales Return / Credit Note</h3>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setShowForm(false)}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10, marginBottom: 12 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Original Sales Invoice / Bill *</label>
                <select className="input" value={invoiceId} onChange={(e) => pickInvoice(e.target.value)}>
                  <option value="">— Select Invoice —</option>
                  {invoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNo} — {inv.clientName} ({inr(inv.total)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Return Date</label>
                <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Reference No.</label>
                <input className="input" value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} placeholder="e.g. Gate Pass / LR" />
              </div>
            </div>

            {selectedInv && (
              <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', marginBottom: 12 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ background: 'var(--surface2, #f8fafc)' }}>
                      <th style={{ padding: 8, width: 32, borderBottom: '1px solid var(--border)' }}></th>
                      <th style={{ padding: 8, textAlign: 'left', borderBottom: '1px solid var(--border)' }}>Item</th>
                      <th style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid var(--border)' }}>Returnable</th>
                      <th style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid var(--border)', width: 92 }}>Return Qty</th>
                      <th style={{ padding: 8, textAlign: 'left', borderBottom: '1px solid var(--border)', width: 118 }}>Condition</th>
                      <th style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid var(--border)' }}>Rate</th>
                      <th style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid var(--border)' }}>GST %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {returnItems.map((it, idx) => (
                      <tr key={idx} style={{ opacity: it.remainingQty <= 0 ? 0.5 : 1 }}>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)', textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={!!it.selected}
                            disabled={it.remainingQty <= 0}
                            onChange={(e) => setReturnItems((prev) => prev.map((r, i) => (i === idx ? { ...r, selected: e.target.checked } : r)))}
                          />
                        </td>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)', fontWeight: 600 }}>
                          {it.name}
                          {it.origDiscount > 0 && (
                            <div style={{ fontSize: 11, color: 'var(--text3)', fontWeight: 400 }}>Orig Discount: {inr(it.origDiscount)}</div>
                          )}
                        </td>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)', textAlign: 'right' }}>
                          {it.remainingQty} / {it.origQty} {it.unit}
                        </td>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)', textAlign: 'right' }}>
                          <input
                            type="number"
                            min="0"
                            max={it.remainingQty}
                            step="any"
                            disabled={!it.selected || it.remainingQty <= 0}
                            className="input"
                            style={{ width: 80, textAlign: 'right', padding: '4px 6px' }}
                            value={it.qty}
                            onChange={(e) => {
                              const v = Math.max(0, Math.min(it.remainingQty, Number(e.target.value) || 0));
                              setReturnItems((prev) => prev.map((r, i) => (i === idx ? { ...r, qty: v } : r)));
                            }}
                          />
                        </td>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)' }}>
                          <select
                            className="input"
                            style={{ padding: '4px 6px', fontSize: 12 }}
                            disabled={!it.selected}
                            value={it.condition}
                            onChange={(e) => setReturnItems((prev) => prev.map((r, i) => (i === idx ? { ...r, condition: e.target.value } : r)))}
                          >
                            <option value="good">Good (Restock)</option>
                            <option value="damaged">Damaged (No Stock)</option>
                            <option value="defective">Defective (No Stock)</option>
                          </select>
                        </td>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)', textAlign: 'right' }}>{inr(it.rate)}</td>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)', textAlign: 'right' }}>{it.taxRate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{ padding: '10px 12px', background: 'var(--surface2, #f8fafc)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 12.5, alignItems: 'center' }}>
                  <div className="flex" style={{ gap: 12, alignItems: 'center' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      Additional Charges (₹):
                      <input type="number" step="any" className="input" style={{ width: 84, padding: '3px 6px' }}
                        value={additionalCharges} onChange={(e) => setAdditionalCharges(e.target.value)} />
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <input type="checkbox" checked={autoRoundOff} onChange={(e) => setAutoRoundOff(e.target.checked)} />
                      Auto Round-Off ({preview.roundOff >= 0 ? `+${preview.roundOff}` : preview.roundOff})
                    </label>
                  </div>
                  <div>
                    <span>Taxable: <b>{inr(preview.subtotal)}</b> · GST: <b>{inr(preview.tax)}</b> · </span>
                    <span>Credit Value: <b style={{ color: 'var(--primary, #2563EB)' }}>{inr(preview.total)}</b></span>
                  </div>
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Reason</label>
                <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Damaged goods, wrong print, customer return" />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Notes</label>
                <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Internal remarks or inspection notes" />
              </div>
            </div>

            <div className="flex justify-end" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowForm(false)}>Cancel</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={saving || !invoiceId} onClick={() => submit('draft')}>
                Save as Draft
              </button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={saving || !invoiceId} onClick={() => submit('pending_approval')}>
                Submit for Approval
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={saving || !invoiceId} onClick={() => submit('confirmed')}>
                {saving ? 'Saving…' : 'Confirm & Post Return'}
              </button>
            </div>
          </div>
        </div>
      )}

      {refundTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 16 }}
          onClick={() => setRefundTarget(null)}>
          <form className="card" style={{ width: '100%', maxWidth: 440, padding: 20 }} onClick={(e) => e.stopPropagation()} onSubmit={submitRefund}>
            <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>💸 Refund Customer — {refundTarget.creditNo}</h3>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setRefundTarget(null)}>✕</button>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text2)', marginBottom: 12 }}>
              Customer: <b>{refundTarget.clientName}</b> · Credit Total: <b>{inr(refundTarget.total)}</b>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Refund Amount (₹) *</label>
                <input type="number" step="any" min="0.01" className="input" value={refundAmt} onChange={(e) => setRefundAmt(e.target.value)} required />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Payment Mode</label>
                <select className="input" value={refundMode} onChange={(e) => setRefundMode(e.target.value)}>
                  <option value="bank">Bank Transfer</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Date</label>
                <input type="date" className="input" value={refundDate} onChange={(e) => setRefundDate(e.target.value)} />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Reference / UTR</label>
                <input className="input" value={refundRef} onChange={(e) => setRefundRef(e.target.value)} placeholder="UTR / Cheque / Ref" />
              </div>
            </div>
            <div className="form-group">
              <label>Notes</label>
              <input className="input" value={refundNotes} onChange={(e) => setRefundNotes(e.target.value)} placeholder="Optional refund note" />
            </div>
            <div className="flex justify-end" style={{ gap: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRefundTarget(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={refundBusy}>
                {refundBusy ? 'Recording…' : 'Record Refund'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/**
 * Sales Return — /accounting/sales-returns.
 * Dedicated page for item-wise or full sales returns against existing Sales
 * Invoices / Non-GST Bills. Posts reverse ledger entries (`sales_returns` + GST
 * reversal) via `POST /api/accounting/credit-note` with `kind: 'sales_return'`.
 */
import { useEffect, useMemo, useState } from 'react';
import { accountingApi, dbApi, describeError } from '../../services/api';
import { ref, onValue, db } from '../../services/realtime';
import { showToast } from '../../components/common/toast';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';
import InvoiceDocument from '../../components/common/InvoiceDocument';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;
const today = () => new Date().toISOString().slice(0, 10);

export default function SalesReturnPage() {
  const [returns, setReturns] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [q, setQ] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [selectedInv, setSelectedInv] = useState(null);
  const [returnItems, setReturnItems] = useState([]);
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(today());
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [viewingDoc, setViewingDoc] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);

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
      total: sr.total || 0,
      gstRate: firstRate,
      nonGst: orig.type === 'cash' || totalTaxAmt === 0,
      status: orig.status || 'unpaid',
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
        .filter((i) => !['proforma', 'quotation', 'challan'].includes(i.type) && i.status !== 'void')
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
      const fetched = await dbApi.get('invoices', id);
      if (fetched) full = { ...full, ...fetched, id };
    } catch {}
    setSelectedInv(full);
    const items = Array.isArray(full?.items) ? full.items : [];
    setReturnItems(items.map((it) => {
      const maxQty = Number(it.qty) || 1;
      const rate = Number(it.rate ?? it.price) || 0;
      const taxRate = Number(it.gstRate ?? it.taxRate) || 0;
      return {
        itemId: it.itemId || null,
        sku: it.sku || null,
        name: it.name || 'Item',
        hsn: it.hsn || '',
        unit: it.unit || 'pcs',
        maxQty,
        qty: maxQty,
        rate,
        taxRate,
      };
    }));
  };

  const preview = useMemo(() => {
    let sub = 0;
    let tax = 0;
    returnItems.forEach((it) => {
      const qVal = Math.max(0, Math.min(it.maxQty, Number(it.qty) || 0));
      const amt = qVal * (Number(it.rate) || 0);
      sub += amt;
      tax += (amt * (Number(it.taxRate) || 0)) / 100;
    });
    return { subtotal: round2(sub), tax: round2(tax), total: round2(sub + tax) };
  }, [returnItems]);

  const submit = async () => {
    if (!invoiceId) return showToast('Select an invoice first', 'error');
    const chosen = returnItems
      .map((it) => ({ ...it, qty: Math.max(0, Math.min(it.maxQty, Number(it.qty) || 0)) }))
      .filter((it) => it.qty > 0);
    if (!chosen.length || preview.total <= 0) {
      return showToast('Enter return quantity for at least one item', 'error');
    }
    setSaving(true);
    try {
      await accountingApi.creditNote({
        invoiceId,
        kind: 'sales_return',
        items: chosen.map(({ maxQty: _m, ...rest }) => rest),
        total: preview.total,
        reason: reason.trim() || 'Sales Return',
        date,
      });
      showToast('Sales Return recorded', 'success');
      setShowForm(false);
      setInvoiceId('');
      setSelectedInv(null);
      setReturnItems([]);
      setReason('');
      loadReturns();
    } catch (e) {
      showToast(describeError(e, 'Failed to record sales return'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (sr) => {
    if (!window.confirm(`Delete sales return ${sr.creditNo || ''} for ${inr(sr.total)}?\n\nThe customer balance and ledger entry will be reversed.`)) return;
    setDeleting(sr.id);
    try {
      await accountingApi.deleteCreditNote(sr.id);
      showToast('Sales return deleted', 'success');
      setReturns((prev) => prev.filter((r) => r.id !== sr.id));
    } catch (e) {
      showToast(describeError(e, 'Could not delete sales return'), 'error');
    } finally {
      setDeleting(null);
    }
  };

  const filtered = useMemo(() => {
    if (!q.trim()) return returns;
    const s = q.trim().toLowerCase();
    return returns.filter((r) =>
      (r.creditNo || '').toLowerCase().includes(s)
      || (r.invoiceNo || '').toLowerCase().includes(s)
      || (r.clientName || '').toLowerCase().includes(s)
      || (r.reason || '').toLowerCase().includes(s)
    );
  }, [returns, q]);

  const totalReturned = round2(returns.reduce((s, r) => s + (r.total || 0), 0));
  const totalTaxable = round2(returns.reduce((s, r) => s + (r.subtotal || 0), 0));
  const totalTax = round2(returns.reduce((s, r) => s + (r.cgst || 0) + (r.sgst || 0) + (r.igst || 0), 0));

  const thStyle = { padding: '10px 12px', textAlign: 'left', fontSize: 12, fontWeight: 700, color: 'var(--text2)', background: 'var(--surface2, #f8fafc)', borderBottom: '1px solid var(--border)' };
  const tdStyle = { padding: '10px 12px', fontSize: 13, borderBottom: '1px solid var(--border)', verticalAlign: 'middle' };

  if (viewingDoc) {
    return (
      <div>
        <div className="flex items-center justify-between mb-3 no-print" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewingDoc(null)}>
            ← Back to Sales Returns
          </button>
          <div className="flex" style={{ gap: 8 }}>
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>↩️ Sales Return</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 2 }}>
            Record item-wise sales returns against Sales Invoices &amp; Non-GST Bills
          </div>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}>+ New Sales Return</button>
      </div>

      <KpiGrid>
        <Kpi label="Sales Returns" value={returns.length} icon="↩️" color="var(--blue)" />
        <Kpi label="Total Return Value" value={inr(totalReturned)} icon="₹" color="var(--amber)" />
        <Kpi label="Taxable Returned" value={inr(totalTaxable)} icon="📊" />
        <Kpi label="GST Reversed" value={inr(totalTax)} icon="🧮" color="var(--red)" />
      </KpiGrid>

      <div style={{ marginBottom: 14 }}>
        <input
          type="text"
          className="input"
          placeholder="Search Return No, Invoice No, Party, or Reason…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ width: 280 }}
        />
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {filtered.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text3)' }}>No sales returns recorded yet.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={thStyle}>Return No</th>
                <th style={thStyle}>Date</th>
                <th style={thStyle}>Invoice No</th>
                <th style={thStyle}>Client</th>
                <th style={thStyle}>Items</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Total</th>
                <th style={thStyle}>Reason</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((sr) => (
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
                  <td style={{ ...tdStyle, fontFamily: 'monospace' }}>{sr.invoiceNo}</td>
                  <td style={tdStyle}>{sr.clientName || '—'}</td>
                  <td style={{ ...tdStyle, fontSize: 12, color: 'var(--text2)' }}>
                    {Array.isArray(sr.items) && sr.items.length > 0
                      ? sr.items.map((it) => `${it.name} (${it.qty || 1})`).join(', ')
                      : '—'}
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 700, color: 'var(--amber)' }}>{inr(sr.total)}</td>
                  <td style={{ ...tdStyle, fontSize: 12, color: 'var(--text2)' }}>{sr.reason || '—'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button
                      type="button"
                      className="btn btn-xs btn-ghost"
                      onClick={() => openReturnDoc(sr)}
                      style={{ marginRight: 6 }}
                    >
                      👁 View / Print
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-ghost"
                      disabled={deleting === sr.id}
                      onClick={() => remove(sr)}
                      style={{ color: 'var(--red)' }}
                    >
                      {deleting === sr.id ? '…' : '🗑 Delete'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showForm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: '40px 16px', overflowY: 'auto' }}
          onClick={() => setShowForm(false)}>
          <div className="card" style={{ width: '100%', maxWidth: 680, padding: 20 }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between" style={{ marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>↩️ New Sales Return</h3>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setShowForm(false)}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10, marginBottom: 12 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Select Invoice / Cash Bill *</label>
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
            </div>

            {selectedInv && (
              <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', marginBottom: 12 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ background: 'var(--surface2, #f8fafc)' }}>
                      <th style={{ padding: 8, textAlign: 'left', borderBottom: '1px solid var(--border)' }}>Item</th>
                      <th style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid var(--border)' }}>Sold Qty</th>
                      <th style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid var(--border)', width: 100 }}>Return Qty</th>
                      <th style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid var(--border)' }}>Rate</th>
                      <th style={{ padding: 8, textAlign: 'right', borderBottom: '1px solid var(--border)' }}>Tax %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {returnItems.map((it, idx) => (
                      <tr key={idx}>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)', fontWeight: 600 }}>{it.name}</td>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)', textAlign: 'right' }}>{it.maxQty} {it.unit}</td>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)', textAlign: 'right' }}>
                          <input
                            type="number"
                            min="0"
                            max={it.maxQty}
                            step="any"
                            className="input"
                            style={{ width: 80, textAlign: 'right', padding: '4px 6px' }}
                            value={it.qty}
                            onChange={(e) => setReturnItems((prev) => prev.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r)))}
                          />
                        </td>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)', textAlign: 'right' }}>{inr(it.rate)}</td>
                        <td style={{ padding: 8, borderBottom: '1px solid var(--border)', textAlign: 'right' }}>{it.taxRate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{ padding: '8px 12px', background: 'var(--surface2, #f8fafc)', display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span>Taxable: <b>{inr(preview.subtotal)}</b> · GST: <b>{inr(preview.tax)}</b></span>
                  <span>Return Total: <b style={{ color: 'var(--primary, #2563EB)' }}>{inr(preview.total)}</b></span>
                </div>
              </div>
            )}

            <div className="form-group">
              <label>Reason</label>
              <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Damaged goods, wrong print, customer return" />
            </div>

            <div className="flex justify-end" style={{ gap: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowForm(false)}>Cancel</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={saving || !invoiceId} onClick={submit}>
                {saving ? 'Saving…' : 'Save Sales Return'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

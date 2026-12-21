/**
 * Purchase Return — /accounting/purchase-returns.
 * Full Purchase Return module (matching Credit Note / Sales Return):
 *  - Uses CreateInvoiceFlow (forceType="purchase_return") for creation & editing.
 *  - Multi-status lifecycle: Draft, Pending Approval, Approved, Confirmed, Cancelled.
 *  - A4 PURCHASE RETURN document view & PDF download + CSV register export.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { returnFromDocument } from '../../utils/documentNavigation';
import { accountingApi, dbApi, describeError } from '../../services/api';
import { ref, onValue, db } from '../../services/realtime';
import { showToast } from '../../components/common/toast';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';
import InvoiceDocument from '../../components/common/InvoiceDocument';
import CreateInvoiceFlow from '../../components/common/CreateInvoiceFlow';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;
const today = () => new Date().toISOString().slice(0, 10);

const STATUS_META = {
  draft:            { label: 'Draft',            bg: 'rgba(100,116,139,.14)', color: '#475569' },
  pending_approval: { label: 'Pending Approval', bg: 'rgba(245,158,11,.14)',  color: '#b45309' },
  approved:         { label: 'Approved',         bg: 'rgba(59,130,246,.14)',  color: '#1d4ed8' },
  confirmed:        { label: 'Confirmed',        bg: 'rgba(22,163,74,.14)',   color: '#15803d' },
  cancelled:        { label: 'Cancelled',        bg: 'rgba(220,38,38,.12)',   color: '#b91c1c' },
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

export default function PurchaseReturnPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const viewId = searchParams.get('view');
  const openedViewRef = useRef(null);

  const [returns, setReturns] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [showForm, setShowForm] = useState(false);

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [vendorFilter, setVendorFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [busyId, setBusyId] = useState(null);

  const [viewingDoc, setViewingDoc] = useState(null);
  const [editingDoc, setEditingDoc] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const loadReturns = () => {
    accountingApi.purchaseReturns({})
      .then(setReturns)
      .catch(() => setReturns([]));
  };

  useEffect(() => {
    loadReturns();
    const unsub = onValue(ref(db, 'mpw/purchaseOrders'), (snap) => {
      const data = snap.val() || {};
      const list = Object.entries(data)
        .map(([id, v]) => ({ id, ...v }))
        .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      setPurchases(list);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!viewId || openedViewRef.current === viewId || !returns.length) return;
    const match = returns.find((r) => r.id === viewId);
    if (match) {
      openedViewRef.current = viewId;
      openReturnDoc(match);
    }
  }, [viewId, returns]); // eslint-disable-line react-hooks/exhaustive-deps

  const buildDocObject = async (pr) => {
    let orig = purchases.find((x) => x.id === pr.purchaseId) || {};
    if (pr.purchaseId && !orig.items) {
      try {
        const fetched = await dbApi.get('purchaseOrders', pr.purchaseId);
        if (fetched) orig = { ...orig, ...fetched };
      } catch {}
    }
    let companySnap = orig.company || null;
    if (!companySnap) {
      try {
        const defs = await accountingApi.invoiceDefaults('purchase_return');
        companySnap = defs?.company || null;
      } catch {}
    }
    const totalTaxAmt = round2((Number(pr.cgst) || 0) + (Number(pr.sgst) || 0) + (Number(pr.igst) || 0));
    const items = (Array.isArray(pr.items) ? pr.items : []).map((it) => {
      const qty = Number(it.qty) || 1;
      const rate = Number(it.rate ?? it.amount) || 0;
      const amt = it.amount != null ? Number(it.amount) : round2(qty * rate);
      const taxRate = Number(it.taxRate ?? it.gstRate ?? orig.gstRate ?? 0);
      const tax = it.tax != null ? Number(it.tax) : round2((amt * taxRate) / 100);
      return { ...it, qty, rate, amount: amt, taxable: amt, taxRate, tax };
    });
    const firstRate = items.find((i) => i.taxRate > 0)?.taxRate || orig.gstRate || 0;
    const parts = String(pr.returnNo || '').match(/^(.*)-(\d+)$/);
    return {
      ...orig,
      company: companySnap || orig.company || {},
      id: pr.id,
      purchaseId: pr.purchaseId,
      type: 'purchase_return',
      docTitle: 'PURCHASE RETURN',
      invoiceNo: pr.returnNo,
      invoicePrefix: parts ? parts[1] : 'PRN',
      invoiceNumber: parts ? parts[2] : pr.returnNo,
      date: pr.date,
      dueDate: null,
      poNumber: pr.referenceNo || orig.poNo || pr.purchaseNo || '',
      notes: pr.notes || pr.reason || '',
      clientId: pr.vendorId || orig.vendorId || null,
      clientName: pr.vendorName || orig.vendorName || '',
      clientAddress: orig.vendorAddress || '',
      clientPhone: orig.vendorPhone || '',
      clientGstNo: orig.vendorGstNo || '',
      items,
      subtotal: pr.subtotal ?? round2(items.reduce((s, i) => s + i.amount, 0)),
      taxableValue: pr.subtotal ?? round2(items.reduce((s, i) => s + i.amount, 0)),
      cgst: pr.cgst || 0,
      sgst: pr.sgst || 0,
      igst: pr.igst || 0,
      roundOff: pr.roundOff || 0,
      total: pr.total || 0,
      gstRate: firstRate,
      nonGst: pr.nonGst === true || totalTaxAmt === 0,
      status: pr.status || 'confirmed',
    };
  };

  const openReturnDoc = async (pr) => {
    setViewingDoc(await buildDocObject(pr));
  };

  const openEditReturn = async (pr) => {
    setEditingDoc(await buildDocObject(pr));
  };

  const downloadReturnPdf = async () => {
    if (!viewingDoc || pdfBusy) return;
    setPdfBusy(true);
    try {
      const { downloadInvoicePdf } = await import('../../components/common/invoicePdf');
      const safe = (v) => String(v == null ? '' : v).replace(/[\\/:*?"<>|]+/g, '-').trim();
      const fname = [safe(viewingDoc.clientName), safe(viewingDoc.invoiceNo)].filter(Boolean).join(' - ') || 'Purchase Return';
      await downloadInvoicePdf(viewingDoc, 1, fname);
    } catch {
      showToast('Could not build PDF. Use Print instead.', 'error');
    } finally {
      setPdfBusy(false);
    }
  };

  const changeStatus = async (pr, nextStatus) => {
    const label = STATUS_META[nextStatus]?.label || nextStatus;
    if (nextStatus === 'cancelled') {
      if (!window.confirm(`Cancel Purchase Return ${pr.returnNo}? This will post a reversal journal entry and restore inventory.`)) return;
    }
    setBusyId(pr.id);
    try {
      await accountingApi.purchaseReturnStatus(pr.id, nextStatus);
      showToast(`${pr.returnNo} marked ${label}`, 'success');
      loadReturns();
    } catch (e) {
      showToast(describeError(e, 'Failed to update status'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (pr) => {
    if (!window.confirm(`Delete Purchase Return ${pr.returnNo}? Its ledger and stock entries will be reversed.`)) return;
    setBusyId(pr.id);
    try {
      await accountingApi.deletePurchaseReturn(pr.id);
      showToast('Purchase Return deleted', 'success');
      loadReturns();
    } catch (e) {
      showToast(describeError(e, 'Delete failed'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const vendorsList = useMemo(() => {
    const map = new Map();
    returns.forEach((r) => {
      if (r.vendorId && r.vendorName) map.set(r.vendorId, r.vendorName);
    });
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [returns]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return returns.filter((r) => {
      const st = r.status || 'confirmed';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (vendorFilter !== 'all' && r.vendorId !== vendorFilter) return false;
      if (fromDate && String(r.date || '') < fromDate) return false;
      if (toDate && String(r.date || '') > toDate) return false;
      if (!s) return true;
      return (r.returnNo || '').toLowerCase().includes(s)
        || (r.purchaseNo || '').toLowerCase().includes(s)
        || (r.vendorName || '').toLowerCase().includes(s)
        || (r.referenceNo || '').toLowerCase().includes(s)
        || (r.reason || '').toLowerCase().includes(s);
    });
  }, [returns, q, statusFilter, vendorFilter, fromDate, toDate]);

  const activeFiltered = filtered.filter((r) => !['draft', 'pending_approval', 'approved', 'cancelled'].includes(r.status || 'confirmed'));
  const totalReturned = round2(activeFiltered.reduce((s, r) => s + (r.total || 0), 0));
  const totalTaxable = round2(activeFiltered.reduce((s, r) => s + (r.subtotal || 0), 0));
  const totalTax = round2(activeFiltered.reduce((s, r) => s + (r.cgst || 0) + (r.sgst || 0) + (r.igst || 0), 0));

  const exportCsv = () => {
    const headers = ['Return No', 'Date', 'Status', 'Purchase No', 'Supplier', 'Reference No', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total', 'Reason'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map((r) => [
      r.returnNo, r.date, STATUS_META[r.status || 'confirmed']?.label || 'Confirmed',
      r.purchaseNo, r.vendorName, r.referenceNo || '', r.subtotal || 0,
      r.cgst || 0, r.sgst || 0, r.igst || 0, r.total || 0, r.reason || '',
    ].map(esc).join(','));
    const csv = [headers.map(esc).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `purchase-return-register-${today()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const thStyle = { padding: '10px 12px', textAlign: 'left', fontSize: 12, fontWeight: 700, color: 'var(--text2)', background: 'var(--surface2, #f8fafc)', borderBottom: '1px solid var(--border)' };
  const tdStyle = { padding: '10px 12px', fontSize: 13, borderBottom: '1px solid var(--border)', verticalAlign: 'middle' };

  if (viewingDoc) {
    return (
      <div>
        <div className="flex items-center justify-between mb-3 no-print" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
            setViewingDoc(null);
            if (location.state?.from) returnFromDocument(navigate, location, '/accounting/purchase-returns');
            else if (viewId) setSearchParams({}, { replace: true });
          }}>
            ← Back to Purchase Returns
          </button>
          <div className="flex" style={{ gap: 8, alignItems: 'center' }}>
            <StatusBadge status={viewingDoc.status} />
            {viewingDoc.status !== 'cancelled' && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditingDoc(viewingDoc)}>
                ✏️ Edit
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ color: 'var(--red)' }}
              disabled={busyId === viewingDoc.id}
              onClick={async () => {
                await remove({ id: viewingDoc.id, returnNo: viewingDoc.invoiceNo });
                setViewingDoc(null);
              }}
            >
              🗑 Delete
            </button>
            <button type="button" className="btn btn-sm" onClick={downloadReturnPdf} disabled={pdfBusy}>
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
            forceType="purchase_return"
            onClose={() => setEditingDoc(null)}
            onCreated={() => { setEditingDoc(null); setViewingDoc(null); loadReturns(); }}
          />
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>↩️ Purchase Return Register</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 2 }}>
            Return purchased goods to suppliers, reverse Input GST &amp; deduct stock automatically
          </div>
        </div>
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv}>⬇ Export Excel/CSV</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}>🖨 Print Register</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}>+ New Purchase Return</button>
        </div>
      </div>

      <KpiGrid>
        <Kpi label="Confirmed Returns" value={activeFiltered.length} icon="↩️" color="var(--blue)" />
        <Kpi label="Total Return Value" value={inr(totalReturned)} icon="₹" color="var(--amber)" />
        <Kpi label="Taxable Returned" value={inr(totalTaxable)} icon="📊" />
        <Kpi label="Input GST Reversed" value={inr(totalTax)} icon="🧮" color="var(--red)" />
      </KpiGrid>

      <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14, alignItems: 'center' }}>
        <input
          type="text"
          className="input"
          placeholder="Search Return No, Purchase No, Supplier, Ref…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ width: 250 }}
        />
        <select className="input" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Statuses</option>
          {Object.entries(STATUS_META).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
        <select className="input" style={{ width: 'auto', maxWidth: 200 }} value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)}>
          <option value="all">All Suppliers</option>
          {vendorsList.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <input type="date" className="input" style={{ width: 'auto' }} value={fromDate} onChange={(e) => setFromDate(e.target.value)} title="From Date" />
        <input type="date" className="input" style={{ width: 'auto' }} value={toDate} onChange={(e) => setToDate(e.target.value)} title="To Date" />
        {(q || statusFilter !== 'all' || vendorFilter !== 'all' || fromDate || toDate) && (
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setQ(''); setStatusFilter('all'); setVendorFilter('all'); setFromDate(''); setToDate(''); }}>
            Clear
          </button>
        )}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {filtered.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text3)' }}>No purchase returns recorded yet.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={thStyle}>Return No</th>
                <th style={thStyle}>Date</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Purchase No</th>
                <th style={thStyle}>Supplier</th>
                <th style={thStyle}>Items</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Total</th>
                <th style={{ ...thStyle, textAlign: 'right' }} className="no-print">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((pr) => {
                const st = pr.status || 'confirmed';
                return (
                  <tr key={pr.id}>
                    <td style={{ ...tdStyle, fontFamily: 'monospace', fontWeight: 700 }}>
                      <button
                        type="button"
                        onClick={() => openReturnDoc(pr)}
                        style={{ background: 'none', border: 'none', padding: 0, color: 'var(--primary, #2563EB)', fontWeight: 700, fontFamily: 'monospace', cursor: 'pointer' }}
                      >
                        {pr.returnNo}
                      </button>
                    </td>
                    <td style={tdStyle}>{pr.date}</td>
                    <td style={tdStyle}><StatusBadge status={st} /></td>
                    <td style={{ ...tdStyle, fontFamily: 'monospace' }}>{pr.purchaseNo}</td>
                    <td style={tdStyle}>
                      <div style={{ fontWeight: 600 }}>{pr.vendorName || '—'}</div>
                      {pr.referenceNo && <div style={{ fontSize: 11, color: 'var(--text3)' }}>Ref: {pr.referenceNo}</div>}
                    </td>
                    <td style={{ ...tdStyle, fontSize: 12, color: 'var(--text2)' }}>
                      {Array.isArray(pr.items) && pr.items.length > 0
                        ? pr.items.map((it) => `${it.name} (${it.qty || 1})`).join(', ')
                        : '—'}
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 700, color: 'var(--amber)' }}>{inr(pr.total)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', whiteSpace: 'nowrap' }} className="no-print">
                      <button type="button" className="btn btn-xs btn-ghost" onClick={() => openReturnDoc(pr)} style={{ marginRight: 4 }}>
                        👁 View / PDF
                      </button>
                      {st !== 'cancelled' && (
                        <button type="button" className="btn btn-xs btn-ghost" onClick={() => openEditReturn(pr)} style={{ marginRight: 4 }}>
                          ✏️ Edit
                        </button>
                      )}
                      {['draft', 'pending_approval', 'approved'].includes(st) && (
                        <button type="button" className="btn btn-xs btn-ghost" disabled={busyId === pr.id} onClick={() => changeStatus(pr, 'confirmed')} style={{ color: '#15803d', marginRight: 4 }}>
                          ✔ Confirm
                        </button>
                      )}
                      {st === 'confirmed' && (
                        <button type="button" className="btn btn-xs btn-ghost" disabled={busyId === pr.id} onClick={() => changeStatus(pr, 'cancelled')} style={{ color: '#b91c1c', marginRight: 4 }}>
                          ✕ Cancel
                        </button>
                      )}
                      <button type="button" className="btn btn-xs btn-ghost" disabled={busyId === pr.id} onClick={() => remove(pr)} style={{ color: 'var(--red)' }}>
                        🗑
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {showForm && (
        <CreateInvoiceFlow
          forceType="purchase_return"
          onClose={() => setShowForm(false)}
          onCreated={() => { setShowForm(false); loadReturns(); }}
        />
      )}
      {editingDoc && (
        <CreateInvoiceFlow
          invoice={editingDoc}
          forceType="purchase_return"
          onClose={() => setEditingDoc(null)}
          onCreated={() => { setEditingDoc(null); loadReturns(); }}
        />
      )}
    </div>
  );
}

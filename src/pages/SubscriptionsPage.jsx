import Icon from '../components/common/Icon';
/**
 * Company Subscriptions & Automatic Payment Records — /subscriptions
 *
 * Tracks hosting, domains, cloud, WhatsApp API/numbers, Meta Blue Tick,
 * software/apps, third-party APIs, AI tools, developer accounts, and other
 * recurring charges with masked payment methods, renewal dates, usage/necessity,
 * monthly & annual totals, 30-day upcoming alerts, and Excel export.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Kpi, KpiGrid } from '../components/common/DashboardCharts';
import { createPortal } from 'react-dom';
import { opsApi } from '../services/api';
import { downloadExcel } from '../components/common/reportExport';
import { showToast } from '../components/common/toast';
import '../components/employee/employeeWorkspace.css';

const CATEGORIES = [
  'Website & App Hosting',
  'Domain Registrations',
  'Cloud Servers & Storage',
  'WhatsApp Business API',
  'WhatsApp Numbers',
  'Meta Blue Tick (IG/FB)',
  'Software & Apps',
  'Third-Party APIs',
  'AI Tools & Services',
  'Developer Accounts',
  'Mobile Recharge',
  'WiFi Bill',
  'Electricity Bill',
  'Other Recurring',
];

const todayStr = () => new Date().toISOString().slice(0, 10);
const addDays = (iso, days) => {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
};
const money = (n, cur = 'INR') => `${cur === 'INR' ? '₹' : `${cur} `}${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN')}`;

const EMPTY_FORM = {
  serviceName: '',
  category: CATEGORIES[0],
  brandOrProject: '',
  registeredEmail: '',
  mobileNo: '',
  purpose: '',
  amount: '',
  currency: 'INR',
  billingCycle: 'monthly',
  lastPaymentDate: '',
  nextPaymentDate: '',
  paymentMethodMasked: '',
  autoRenewal: 'active',
  currentlyUsed: true,
  necessity: 'necessary',
  notes: '',
};

const ADD_NEW_CATEGORY = '__add_new_category__';
const categoryKey = value => String(value || 'Other Recurring').replace(/\s+/g, ' ').trim().toLowerCase();

function mergeCategories(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const raw of list || []) {
      const name = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
  }
  return out;
}

export default function SubscriptionsPage() {
  const [rows, setRows] = useState([]);
  const [savedCategories, setSavedCategories] = useState([]);
  const [serverCategories, setServerCategories] = useState([]);
  const [showManageCats, setShowManageCats] = useState(false);
  const [summary, setSummary] = useState({
    totalCount: 0, monthlyTotal: 0, annualTotal: 0,
    upcoming30Count: 0, upcoming30Total: 0, unusedCount: 0, unusedMonthlySavings: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [categoryOverview, setCategoryOverview] = useState(true);
  const [viewFilter, setViewFilter] = useState('all'); // 'all' | 'upcoming30' | 'unused'
  const [editing, setEditing] = useState(null); // null | {} | existing row

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await opsApi.subscriptions();
      setRows(res?.rows || []);
      setSavedCategories(Array.isArray(res?.customCategories) ? res.customCategories : []);
      setServerCategories(Array.isArray(res?.categories) ? res.categories : []);
      setSummary(res?.summary || {});
    } catch (e) {
      setLoadError(e?.response?.data?.error || 'Could not load subscriptions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const allCategories = useMemo(
    () => mergeCategories(
      CATEGORIES,
      savedCategories.map((c) => c.name),
      serverCategories,
      rows.map((r) => r.category),
    ),
    [savedCategories, serverCategories, rows],
  );

  const handleCategoryAdded = useCallback((cat) => {
    if (!cat?.name) return;
    setServerCategories((prev) => mergeCategories(prev, [cat.name]));
    if (cat.id) {
      setSavedCategories((prev) => (
        prev.some((c) => c.id === cat.id || String(c.name || '').toLowerCase() === cat.name.toLowerCase())
          ? prev
          : [...prev, { id: cat.id, name: cat.name }]
      ));
    }
  }, []);

  const handleCategoryDeleted = useCallback((id) => {
    setSavedCategories((prev) => prev.filter((c) => c.id !== id));
    load();
  }, [load]);

  const addSubscription = () => setEditing({ ...EMPTY_FORM, ...(catFilter ? { category: catFilter } : {}) });

  const today = todayStr();
  const in30Days = addDays(today, 30);

  const filtered = useMemo(() => rows.filter((r) => {
    if (catFilter && categoryKey(r.category) !== categoryKey(catFilter)) return false;
    if (viewFilter === 'upcoming30') {
      if (!r.nextPaymentDate || r.nextPaymentDate < today || r.nextPaymentDate > in30Days) return false;
    } else if (viewFilter === 'unused') {
      if (r.currentlyUsed !== false && r.necessity !== 'can_discontinue') return false;
    }
    if (q) {
      const s = q.toLowerCase();
      const hay = [r.serviceName, r.brandOrProject, r.registeredEmail, r.mobileNo, r.purpose, r.paymentMethodMasked].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(s)) return false;
    }
    return true;
  }), [rows, catFilter, viewFilter, q, today, in30Days]);

  const exportGrid = () => {
    const header = [
      'Platform / Service', 'Category', 'Company / Brand / Project', 'Registered Email / Account', 'Mobile Number',
      'Purpose', 'Amount', 'Currency', 'Billing Cycle', 'Last Payment Date', 'Next Payment Date',
      'Payment Method (Masked)', 'Auto-Renewal', 'Currently Used', 'Necessity', 'Notes',
    ];
    const body = filtered.map((r) => [
      r.serviceName, r.category, r.brandOrProject || '', r.registeredEmail || '', r.mobileNo || '',
      r.purpose || '', r.amount, r.currency || 'INR', r.billingCycle,
      r.lastPaymentDate || '', r.nextPaymentDate || '', r.paymentMethodMasked || '',
      r.autoRenewal, r.currentlyUsed === false ? 'No' : 'Yes', r.necessity, r.notes || '',
    ]);
    downloadExcel(`company-subscriptions-${today}`, [header, ...body]);
  };

  const remove = async (r) => {
    if (!window.confirm(`Delete subscription "${r.serviceName}"?`)) return;
    try {
      await opsApi.deleteSubscription(r.id);
      showToast('Deleted', 'success');
      load();
    } catch {
      showToast('Delete failed', 'error');
    }
  };

  return (
    <div className="subscriptions-workspace">
      <div className="flex items-center justify-between mb-4" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="crm-page-title"><Icon name="CreditCard" className="crm-icon-inline" /> Company Subscriptions &amp; Autopay Records</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 2 }}>
            Recurring software, hosting, domains, WhatsApp API, AI tools &amp; automatic payment audit
          </div>
        </div>
        <div className="flex" style={{ gap: 8 }}>
          <button className="btn btn-ghost btn-sm" onClick={exportGrid} disabled={!filtered.length}><Icon name="Download" /> Export Excel</button>
          <button className="btn btn-primary btn-sm" onClick={addSubscription}><Icon name="Plus" /> Add Subscription</button>
        </div>
      </div>

      {/* Summary KPIs */}
      <KpiGrid min={190}>
        <Kpi label="Total Monthly Recurring" value={money(summary.monthlyTotal)} sub={`${summary.totalCount || 0} active records`} />
        <Kpi label="Total Annual Recurring" value={money(summary.annualTotal)} color="var(--blue, #2563EB)" />
        <Kpi label="Upcoming (Next 30 Days)" value={`${summary.upcoming30Count || 0} (${money(summary.upcoming30Total)})`} color="var(--amber, #d97706)" />
        <Kpi label="Unused / Can Discontinue" value={`${summary.unusedCount || 0} (~${money(summary.unusedMonthlySavings)}/mo)`} color="var(--red, #dc2626)" />
      </KpiGrid>

      {/* Filters */}
      <div className="card" style={{ padding: 10, marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          className="input"
          style={{ maxWidth: 260 }}
          placeholder="Search service, project, email, mobile, card…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select className="input" aria-label="Subscription category" style={{ width: 'auto' }} value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setCategoryOverview(false); }}>
          <option value="">All Categories</option>
          {allCategories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setShowManageCats(true)}>
          <Icon name="Plus" /> Category
        </button>
        {[
          { k: 'all', label: `All (${rows.length})` },
          { k: 'upcoming30', label: `Due in 30 Days (${summary.upcoming30Count || 0})` },
          { k: 'unused', label: `Unused / Review (${summary.unusedCount || 0})` },
        ].map((f) => (
          <button key={f.k} className={`btn btn-xs ${viewFilter === f.k ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => { setViewFilter(f.k); setCategoryOverview(false); }}>
            {f.label}
          </button>
        ))}
      </div>

      {!loading && !loadError && <>
        <div className="flex gap-2" style={{ alignItems: 'center', margin: '12px 0', flexWrap: 'wrap' }}><button type="button" className={`btn btn-sm ${categoryOverview ? 'btn-primary' : 'btn-outline'}`} onClick={() => { setCategoryOverview(true); setCatFilter(''); setViewFilter('all'); setQ(''); }}>Category boxes</button><button type="button" className="btn btn-outline btn-sm" onClick={() => { setCategoryOverview(false); setCatFilter(''); setViewFilter('all'); setQ(''); }}>All subscription records</button>{!categoryOverview && catFilter && <b>{catFilter}</b>}</div>
        {categoryOverview && <div className="subscription-category-grid" aria-label="Subscription categories">{allCategories.map(category => { const matching = rows.filter(row => categoryKey(row.category) === categoryKey(category)); return <button type="button" key={category} className="subscription-category" aria-label={`Open ${category}`} onClick={() => { setCatFilter(category); setViewFilter('all'); setQ(''); setCategoryOverview(false); }}><Icon name={category === 'Electricity Bill' ? 'Zap' : 'FolderOpen'} size={18} /><strong>{category}</strong><span>{matching.length} {matching.length === 1 ? 'record' : 'records'} · Open category →</span></button>; })}</div>}
      </>}

      {/* Table */}
      {(!categoryOverview || !rows.length || loading || loadError || q) && <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        {loading ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text3)' }}>Loading subscriptions…</div>
        ) : loadError ? (
          <div style={{ padding: 32, textAlign: 'center' }}>
            <p role="alert">{loadError}</p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={load}>Retry</button>
          </div>
        ) : !filtered.length ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text3)' }}>
            {rows.length ? 'No subscriptions match these filters.' : 'Add your first subscription to start tracking renewals.'}
            {!rows.length && <div style={{ marginTop: 12 }}><button type="button" className="btn btn-ghost btn-sm" onClick={addSubscription}>Add First Subscription</button></div>}
          </div>
        ) : (
          <table className="crm-table" style={{ minWidth: 980, margin: 0 }}>
            <thead>
              <tr>
                <th>Platform / Service</th>
                <th>Category &amp; Project</th>
                <th>Registered Account</th>
                <th>Mobile No.</th>
                <th>Amount &amp; Cycle</th>
                <th>Last / Next Payment</th>
                <th>Payment Method</th>
                <th>Status &amp; Necessity</th>
                <th style={{ width: 90 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const isDueSoon = r.nextPaymentDate && r.nextPaymentDate >= today && r.nextPaymentDate <= in30Days;
                return (
                  <tr key={r.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{r.serviceName}</div>
                      {r.purpose && <div style={{ fontSize: 11.5, color: 'var(--text2)' }}>{r.purpose}</div>}
                    </td>
                    <td>
                      <span className="badge" style={{ background: 'var(--surface2)' }}>{r.category}</span>
                      {r.brandOrProject && <div style={{ fontSize: 11.5, marginTop: 2 }}>{r.brandOrProject}</div>}
                    </td>
                    <td style={{ fontSize: 12 }}>
                      <div>{r.registeredEmail || '—'}</div>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      {r.mobileNo ? <span style={{ fontWeight: 600 }}>{r.mobileNo}</span> : '—'}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{money(r.amount, r.currency)}</div>
                      <div style={{ fontSize: 11, color: 'var(--text3)', textTransform: 'capitalize' }}>{r.billingCycle}</div>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      <div>Last: {r.lastPaymentDate || '—'}</div>
                      <div style={{ color: isDueSoon ? 'var(--amber, #d97706)' : 'inherit', fontWeight: isDueSoon ? 700 : 400 }}>
                        Next: {r.nextPaymentDate || '—'}
                      </div>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      <div>{r.paymentMethodMasked || '—'}</div>
                      <div style={{ fontSize: 11, color: 'var(--text3)' }}>Auto: {r.autoRenewal}</div>
                    </td>
                    <td>
                      <div>
                        <span className={`badge ${r.currentlyUsed !== false ? 'badge-green' : 'badge-red'}`}>
                          {r.currentlyUsed !== false ? 'In Use' : 'Unused'}
                        </span>
                      </div>
                      <div style={{ fontSize: 11, marginTop: 2, color: r.necessity === 'can_discontinue' ? 'var(--red)' : 'var(--text2)' }}>
                        {r.necessity === 'can_discontinue' ? 'Can Discontinue' : r.necessity === 'pending_approval' ? 'Pending Approval' : 'Necessary'}
                      </div>
                    </td>
                    <td>
                      <button className="btn btn-xs btn-ghost" onClick={() => setEditing(r)}>Edit</button>
                      <button className="btn btn-xs btn-ghost" style={{ color: 'var(--red)' }} onClick={() => remove(r)}>Delete</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>}

      {editing && (
        <SubscriptionModal
          initial={editing}
          categories={allCategories}
          onCategoryAdded={handleCategoryAdded}
          onClose={() => setEditing(null)}
          onSaved={(keepAdding) => {
            if (!keepAdding) setEditing(null);
            load();
          }}
        />
      )}

      {showManageCats && (
        <ManageCategoriesModal
          savedCategories={savedCategories}
          allCategories={allCategories}
          rows={rows}
          onAdded={handleCategoryAdded}
          onDeleted={handleCategoryDeleted}
          onClose={() => setShowManageCats(false)}
        />
      )}
    </div>
  );
}

function SubscriptionModal({ initial, categories, onCategoryAdded, onClose, onSaved }) {
  const isEdit = !!initial.id;
  const [f, setF] = useState({ ...EMPTY_FORM, ...initial, amount: initial.amount != null ? String(initial.amount) : '' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [addingCat, setAddingCat] = useState(false);
  const [newCat, setNewCat] = useState('');
  const [catBusy, setCatBusy] = useState(false);
  const serviceInput = useRef(null);
  const newCatInput = useRef(null);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));

  const catOptions = useMemo(() => mergeCategories(categories, [f.category]), [categories, f.category]);

  const handleCategoryChange = (e) => {
    const val = e.target.value;
    if (val === ADD_NEW_CATEGORY) {
      setAddingCat(true);
      setNewCat('');
      setTimeout(() => newCatInput.current?.focus(), 0);
      return;
    }
    set('category', val);
  };

  const addNewCategory = async () => {
    const name = newCat.replace(/\s+/g, ' ').trim();
    if (!name) return;
    const existing = catOptions.find((c) => c.toLowerCase() === name.toLowerCase());
    if (existing) {
      set('category', existing);
      setAddingCat(false);
      setNewCat('');
      return;
    }
    setCatBusy(true);
    try {
      const created = await opsApi.addSubscriptionCategory(name);
      const savedName = created?.name || name;
      onCategoryAdded({ id: created?.id, name: savedName });
      set('category', savedName);
      setAddingCat(false);
      setNewCat('');
      showToast(`Category "${savedName}" added`, 'success');
    } catch (err) {
      showToast(err?.response?.data?.error || 'Could not add category', 'error');
    } finally {
      setCatBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!f.serviceName.trim()) {
      setSaveError('Service name is required.');
      serviceInput.current?.focus();
      return;
    }
    const keepAdding = !isEdit && e.nativeEvent.submitter?.value === 'add-another';
    setSaving(true);
    setSaveError('');
    try {
      const payload = { ...f, amount: Number(f.amount) || 0 };
      if (isEdit) await opsApi.updateSubscription(initial.id, payload);
      else await opsApi.createSubscription(payload);
      showToast('Subscription saved', 'success');
      if (keepAdding) {
        setF({ ...EMPTY_FORM });
        serviceInput.current?.focus();
      }
      onSaved(keepAdding);
    } catch (err) {
      setSaveError(err?.response?.data?.error || 'Could not save the subscription. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (!saving && e.target === e.currentTarget) onClose(); }}
    >
      <form className="card" role="dialog" aria-modal="true" aria-labelledby="subscription-form-title" onSubmit={submit}
        style={{ width: '100%', maxWidth: 620, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,.35)' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 id="subscription-form-title" style={{ margin: 0, fontSize: 16 }}>{isEdit ? 'Edit Subscription' : 'Add Subscription'}</h3>
          <button type="button" className="btn btn-ghost btn-xs" aria-label="Close" onClick={onClose} disabled={saving}><Icon name="X" /></button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))', gap: 10 }}>
          <div className="form-group">
            <label htmlFor="subscription-service">Platform / Service Name *</label>
            <input id="subscription-service" ref={serviceInput} autoFocus className="input" value={f.serviceName} onChange={(e) => set('serviceName', e.target.value)} placeholder="e.g. AWS, Railway, OpenAI, GoDaddy" required />
          </div>
          <div className="form-group">
            <label htmlFor="subscription-category">Category</label>
            <select id="subscription-category" className="input" value={f.category} onChange={handleCategoryChange} disabled={catBusy}>
              {catOptions.map((c) => <option key={c} value={c}>{c}</option>)}
              <option value={ADD_NEW_CATEGORY}>+ Add new category…</option>
            </select>
            {addingCat && (
              <div className="flex items-center" style={{ gap: 6, marginTop: 6 }}>
                <input
                  ref={newCatInput}
                  className="input"
                  maxLength={50}
                  placeholder="e.g. Office Rent, Courier Plan"
                  value={newCat}
                  disabled={catBusy}
                  onChange={(e) => setNewCat(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addNewCategory();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setAddingCat(false);
                      setNewCat('');
                    }
                  }}
                />
                <button type="button" className="btn btn-primary btn-xs" onClick={addNewCategory} disabled={catBusy || !newCat.trim()}>
                  {catBusy ? '…' : 'Add'}
                </button>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setAddingCat(false); setNewCat(''); }} disabled={catBusy}>
                  Cancel
                </button>
              </div>
            )}
          </div>
          <div className="form-group">
            <label>Company / Brand / Project</label>
            <input className="input" value={f.brandOrProject} onChange={(e) => set('brandOrProject', e.target.value)} placeholder="e.g. Mera Dhanda, CGP, Print World" />
          </div>
          <div className="form-group">
            <label>Registered Email / Account</label>
            <input className="input" value={f.registeredEmail} onChange={(e) => set('registeredEmail', e.target.value)} placeholder="account@company.com" />
          </div>
          {(f.category === 'Mobile Recharge' || f.mobileNo) && (
            <div className="form-group">
              <label>Mobile Number {f.category === 'Mobile Recharge' ? '*' : ''}</label>
              <input
                type="tel"
                className="input"
                value={f.mobileNo || ''}
                onChange={(e) => set('mobileNo', e.target.value)}
                placeholder="e.g. 9876543210"
                required={f.category === 'Mobile Recharge'}
              />
            </div>
          )}
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label>Purpose of Subscription</label>
            <input className="input" value={f.purpose} onChange={(e) => set('purpose', e.target.value)} placeholder="e.g. Production hosting / Domain renewal / WhatsApp alerts" />
          </div>
          <div className="form-group">
            <label>Amount &amp; Currency</label>
            <div className="flex" style={{ gap: 6 }}>
              <select className="input" aria-label="Currency" style={{ width: 85 }} value={f.currency} onChange={(e) => set('currency', e.target.value)}>
                <option value="INR">INR</option>
                <option value="USD">USD</option>
              </select>
              <input type="number" step="0.01" min="0" aria-label="Amount" className="input" value={f.amount} onChange={(e) => set('amount', e.target.value)} placeholder="0.00" />
            </div>
          </div>
          <div className="form-group">
            <label>Billing Cycle</label>
            <select className="input" value={f.billingCycle} onChange={(e) => set('billingCycle', e.target.value)}>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </select>
          </div>
          <div className="form-group">
            <label>Last Payment Date</label>
            <input type="date" className="input" value={f.lastPaymentDate} onChange={(e) => set('lastPaymentDate', e.target.value)} />
          </div>
          <div className="form-group">
            <label>Next Payment / Renewal Date</label>
            <input type="date" className="input" value={f.nextPaymentDate} onChange={(e) => set('nextPaymentDate', e.target.value)} />
          </div>
          <div className="form-group">
            <label>Payment Method (Masked Only)</label>
            <input className="input" value={f.paymentMethodMasked} onChange={(e) => set('paymentMethodMasked', e.target.value)} placeholder="e.g. HDFC **** 4821 / UPI" />
          </div>
          <div className="form-group">
            <label>Auto-Renewal Status</label>
            <select className="input" value={f.autoRenewal} onChange={(e) => set('autoRenewal', e.target.value)}>
              <option value="active">Active (Autopay)</option>
              <option value="paused">Paused</option>
              <option value="manual">Manual</option>
            </select>
          </div>
          <div className="form-group">
            <label>Currently Used?</label>
            <select className="input" value={f.currentlyUsed ? 'yes' : 'no'} onChange={(e) => set('currentlyUsed', e.target.value === 'yes')}>
              <option value="yes">Yes — Currently Used</option>
              <option value="no">No — Unused</option>
            </select>
          </div>
          <div className="form-group">
            <label>Necessity</label>
            <select className="input" value={f.necessity} onChange={(e) => set('necessity', e.target.value)}>
              <option value="necessary">Necessary</option>
              <option value="can_discontinue">Can Discontinue (Subject to Approval)</option>
              <option value="pending_approval">Pending Review</option>
            </select>
          </div>
          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="subscription-notes">Notes</label>
            <textarea id="subscription-notes" className="input" rows={2} value={f.notes || ''} onChange={(e) => set('notes', e.target.value)} />
          </div>
        </div>

        {saveError && <p className="form-error" role="alert">{saveError}</p>}
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          {!isEdit && <button type="submit" value="add-another" className="btn btn-ghost" disabled={saving}>Save &amp; Add Another</button>}
        </div>
      </form>
    </div>,
    document.body,
  );
}

function ManageCategoriesModal({ savedCategories, allCategories, rows, onAdded, onDeleted, onClose }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const countByCat = useMemo(() => {
    const map = new Map();
    for (const r of rows || []) {
      const k = String(r.category || '').trim().toLowerCase();
      if (k) map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }, [rows]);

  const add = async (e) => {
    e.preventDefault();
    const cleaned = name.replace(/\s+/g, ' ').trim();
    if (!cleaned || busy) return;
    if (allCategories.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      showToast('Category already exists', 'error');
      return;
    }
    setBusy(true);
    try {
      const created = await opsApi.addSubscriptionCategory(cleaned);
      onAdded({ id: created?.id, name: created?.name || cleaned });
      setName('');
      showToast(`Category "${created?.name || cleaned}" added`, 'success');
    } catch (err) {
      showToast(err?.response?.data?.error || 'Could not add category', 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (cat) => {
    const used = countByCat.get(String(cat.name || '').toLowerCase()) || 0;
    const msg = used
      ? `Remove "${cat.name}" from saved categories? (${used} existing subscription${used === 1 ? '' : 's'} will keep their label.)`
      : `Delete custom category "${cat.name}"?`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    try {
      await opsApi.deleteSubscriptionCategory(cat.id);
      onDeleted(cat.id);
      showToast('Category removed', 'success');
    } catch (err) {
      showToast(err?.response?.data?.error || 'Could not remove category', 'error');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (!busy && e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-sub-cats-title"
        style={{ width: '100%', maxWidth: 440, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,.35)' }}
      >
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 id="manage-sub-cats-title" style={{ margin: 0, fontSize: 16 }}>Custom Categories</h3>
          <button type="button" className="btn btn-ghost btn-xs" aria-label="Close" onClick={onClose} disabled={busy}><Icon name="X" /></button>
        </div>

        <form className="flex gap-2 mb-3" onSubmit={add}>
          <input
            autoFocus
            className="input"
            maxLength={50}
            placeholder="e.g. Office Rent, Courier Plan"
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !name.trim()}>
            {busy ? '…' : '+ Add'}
          </button>
        </form>

        <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 8 }}>
          Your added categories appear in the Add/Edit Subscription form and the filter dropdown.
        </div>

        {!savedCategories.length ? (
          <div style={{ fontSize: 13, color: 'var(--text3)', padding: '10px 0', textAlign: 'center' }}>
            No custom categories added yet.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
            {savedCategories.map((c, idx) => {
              const used = countByCat.get(String(c.name || '').toLowerCase()) || 0;
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between"
                  style={{ padding: '8px 10px', borderTop: idx > 0 ? '1px solid var(--border)' : 'none', gap: 8 }}
                >
                  <div style={{ minWidth: 0 }}>
                    <b style={{ fontSize: 13 }}>{c.name}</b>
                    <span style={{ fontSize: 11.5, color: 'var(--text3)', marginLeft: 8 }}>
                      {used} {used === 1 ? 'record' : 'records'}
                    </span>
                  </div>
                  <button type="button" className="btn btn-ghost btn-xs" style={{ color: 'var(--red)' }} disabled={busy} onClick={() => remove(c)}>
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex justify-end" style={{ marginTop: 14 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={busy}>Close</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

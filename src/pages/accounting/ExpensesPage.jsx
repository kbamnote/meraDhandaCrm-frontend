/**
 * Expenses — /expenses. CRUD for business expenses with category breakdown,
 * payment mode tracking, and automatic ledger posting (Dr Expense, Cr Cash/Bank).
 */
import { useEffect, useMemo, useState } from 'react';
import { accountingApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { Kpi, KpiGrid, inr } from '../../components/common/DashboardCharts';
import BranchSelect from '../../components/common/BranchSelect';
import BankAccountSelect, { loadFundingAccounts } from '../../components/common/BankAccountSelect';
import ExpenseVoucher from '../../components/common/ExpenseVoucher';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;
const today = () => new Date().toISOString().slice(0, 10);

const S = {
  title:    { en: 'Expenses', hi: 'खर्च', hinglish: 'Expenses' },
  addNew:   { en: 'Add Expense', hi: 'खर्च जोड़ें', hinglish: 'Add Expense' },
  edit:     { en: 'Edit', hi: 'संपादित', hinglish: 'Edit', gu: 'સંપાદિત', mr: 'संपादित' },
  delete:   { en: 'Delete', hi: 'हटाएँ', hinglish: 'Delete', gu: 'મિટાવો', mr: 'हटवा' },
  date:     { en: 'Date', hi: 'तारीख', hinglish: 'Date', gu: 'તારીખ', mr: 'तारीख' },
  category: { en: 'Category', hi: 'श्रेणी', hinglish: 'Category' },
  desc:     { en: 'Description', hi: 'विवरण', hinglish: 'Description', gu: 'વર્ણન', mr: 'वर्णन' },
  amount:   { en: 'Amount', hi: 'राशि', hinglish: 'Amount', gu: 'રકમ', mr: 'रक्कम' },
  mode:     { en: 'Payment Mode', hi: 'भुगतान', hinglish: 'Payment Mode' },
  vendor:   { en: 'Vendor', hi: 'विक्रेता', hinglish: 'Vendor' },
  ref:      { en: 'Invoice Ref', hi: 'रेफ', hinglish: 'Invoice Ref' },
  total:    { en: 'Total Expenses', hi: 'कुल खर्च', hinglish: 'Total Expenses' },
  count:    { en: 'Entries', hi: 'एंट्री', hinglish: 'Entries' },
  thisMonth:{ en: 'This Month', hi: 'इस महीने', hinglish: 'This Month' },
  topCat:   { en: 'Top Category', hi: 'टॉप श्रेणी', hinglish: 'Top Category' },
  cash:     { en: 'Cash', hinglish: 'Cash' },
  bank:     { en: 'Bank', hinglish: 'Bank' },
  save:     { en: 'Save', hi: 'सेव', hinglish: 'Save', gu: 'સાચવો', mr: 'जतन करा', mwr: 'सेव करो' },
  cancel:   { en: 'Cancel', hi: 'रद्द', hinglish: 'Cancel', gu: 'રદ કરો', mr: 'रद्द करा', mwr: 'रद्द करो' },
  confirm:  { en: 'Delete this expense?', hi: 'यह खर्च हटाएँ?', hinglish: 'Delete this expense?' },
  noExpenses:{ en: 'No expenses recorded yet.', hi: 'अभी तक कोई खर्च नहीं।', hinglish: 'No expenses yet.' },
  search:   { en: 'Search expenses…', hi: 'खर्च खोजें…', hinglish: 'Search…' },
  catBreakdown: { en: 'Category Breakdown', hi: 'श्रेणी विवरण', hinglish: 'Category Breakdown' },
  suggest:   { en: 'Suggested:', hinglish: 'Suggested:' },
  useSugg:   { en: 'Use', hinglish: 'Use' },
  outlier:   { en: 'Amount is X× the usual for this vendor', hinglish: 'Vendor ke usual se X× zyada' },
  dup:       { en: 'Possible duplicate (same vendor & amount recently)', hinglish: 'Duplicate ho sakta hai' },
  anomaly:   { en: 'Anomaly', hinglish: 'Anomaly' },
  branch:    { en: 'Branch', hi: 'शाखा', hinglish: 'Branch' },
  addCat:    { en: '+ Add Category', hi: '+ श्रेणी जोड़ें', hinglish: '+ Add Category' },
  newCatPlaceholder: { en: 'New category name…', hi: 'नई श्रेणी का नाम…', hinglish: 'New category name…' },
  voucher:    { en: 'Voucher', hi: 'वाउचर', hinglish: 'Voucher' },
  voucherNo:  { en: 'Voucher No.', hi: 'वाउचर नं.', hinglish: 'Voucher No.' },
  print:      { en: '🖨 Print', hi: '🖨 प्रिंट', hinglish: '🖨 Print' },
  download:   { en: '⬇ Download PDF', hi: '⬇ पीडीएफ डाउनलोड', hinglish: '⬇ Download PDF' },
  preparing:  { en: '⏳ Preparing…', hi: '⏳ तैयार हो रहा है…', hinglish: '⏳ Ban raha hai…' },
  pdfFailed:  { en: 'Could not build the PDF. Use Print and save as PDF instead.', hi: 'पीडीएफ नहीं बन सकी। प्रिंट से PDF सेव करें।', hinglish: 'PDF nahi ban saki. Print se PDF save karein.' },
  unnumbered: { en: 'not numbered yet', hi: 'नंबर नहीं', hinglish: 'number nahi' },
};

const CATEGORIES = ['Rent', 'Utilities', 'Salaries', 'Transport', 'Raw Materials', 'Office Supplies', 'Marketing', 'Maintenance', 'Miscellaneous', 'Travel', 'Internet', 'Repairs', 'Bank Charges', 'Insurance', 'Legal', 'Packaging', 'Software', 'Food', 'General'];

export default function ExpensesPage() {
  const t = useT(S);
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [q, setQ] = useState('');
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [suggested, setSuggested] = useState(null); // live rule-based category preview
  const [isAddingCat, setIsAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [addingCat, setAddingCat] = useState(false);
  const [fundingAccounts, setFundingAccounts] = useState([]);
  // The slip for one expense, the company it is headed with, and the PDF build.
  const [voucher, setVoucher] = useState(null);
  const [company, setCompany] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState(null);

  useEffect(() => {
    loadFundingAccounts().then((accs) => setFundingAccounts(accs || []));
    // A voucher is headed with the business that paid, so the slip has to know
    // who that is before it can be printed.
    accountingApi.invoiceDefaults('invoice')
      .then((d) => setCompany((d && d.company) || null))
      .catch(() => setCompany(null));
  }, []);

  const bankNameMap = useMemo(() => {
    const m = {};
    fundingAccounts.forEach((a) => {
      m[a.id] = a.name;
    });
    return m;
  }, [fundingAccounts]);

  function emptyForm() {
    return { date: today(), category: 'General', description: '', amount: '', paymentMode: 'cash', bankAccountId: '', vendor: '', invoiceRef: '', branchId: '' };
  }

  const handleAddNewCategory = async () => {
    const name = newCatName.trim();
    if (!name) return;
    const existing = allCats.find((c) => c.toLowerCase() === name.toLowerCase());
    if (existing) {
      setForm((f) => ({ ...f, category: existing }));
      setIsAddingCat(false);
      setNewCatName('');
      return;
    }
    setAddingCat(true);
    try {
      const res = await accountingApi.createExpenseCategory({ name });
      const savedName = res?.name || name;
      setCategories((prev) => Array.from(new Set([...prev, savedName])).sort());
      setForm((f) => ({ ...f, category: savedName }));
      setIsAddingCat(false);
      setNewCatName('');
    } catch (err) {
      alert(err?.response?.data?.error || 'Failed to save category');
    } finally {
      setAddingCat(false);
    }
  };

  // Live category suggestion — debounced call to the rule engine while typing.
  useEffect(() => {
    if (!form.description && !form.vendor) { setSuggested(null); return; }
    const id = setTimeout(() => {
      accountingApi.suggestCategory({ description: form.description, vendor: form.vendor })
        .then((r) => setSuggested(r.category))
        .catch(() => setSuggested(null));
    }, 350);
    return () => clearTimeout(id);
  }, [form.description, form.vendor]);

  const load = () => {
    accountingApi.expenses().then(setExpenses).catch(() => setExpenses([]));
    accountingApi.expenseCategories().then(setCategories).catch(() => setCategories([]));
  };
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    if (!q) return expenses;
    const s = q.toLowerCase();
    return expenses.filter((e) =>
      (e.category || '').toLowerCase().includes(s) ||
      (e.description || '').toLowerCase().includes(s) ||
      (e.vendor || '').toLowerCase().includes(s)
    );
  }, [expenses, q]);

  // KPIs
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const totalAll = round2(expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const totalMonth = round2(expenses.filter((e) => (e.date || '').startsWith(thisMonth)).reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const catTotals = useMemo(() => {
    const m = {};
    expenses.forEach((e) => { m[e.category || 'General'] = (m[e.category || 'General'] || 0) + (Number(e.amount) || 0); });
    return Object.entries(m).map(([cat, amt]) => ({ cat, amt: round2(amt) })).sort((a, b) => b.amt - a.amt);
  }, [expenses]);
  const topCat = catTotals.length > 0 ? catTotals[0] : null;

  const openNew = () => { setIsAddingCat(false); setNewCatName(''); setEditItem(null); setForm(emptyForm()); setShowForm(true); };
  const openEdit = (e) => {
    setIsAddingCat(false);
    setNewCatName('');
    setEditItem(e);
    setForm({
      date: e.date || today(),
      category: e.category || 'General',
      description: e.description || '',
      amount: e.amount != null ? String(e.amount) : '',
      paymentMode: e.paymentMode || 'cash',
      bankAccountId: e.bankAccountId || '',
      vendor: e.vendor || '',
      invoiceRef: e.invoiceRef || '',
      branchId: e.branchId || ''
    });
    setShowForm(true);
  };

  const save = async () => {
    if (!form.amount || Number(form.amount) <= 0) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        bankAccountId: form.paymentMode === 'cash' ? null : (form.bankAccountId || null),
      };
      if (editItem) {
        const id = editItem.id || editItem._id;
        await accountingApi.updateExpense(id, payload);
      } else {
        await accountingApi.createExpense(payload);
      }
      setShowForm(false);
      load();
    } catch (e) { alert(e?.response?.data?.error || 'Save failed'); }
    setSaving(false);
  };

  const remove = async (id) => {
    if (!window.confirm(t('confirm'))) return;
    try { await accountingApi.deleteExpense(id); load(); } catch (e) { alert('Delete failed'); }
  };

  const allCats = useMemo(() => {
    const set = new Set([...CATEGORIES, ...categories]);
    return [...set].sort();
  }, [categories]);

  const openVoucher = (e) => { setPdfError(null); setVoucher(e); };

  /*
   * A real file, not the print dialog — a browser will not write a PDF of the
   * page on its own, so the slip is built with pdfmake and handed straight to
   * the downloader. Print stays beside it for anyone who wants paper.
   */
  const downloadVoucher = async () => {
    if (pdfBusy || !voucher) return;
    setPdfBusy(true);
    try {
      const { downloadExpenseVoucher } = await import('../../components/common/expenseVoucherPdf');
      await downloadExpenseVoucher(voucher, company, { bankNames: bankNameMap });
    } catch (err) {
      setPdfError(String((err && err.message) || err) || 'failed');
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <>
      {/* While a voucher is open it is the only thing that should reach the
          printer — the list behind it is not part of the slip. */}
      <div className={voucher ? 'no-print' : undefined}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>{t('title')}</h2>
        <button className="btn btn-primary" onClick={openNew}>+ {t('addNew')}</button>
      </div>

      <KpiGrid>
        <Kpi label={t('total')} value={inr(totalAll)} icon="💸" color="var(--red)" />
        <Kpi label={t('thisMonth')} value={inr(totalMonth)} icon="📅" color="var(--blue)" />
        <Kpi label={t('count')} value={expenses.length} icon="📄" color="var(--text)" />
        <Kpi label={t('topCat')} value={topCat ? `${topCat.cat} (${inr(topCat.amt)})` : '—'} icon="📊" color="var(--green)" />
      </KpiGrid>

      {/* Category Breakdown */}
      {catTotals.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>{t('catBreakdown')}</h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {catTotals.map((c) => (
              <span key={c.cat} style={{ padding: '4px 10px', borderRadius: 12, fontSize: 12, background: 'var(--surface2)', color: 'var(--text)' }}>
                {c.cat}: {inr(c.amt)}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Search */}
      <input type="text" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)}
        style={{ width: '100%', maxWidth: 320, padding: '7px 12px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13, marginBottom: 12, boxSizing: 'border-box' }} />

      {/* Table */}
      {filtered.length === 0 ? (
        <div style={{ color: 'var(--text3)', fontSize: 13, padding: '24px 0', textAlign: 'center' }}>{t('noExpenses')}</div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'auto' }}>
          <table className="table table-sm" style={{ minWidth: 700, margin: 0 }}>
            <thead>
              <tr>
                <th>{t('date')}</th>
                <th>{t('voucherNo')}</th>
                <th>{t('category')}</th>
                <th>{t('desc')}</th>
                <th>{t('vendor')}</th>
                <th style={{ textAlign: 'right' }}>{t('amount')}</th>
                <th>{t('mode')}</th>
                <th style={{ width: 150 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id || e._id}>
                  <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{e.date}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: 12, whiteSpace: 'nowrap' }}>
                    {e.voucherNo || <span style={{ color: 'var(--text3)', fontStyle: 'italic' }}>{t('unnumbered')}</span>}
                  </td>
                  <td>
                    <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 11, background: 'var(--blue)', color: '#fff' }}>{e.category || 'General'}</span>
                    {e.anomaly && (e.anomaly.amountOutlier || e.anomaly.possibleDuplicate) && (
                      <span title={e.anomaly.amountOutlier ? t('outlier').replace('X', e.anomaly.amountOutlier.ratio) : t('dup')}
                        style={{ marginLeft: 4, padding: '1px 5px', borderRadius: 4, fontSize: 10, fontWeight: 700, background: 'var(--red)', color: '#fff', cursor: 'help' }}>
                        ⚠
                      </span>
                    )}
                  </td>
                  {/* The full narration on hover: these are bank references,
                      and the useful half is usually past the ellipsis. */}
                  <td title={e.description || ''}
                    style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {e.description || '—'}
                  </td>
                  <td>{e.vendor || '—'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600, color: 'var(--red)' }}>{inr(e.amount)}</td>
                  {/* The MODE is the badge; the account it left is a note under
                      it. Putting the account name in the badge turned a column
                      of one-word tags into a column of banners. */}
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <span style={{ padding: '2px 6px', borderRadius: 4, fontSize: 11, background: e.paymentMode === 'bank' ? 'var(--green)' : 'var(--amber)', color: '#fff' }}>
                      {e.paymentMode === 'bank' ? t('bank') : t('cash')}
                    </span>
                    {e.paymentMode === 'bank' && e.bankAccountId && bankNameMap[e.bankAccountId] && (
                      <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 2, maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis' }}
                        title={bankNameMap[e.bankAccountId]}>
                        {bankNameMap[e.bankAccountId]}
                      </div>
                    )}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn btn-xs btn-ghost" data-testid="exp-voucher"
                      onClick={() => openVoucher(e)}>{t('voucher')}</button>
                    <button className="btn btn-xs btn-ghost" onClick={() => openEdit(e)}>{t('edit')}</button>
                    <button className="btn btn-xs btn-ghost" style={{ color: 'var(--red)' }} onClick={() => remove(e.id || e._id)}>{t('delete')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700, borderTop: '2px solid var(--border)' }}>
                <td colSpan={5}>{t('total')}</td>
                <td style={{ textAlign: 'right', color: 'var(--red)' }}>{inr(totalAll)}</td>
                <td colSpan={2}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Modal Form */}
      {showForm && (
        <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 1000, padding: '40px 16px 24px', overflowY: 'auto' }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowForm(false); }}>
          <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', padding: 20, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.35)' }}>
            <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
              <h3 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>{editItem ? t('edit') : t('addNew')}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setShowForm(false)}
                style={{ fontSize: 16, lineHeight: 1, padding: '4px 8px' }}
              >
                ✕
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="form-group">
                <label>{t('date')}</label>
                <input className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </div>
              <div className="form-group">
                <label>{t('amount')}</label>
                <input className="input" type="number" step="0.01" min="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" />
              </div>
              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label style={{ margin: 0 }}>{t('category')}</label>
                  {!isAddingCat && (
                    <button
                      type="button"
                      className="btn btn-xs btn-ghost"
                      style={{ color: 'var(--blue)', fontWeight: 600, padding: '0 4px', fontSize: 11 }}
                      onClick={() => { setIsAddingCat(true); setNewCatName(''); }}
                    >
                      {t('addCat')}
                    </button>
                  )}
                </div>
                {isAddingCat ? (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      className="input"
                      autoFocus
                      placeholder={t('newCatPlaceholder')}
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') { e.preventDefault(); handleAddNewCategory(); }
                        if (e.key === 'Escape') { setIsAddingCat(false); setNewCatName(''); }
                      }}
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={addingCat || !newCatName.trim()}
                      onClick={handleAddNewCategory}
                    >
                      {addingCat ? '…' : t('save')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => { setIsAddingCat(false); setNewCatName(''); }}
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <select
                    className="input"
                    value={form.category}
                    onChange={(e) => {
                      if (e.target.value === '__add_new__') {
                        setIsAddingCat(true);
                        setNewCatName('');
                      } else {
                        setForm({ ...form, category: e.target.value });
                      }
                    }}
                  >
                    {allCats.map((c) => <option key={c} value={c}>{c}</option>)}
                    <option value="__add_new__">+ Add new category…</option>
                  </select>
                )}
                {suggested && suggested !== form.category && !isAddingCat && (
                  <div style={{ marginTop: 4, fontSize: 11, color: 'var(--blue)', display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span>{t('suggest')} {suggested}</span>
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => setForm({ ...form, category: suggested })}>{t('useSugg')}</button>
                  </div>
                )}
              </div>
              <div className="form-group">
                <label>{t('mode')}</label>
                <select className="input" value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })}>
                  <option value="cash">{t('cash')}</option>
                  <option value="bank">{t('bank')}</option>
                </select>
              </div>
              <BankAccountSelect
                label="Paid from"
                mode={form.paymentMode}
                value={form.bankAccountId}
                onChange={(v) => setForm({ ...form, bankAccountId: v })}
              />
              <div className="form-group">
                <label>{t('branch')}</label>
                <BranchSelect value={form.branchId} onChange={(v) => setForm({ ...form, branchId: v })} />
              </div>
              <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                <label>{t('desc')}</label>
                <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. Office rent for July" />
              </div>
              <div className="form-group">
                <label>{t('vendor')}</label>
                <input className="input" value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
              </div>
              <div className="form-group">
                <label>{t('ref')}</label>
                <input className="input" value={form.invoiceRef} onChange={(e) => setForm({ ...form, invoiceRef: e.target.value })} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
              <button className="btn btn-ghost" onClick={() => setShowForm(false)}>{t('cancel')}</button>
              <button className="btn btn-primary" disabled={saving || !form.amount} onClick={save}>{saving ? '…' : t('save')}</button>
            </div>
          </div>
        </div>
      )}
      </div>

      {/* The voucher itself */}
      {voucher && (
        <div className="ev-overlay"
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, overflowY: 'auto', padding: '24px 16px' }}
          onClick={(ev) => { if (ev.target === ev.currentTarget) setVoucher(null); }}>
          <div style={{ maxWidth: '210mm', margin: '0 auto' }}>
            <div className="no-print flex" style={{ gap: 8, justifyContent: 'flex-end', marginBottom: 10, flexWrap: 'wrap' }}>
              <button className="btn btn-sm" data-testid="ev-download" disabled={pdfBusy} onClick={downloadVoucher}>
                {pdfBusy ? t('preparing') : t('download')}
              </button>
              <button className="btn btn-primary btn-sm" data-testid="ev-print" onClick={() => window.print()}>
                {t('print')}
              </button>
              <button className="btn btn-ghost btn-sm" data-testid="ev-close"
                style={{ color: '#fff' }} onClick={() => setVoucher(null)}>✕</button>
            </div>
            {pdfError && (
              <div className="no-print" data-testid="ev-pdf-error"
                style={{ color: '#fff', background: '#b91c1c', padding: '6px 10px', borderRadius: 6, marginBottom: 10, fontSize: 13 }}>
                {t('pdfFailed')}
              </div>
            )}
            <ExpenseVoucher expense={voucher} company={company} bankNames={bankNameMap} />
          </div>
        </div>
      )}
    </>
  );
}

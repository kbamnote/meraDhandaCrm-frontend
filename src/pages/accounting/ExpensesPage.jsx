/**
 * Expenses — /expenses. CRUD for business expenses with category breakdown,
 * payment mode tracking, and automatic ledger posting (Dr Expense, Cr Cash/Bank).
 */
import { useEffect, useMemo, useState } from 'react';
import { accountingApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { inr } from '../../components/common/DashboardCharts';
import BranchSelect from '../../components/common/BranchSelect';
import BankAccountSelect, { loadFundingAccounts } from '../../components/common/BankAccountSelect';
import ExpenseVoucher from '../../components/common/ExpenseVoucher';
import ExportButtons from '../../components/common/reportExport';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;
const isoLocal = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};
const today = () => isoLocal(new Date());

function getPresetRange(preset) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  if (preset === 'today') {
    const t = isoLocal(now);
    return { from: t, to: t };
  }
  if (preset === 'thisWeek') {
    const start = new Date(now);
    const day = start.getDay();
    const diff = day === 0 ? 6 : day - 1; // Monday start
    start.setDate(start.getDate() - diff);
    return { from: isoLocal(start), to: isoLocal(now) };
  }
  if (preset === 'thisMonth') {
    return { from: isoLocal(new Date(y, m, 1)), to: isoLocal(new Date(y, m + 1, 0)) };
  }
  if (preset === 'lastMonth') {
    return { from: isoLocal(new Date(y, m - 1, 1)), to: isoLocal(new Date(y, m, 0)) };
  }
  if (preset === 'thisFy') {
    const fyStartYear = m >= 3 ? y : y - 1;
    return { from: `${fyStartYear}-04-01`, to: `${fyStartYear + 1}-03-31` };
  }
  return { from: '', to: '' };
}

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
  allCategories: { en: 'All Categories', hi: 'सभी श्रेणियां', hinglish: 'All Categories' },
  allDates:      { en: 'All Dates', hi: 'सभी तारीखें', hinglish: 'All Dates' },
  today:         { en: 'Today', hi: 'आज', hinglish: 'Today' },
  thisWeek:      { en: 'This Week', hi: 'इस सप्ताह', hinglish: 'This Week' },
  lastMonth:     { en: 'Last Month', hi: 'पिछले महीने', hinglish: 'Last Month' },
  thisFy:        { en: 'This FY', hi: 'इस वित्त वर्ष', hinglish: 'This FY' },
  customRange:   { en: 'Custom Range', hi: 'कस्टम तारीख', hinglish: 'Custom Range' },
  clearFilters:  { en: 'Clear Filters', hi: 'फ़िल्टर हटाएँ', hinglish: 'Clear Filters' },
  noMatches:     { en: 'No expenses match these filters.', hi: 'इन फ़िल्टर से कोई खर्च नहीं मिला।', hinglish: 'No expenses match these filters.' },
  openingBalance:{ en: 'Opening Balance', hi: 'ओपनिंग बैलेंस', hinglish: 'Opening Balance' },
  closingBalance:{ en: 'Closing Balance', hi: 'क्लोज़िंग बैलेंस', hinglish: 'Closing Balance' },
  periodTotal:   { en: 'Period Total', hi: 'अवधि का कुल', hinglish: 'Period Total' },
  balance:       { en: 'Balance', hi: 'बैलेंस', hinglish: 'Balance' },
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
  const [catFilter, setCatFilter] = useState('');
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [baseOpeningInput, setBaseOpeningInput] = useState(() => {
    try { return localStorage.getItem('expenses_opening_balance') || ''; } catch { return ''; }
  });
  const handleOpeningChange = (val) => {
    setBaseOpeningInput(val);
    try {
      if (val === '') localStorage.removeItem('expenses_opening_balance');
      else localStorage.setItem('expenses_opening_balance', val);
    } catch {}
  };
  const fmtBal = (v) => (v < 0 ? `- ${inr(Math.abs(v))}` : inr(v));
  const [datePreset, setDatePreset] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showAddCatBar, setShowAddCatBar] = useState(false);
  const [barCatName, setBarCatName] = useState('');
  const [addingBarCat, setAddingBarCat] = useState(false);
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

  const saveNewCategory = async (rawName, { selectInForm = false } = {}) => {
    const name = String(rawName || '').replace(/\s+/g, ' ').trim();
    if (!name) return false;
    const existing = allCats.find((c) => c.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (selectInForm) setForm((f) => ({ ...f, category: existing }));
      else setCatFilter(existing);
      return true;
    }
    const res = await accountingApi.createExpenseCategory({ name });
    const savedName = res?.name || name;
    setCategories((prev) => Array.from(new Set([...prev, savedName])).sort((a, b) => a.localeCompare(b)));
    if (selectInForm) setForm((f) => ({ ...f, category: savedName }));
    return true;
  };

  const handleAddNewCategory = async () => {
    if (!newCatName.trim()) return;
    setAddingCat(true);
    try {
      await saveNewCategory(newCatName, { selectInForm: true });
      setIsAddingCat(false);
      setNewCatName('');
    } catch (err) {
      alert(err?.response?.data?.error || 'Failed to save category');
    } finally {
      setAddingCat(false);
    }
  };

  const handleAddBarCategory = async (e) => {
    if (e) e.preventDefault();
    if (!barCatName.trim() || addingBarCat) return;
    setAddingBarCat(true);
    try {
      await saveNewCategory(barCatName, { selectInForm: false });
      setShowAddCatBar(false);
      setBarCatName('');
    } catch (err) {
      alert(err?.response?.data?.error || 'Failed to save category');
    } finally {
      setAddingBarCat(false);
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

  const hasActiveFilter = !!(q.trim() || catFilter || dateFrom || dateTo);

  const changeDatePreset = (preset) => {
    setDatePreset(preset);
    if (preset === 'custom') return;
    const { from, to } = getPresetRange(preset);
    setDateFrom(from);
    setDateTo(to);
  };

  const clearAllFilters = () => {
    setQ('');
    setCatFilter('');
    setDatePreset('all');
    setDateFrom('');
    setDateTo('');
  };

  const dateAndSearchFiltered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return expenses
      .filter((e) => {
        const d = String(e.date || '').slice(0, 10);
        if (dateFrom && (!d || d < dateFrom)) return false;
        if (dateTo && (!d || d > dateTo)) return false;
        if (!s) return true;
        return (
          (e.category || '').toLowerCase().includes(s) ||
          (e.description || '').toLowerCase().includes(s) ||
          (e.vendor || '').toLowerCase().includes(s) ||
          (e.voucherNo || '').toLowerCase().includes(s) ||
          (e.invoiceRef || '').toLowerCase().includes(s)
        );
      })
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }, [expenses, q, dateFrom, dateTo]);

  const filtered = useMemo(() => {
    if (!catFilter) return dateAndSearchFiltered;
    const target = catFilter.toLowerCase();
    return dateAndSearchFiltered.filter((e) => (e.category || 'General').toLowerCase() === target);
  }, [dateAndSearchFiltered, catFilter]);

  // KPIs & Running Opening / Closing Balance (each expense deducts from balance)
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const baseOpening = round2(Number(baseOpeningInput) || 0);
  const priorExpenses = useMemo(() => {
    if (!dateFrom) return 0;
    const s = q.trim().toLowerCase();
    const targetCat = catFilter.toLowerCase();
    return round2(
      expenses
        .filter((e) => {
          const d = String(e.date || '').slice(0, 10);
          if (!d || d >= dateFrom) return false;
          if (targetCat && (e.category || 'General').toLowerCase() !== targetCat) return false;
          if (!s) return true;
          return (
            (e.category || '').toLowerCase().includes(s) ||
            (e.description || '').toLowerCase().includes(s) ||
            (e.vendor || '').toLowerCase().includes(s) ||
            (e.voucherNo || '').toLowerCase().includes(s) ||
            (e.invoiceRef || '').toLowerCase().includes(s)
          );
        })
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
    );
  }, [expenses, dateFrom, q, catFilter]);
  const openingAmount = round2(baseOpening - priorExpenses);
  const totalFiltered = round2(filtered.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const closingAmount = round2(openingAmount - totalFiltered);
  // Chronological (oldest → newest) so running balance deducts cleanly top-to-bottom;
  // preserve incoming order for expenses on the same date.
  const rowsWithBalance = useMemo(() => {
    const ordered = filtered
      .map((e, idx) => ({ e, idx }))
      .sort((a, b) => {
        const da = String(a.e.date || '');
        const db = String(b.e.date || '');
        if (da !== db) return da.localeCompare(db);
        return a.idx - b.idx;
      })
      .map(({ e }) => e);
    let bal = openingAmount;
    return ordered.map((e) => {
      bal = round2(bal - (Number(e.amount) || 0));
      return { ...e, runningBalance: bal };
    });
  }, [filtered, openingAmount]);
  const totalMonth = round2(expenses.filter((e) => (e.date || '').startsWith(thisMonth)).reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const catTotals = useMemo(() => {
    const m = {};
    dateAndSearchFiltered.forEach((e) => {
      const cat = e.category || 'General';
      m[cat] = (m[cat] || 0) + (Number(e.amount) || 0);
    });
    return Object.entries(m).map(([cat, amt]) => ({ cat, amt: round2(amt) })).sort((a, b) => b.amt - a.amt);
  }, [dateAndSearchFiltered]);
  const topCat = useMemo(() => {
    if (catFilter) {
      return totalFiltered > 0 ? { cat: catFilter, amt: totalFiltered } : null;
    }
    return catTotals.length > 0 ? catTotals[0] : null;
  }, [catFilter, catTotals, totalFiltered]);

  const exportGrid = useMemo(() => {
    const openingLabel = dateFrom ? `${t('openingBalance')} (before ${dateFrom})` : t('openingBalance');
    const closingLabel = dateTo ? `${t('closingBalance')} (up to ${dateTo})` : t('closingBalance');
    const headers = [t('date'), t('voucherNo'), t('category'), t('desc'), t('vendor'), t('ref'), t('mode'), t('amount'), t('balance')];
    const detailRows = rowsWithBalance.map((e) => {
      const modeLabel = e.paymentMode === 'bank'
        ? (e.bankAccountId && bankNameMap[e.bankAccountId] ? `Bank (${bankNameMap[e.bankAccountId]})` : 'Bank')
        : 'Cash';
      return [
        e.date || '',
        e.voucherNo || '',
        e.category || 'General',
        e.description || '',
        e.vendor || '',
        e.invoiceRef || '',
        modeLabel,
        round2(e.amount),
        round2(e.runningBalance),
      ];
    });
    return {
      headers,
      rows: [
        [dateFrom || '-', openingLabel, '', '', '', '', '', '', round2(openingAmount)],
        ...detailRows,
        ['', t('periodTotal'), '', '', '', '', '', round2(totalFiltered), round2(closingAmount)],
        [dateTo || '-', closingLabel, '', '', '', '', '', '', round2(closingAmount)],
      ],
      pdfDocument: async () => {
        const { buildExpenseReportPdf } = await import('../../components/common/expenseReportPdf');
        return buildExpenseReportPdf({
          company,
          rows: rowsWithBalance,
          bankNames: bankNameMap,
          from: dateFrom,
          to: dateTo,
          category: catFilter,
          search: q.trim(),
          opening: openingAmount,
          periodTotal: totalFiltered,
          closing: closingAmount,
        });
      },
    };
  }, [rowsWithBalance, bankNameMap, company, dateFrom, dateTo, catFilter, q, openingAmount, totalFiltered, closingAmount]); // eslint-disable-line react-hooks/exhaustive-deps

  const exportFileBase = `expenses-${dateFrom || 'all'}${dateTo ? `-to-${dateTo}` : ''}`;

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
    const byKey = new Map();
    for (const raw of [...CATEGORIES, ...categories, ...expenses.map((e) => e.category)]) {
      const name = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!byKey.has(key)) byKey.set(key, name);
    }
    return [...byKey.values()].sort((a, b) => a.localeCompare(b));
  }, [categories, expenses]);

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
        <h2 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>{t('title')}</h2>
        <div className="flex items-center" style={{ gap: 8, flexWrap: 'wrap' }}>
          <ExportButtons
            title={`${t('title')} Report`}
            grid={exportGrid}
            fileBase={exportFileBase}
            size="sm"
            labels={{ excel: 'Download Excel', pdf: 'Download PDF', print: 'Print PDF' }}
          />
          <button className="btn btn-primary btn-sm" onClick={openNew}>+ {t('addNew')}</button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div className="card" style={{ padding: '12px 14px', minWidth: 0 }}>
          <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 4 }}>{t('openingBalance')}</div>
          <input
            type="number"
            step="0.01"
            className="input"
            aria-label={t('openingBalance')}
            placeholder="0.00"
            value={baseOpeningInput}
            onChange={(e) => handleOpeningChange(e.target.value)}
            style={{ fontSize: 16, fontWeight: 700, padding: '4px 8px', height: 34, margin: 0, fontVariantNumeric: 'tabular-nums' }}
          />
          {dateFrom && priorExpenses > 0 && (
            <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
              Period open: {fmtBal(openingAmount)}
            </div>
          )}
        </div>
        <div className="card" style={{ padding: '12px 14px', minWidth: 0 }}>
          <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 4 }}>{dateFrom || dateTo ? t('periodTotal') : t('total')}</div>
          <div style={{ fontSize: 19, fontWeight: 700, color: 'var(--red)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            {inr(totalFiltered)}
          </div>
        </div>
        <div className="card" style={{ padding: '12px 14px', minWidth: 0 }}>
          <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 4 }}>{t('closingBalance')}</div>
          <div style={{ fontSize: 19, fontWeight: 700, color: closingAmount < 0 ? 'var(--red)' : 'var(--blue)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            {fmtBal(closingAmount)}
          </div>
        </div>
        <div className="card" style={{ padding: '12px 14px', minWidth: 0 }}>
          <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 4 }}>{t('thisMonth')}</div>
          <div style={{ fontSize: 19, fontWeight: 700, color: 'var(--blue)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            {inr(totalMonth)}
          </div>
        </div>
        <div className="card" style={{ padding: '12px 14px', minWidth: 0 }}>
          <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 4 }}>{t('count')}</div>
          <div style={{ fontSize: 19, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            {hasActiveFilter ? `${filtered.length} / ${expenses.length}` : expenses.length}
          </div>
        </div>
        <div className="card" style={{ padding: '12px 14px', minWidth: 0 }}>
          <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 4 }}>{t('topCat')}</div>
          <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--green)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums' }}
            title={topCat ? `${topCat.cat} (${inr(topCat.amt)})` : ''}>
            {topCat ? topCat.cat : '—'}
          </div>
          {topCat && (
            <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
              {inr(topCat.amt)}
            </div>
          )}
        </div>
      </div>

      {/* Category Breakdown (collapsible dropdown, clickable pills to filter) */}
      {catTotals.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div
            role="button"
            tabIndex={0}
            aria-expanded={showBreakdown}
            onClick={() => setShowBreakdown((open) => !open)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setShowBreakdown((open) => !open);
              }
            }}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>
                {t('catBreakdown')} ({catTotals.length})
              </h3>
              {catFilter && (
                <span
                  style={{
                    padding: '2px 8px',
                    borderRadius: 10,
                    fontSize: 11.5,
                    background: 'var(--blue)',
                    color: '#fff',
                    fontWeight: 600,
                  }}
                >
                  {catFilter}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {catFilter && (
                <button
                  type="button"
                  className="btn btn-xs btn-ghost"
                  onClick={(e) => { e.stopPropagation(); setCatFilter(''); }}
                >
                  {t('allCategories')} ✕
                </button>
              )}
              <span style={{ fontSize: 12, color: 'var(--text3)' }}>{showBreakdown ? '▲' : '▼'}</span>
            </div>
          </div>
          {showBreakdown && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              {catTotals.map((c) => {
                const active = catFilter.toLowerCase() === c.cat.toLowerCase();
                return (
                  <button
                    key={c.cat}
                    type="button"
                    onClick={() => setCatFilter(active ? '' : c.cat)}
                    title={active ? 'Click to clear category filter' : `Filter by ${c.cat}`}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 12,
                      fontSize: 12,
                      border: active ? '1px solid var(--blue)' : '1px solid transparent',
                      background: active ? 'var(--blue)' : 'var(--surface2)',
                      color: active ? '#fff' : 'var(--text)',
                      cursor: 'pointer',
                      fontWeight: active ? 600 : 400,
                    }}
                  >
                    {c.cat}: {inr(c.amt)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Search, Category Filter, Add Category & Date Filter Bar */}
      <div
        className="card"
        style={{
          padding: 10,
          marginBottom: 12,
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <input
          type="text"
          className="input"
          placeholder={t('search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ flex: '1 1 200px', maxWidth: 260, minWidth: 160, margin: 0 }}
        />

        <select
          className="input"
          aria-label={t('category')}
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          style={{ width: 'auto', minWidth: 150, margin: 0 }}
        >
          <option value="">{t('allCategories')}</option>
          {allCats.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        {!showAddCatBar ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => { setShowAddCatBar(true); setBarCatName(''); }}
          >
            {t('addCat')}
          </button>
        ) : (
          <form onSubmit={handleAddBarCategory} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              type="text"
              className="input"
              autoFocus
              maxLength={60}
              placeholder={t('newCatPlaceholder')}
              value={barCatName}
              onChange={(e) => setBarCatName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { setShowAddCatBar(false); setBarCatName(''); } }}
              style={{ width: 170, margin: 0 }}
            />
            <button type="submit" className="btn btn-primary btn-xs" disabled={addingBarCat || !barCatName.trim()}>
              {addingBarCat ? '…' : t('save')}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => { setShowAddCatBar(false); setBarCatName(''); }}
            >
              ✕
            </button>
          </form>
        )}

        <select
          className="input"
          aria-label="Date range"
          value={datePreset}
          onChange={(e) => changeDatePreset(e.target.value)}
          style={{ width: 'auto', minWidth: 130, margin: 0 }}
        >
          <option value="all">{t('allDates')}</option>
          <option value="today">{t('today')}</option>
          <option value="thisWeek">{t('thisWeek')}</option>
          <option value="thisMonth">{t('thisMonth')}</option>
          <option value="lastMonth">{t('lastMonth')}</option>
          <option value="thisFy">{t('thisFy')}</option>
          <option value="custom">{t('customRange')}</option>
        </select>

        <input
          type="date"
          className="input"
          aria-label="From date"
          title="From date"
          value={dateFrom}
          onChange={(e) => { setDateFrom(e.target.value); setDatePreset('custom'); }}
          style={{ width: 'auto', margin: 0 }}
        />
        <span style={{ fontSize: 12, color: 'var(--text3)' }}>to</span>
        <input
          type="date"
          className="input"
          aria-label="To date"
          title="To date"
          value={dateTo}
          onChange={(e) => { setDateTo(e.target.value); setDatePreset('custom'); }}
          style={{ width: 'auto', margin: 0 }}
        />

        {hasActiveFilter && (
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            style={{ marginLeft: 'auto', color: 'var(--red)' }}
            onClick={clearAllFilters}
          >
            {t('clearFilters')}
          </button>
        )}
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="card" style={{ color: 'var(--text3)', fontSize: 13, padding: '28px 16px', textAlign: 'center' }}>
          <div>{hasActiveFilter ? t('noMatches') : t('noExpenses')}</div>
          {hasActiveFilter && (
            <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 10 }} onClick={clearAllFilters}>
              {t('clearFilters')}
            </button>
          )}
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="crm-table" style={{ width: '100%', minWidth: 1090, tableLayout: 'fixed', borderCollapse: 'collapse' }}>
            <colgroup>
              <col style={{ width: 96 }} />
              <col style={{ width: 136 }} />
              <col style={{ width: 122 }} />
              <col />
              <col style={{ width: 106 }} />
              <col style={{ width: 112 }} />
              <col style={{ width: 124 }} />
              <col style={{ width: 152 }} />
              <col style={{ width: 146 }} />
            </colgroup>
            <thead>
              <tr>
                <th style={{ padding: '11px 12px', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)' }}>{t('date')}</th>
                <th style={{ padding: '11px 12px', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)' }}>{t('voucherNo')}</th>
                <th style={{ padding: '11px 12px', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)' }}>{t('category')}</th>
                <th style={{ padding: '11px 12px', borderRight: '1px solid var(--border)' }}>{t('desc')}</th>
                <th style={{ padding: '11px 12px', borderRight: '1px solid var(--border)' }}>{t('vendor')}</th>
                <th style={{ padding: '11px 12px', textAlign: 'right', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)' }}>{t('amount')}</th>
                <th style={{ padding: '11px 12px', textAlign: 'right', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)' }}>{t('balance')}</th>
                <th style={{ padding: '11px 12px', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)' }}>{t('mode')}</th>
                <th style={{ padding: '11px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ background: 'var(--surface2)', fontWeight: 600 }}>
                <td style={{ padding: '9px 12px', fontFamily: 'monospace', fontSize: 12, color: 'var(--text3)', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)' }}>
                  {dateFrom || '—'}
                </td>
                <td colSpan={4} style={{ padding: '9px 12px', fontSize: 12.5, color: 'var(--text)', borderRight: '1px solid var(--border)' }}>
                  {dateFrom ? `${t('openingBalance')} (before ${dateFrom})` : t('openingBalance')}
                </td>
                <td style={{ padding: '9px 12px', textAlign: 'right', color: 'var(--text3)', whiteSpace: 'nowrap', fontSize: 12.5, borderRight: '1px solid var(--border)' }}>
                  —
                </td>
                <td style={{ padding: '9px 12px', textAlign: 'right', color: openingAmount < 0 ? 'var(--red)' : 'var(--text)', whiteSpace: 'nowrap', fontSize: 13, fontWeight: 700, borderRight: '1px solid var(--border)' }}>
                  {fmtBal(openingAmount)}
                </td>
                <td colSpan={2} style={{ padding: '9px 12px' }}></td>
              </tr>
              {rowsWithBalance.map((e) => (
                <tr key={e.id || e._id} style={{ verticalAlign: 'middle' }}>
                  <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 12, color: 'var(--text2)', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)' }}>
                    {e.date}
                  </td>
                  <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 11.5, color: 'var(--text2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', borderRight: '1px solid var(--border)' }}
                    title={e.voucherNo || ''}>
                    {e.voucherNo || <span style={{ color: 'var(--text3)', fontStyle: 'italic' }}>{t('unnumbered')}</span>}
                  </td>
                  <td style={{ padding: '10px 12px', borderRight: '1px solid var(--border)' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', maxWidth: '100%' }}>
                      <span style={{ padding: '3px 9px', borderRadius: 10, fontSize: 11, fontWeight: 600, background: 'var(--blue)', color: '#fff', lineHeight: 1.3 }}>
                        {e.category || 'General'}
                      </span>
                      {e.anomaly && (e.anomaly.amountOutlier || e.anomaly.possibleDuplicate) && (
                        <span title={e.anomaly.amountOutlier ? t('outlier').replace('X', e.anomaly.amountOutlier.ratio) : t('dup')}
                          style={{ padding: '1px 5px', borderRadius: 4, fontSize: 10, fontWeight: 700, background: 'var(--red)', color: '#fff', cursor: 'help' }}>
                          ⚠
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ padding: '10px 12px', fontSize: 12.5, lineHeight: 1.4, color: 'var(--text)', overflowWrap: 'anywhere', borderRight: '1px solid var(--border)' }}>
                    <div>{e.description || <span style={{ color: 'var(--text3)' }}>—</span>}</div>
                    {e.invoiceRef && (
                      <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                        Ref: {e.invoiceRef}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '10px 12px', fontSize: 12.5, color: e.vendor ? 'var(--text)' : 'var(--text3)', overflowWrap: 'anywhere', borderRight: '1px solid var(--border)' }}>
                    {e.vendor || '—'}
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, fontSize: 13, color: 'var(--red)', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)' }}>
                    {inr(e.amount)}
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, fontSize: 13, color: e.runningBalance < 0 ? 'var(--red)' : 'var(--text)', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)' }}>
                    {fmtBal(e.runningBalance)}
                  </td>
                  <td style={{ padding: '10px 12px', borderRight: '1px solid var(--border)' }}>
                    <span style={{ display: 'inline-block', padding: '2px 7px', borderRadius: 4, fontSize: 11, fontWeight: 600, background: e.paymentMode === 'bank' ? 'var(--green)' : 'var(--amber)', color: '#fff' }}>
                      {e.paymentMode === 'bank' ? t('bank') : t('cash')}
                    </span>
                    {e.paymentMode === 'bank' && e.bankAccountId && bankNameMap[e.bankAccountId] && (
                      <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        title={bankNameMap[e.bankAccountId]}>
                        {bankNameMap[e.bankAccountId]}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '10px 10px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <button className="btn btn-xs btn-ghost" data-testid="exp-voucher" style={{ padding: '4px 6px' }}
                        onClick={() => openVoucher(e)}>{t('voucher')}</button>
                      <button className="btn btn-xs btn-ghost" style={{ padding: '4px 6px' }} onClick={() => openEdit(e)}>{t('edit')}</button>
                      <button className="btn btn-xs btn-ghost" style={{ padding: '4px 6px', color: 'var(--red)' }} onClick={() => remove(e.id || e._id)}>{t('delete')}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700, borderTop: '2px solid var(--border)', background: 'var(--surface)' }}>
                <td colSpan={5} style={{ padding: '10px 12px', fontSize: 13, borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
                  {dateFrom || dateTo ? t('periodTotal') : t('total')}
                </td>
                <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 13.5, color: 'var(--red)', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
                  {inr(totalFiltered)}
                </td>
                <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 13.5, color: closingAmount < 0 ? 'var(--red)' : 'var(--blue)', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
                  {fmtBal(closingAmount)}
                </td>
                <td colSpan={2} style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)' }}></td>
              </tr>
              <tr style={{ fontWeight: 700, background: 'var(--surface2)' }}>
                <td style={{ padding: '10px 12px', fontFamily: 'monospace', fontSize: 12, color: 'var(--text3)', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)', borderBottom: 'none' }}>
                  {dateTo || '—'}
                </td>
                <td colSpan={4} style={{ padding: '10px 12px', fontSize: 13, color: 'var(--text)', borderRight: '1px solid var(--border)', borderBottom: 'none' }}>
                  {dateTo ? `${t('closingBalance')} (up to ${dateTo})` : t('closingBalance')}
                </td>
                <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 12.5, color: 'var(--text3)', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)', borderBottom: 'none' }}>
                  —
                </td>
                <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 13.5, color: closingAmount < 0 ? 'var(--red)' : 'var(--blue)', whiteSpace: 'nowrap', borderRight: '1px solid var(--border)', borderBottom: 'none' }}>
                  {fmtBal(closingAmount)}
                </td>
                <td colSpan={2} style={{ padding: '10px 12px', borderBottom: 'none' }}></td>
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
                <textarea
                  className="input"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="e.g. Office rent for July / full narration or reason"
                />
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

/**
 * Record Payment In / Payment Out.
 *
 * Choose the party and select the invoices that this receipt settles.
 * Amounts are distributed among the selected bills and can be overridden.
 *
 * The amount and the discount are separate: a settlement discount is money
 * written off, not money received, so ₹9,800 with ₹200 discount clears a
 * ₹10,000 bill. Anything the bills do not absorb stays on account.
 */
import Icon from '../../components/common/Icon';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { accountingApi, describeError } from '../../services/api';
import { showToast } from '../../components/common/toast';
import { inr } from '../../components/common/DashboardCharts';
import BankAccountSelect from '../../components/common/BankAccountSelect';
import { PAY_MODES, isCashMode, modeOptions } from '../../config/payModes';

const R2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const initialSelection = (rows) => new Set(rows.length === 1 ? [rows[0].id] : []);
// A <select> value that is not a rate but an action. Distinctive enough that
// it can never collide with a list index.
const ADD_NEW = '__add_tds_rate__';
const todayStr = () => new Date().toISOString().slice(0, 10);
const pretty = (iso) => (iso ? iso.split('-').reverse().join('-') : '—');

/**
 * The payment form itself.
 *
 * Separated from the page so the Parties screen can show exactly these
 * fields rather than a smaller copy of them — the copy it had carried no
 * voucher number, no discount and no per-bill TDS, and the two would have
 * gone on diverging.
 *
 * @param lockedParty  when given, the party is fixed and the picker hidden:
 *                     opened from a party's own page there is nothing to
 *                     search for. { id, name, type }
 * @param embedded     drop the page header; the host supplies its own.
 * @param onSaved      passed the server's reply.
 */
export function PaymentForm({
  direction, lockedParty = null, embedded = false, editId = null, onCancel, onSaved,
}) {
  const out = direction === 'out';

  const [voucher, setVoucher] = useState(null);
  const [party, setParty] = useState(lockedParty);
  const [q, setQ] = useState('');
  const [matches, setMatches] = useState([]);
  const [bills, setBills] = useState(null);
  // Offers the party is holding — a proforma or a quotation. They are NOT
  // bills and cannot be settled, which is why they are absent from the list
  // above; counted here only so the empty state can say so.
  const [offers, setOffers] = useState(0);
  const [alloc, setAlloc] = useState({});        // billId -> money typed on that row
  const [touched, setTouched] = useState(false); // has the user overridden?
  // Per-bill TDS and write-off: relief that is not money. billId -> amount.
  const [rowTds, setRowTds] = useState({});
  const [rowDisc, setRowDisc] = useState({});
  const [applying, setApplying] = useState(null); // { bill, kind: 'tds' | 'discount' }
  // Select the intended bills before allocating a payment with multiple open invoices.
  const [picked, setPicked] = useState(() => new Set());
  const [keepOnAccount, setKeepOnAccount] = useState(false);
  const [billQ, setBillQ] = useState('');
  const [sections, setSections] = useState([]);
  const [form, setForm] = useState({
    amount: '', discount: '', date: todayStr(), mode: 'Cash', bankAccountId: '', reference: '', notes: '',
  });
  const [saving, setSaving] = useState(false);
  // The voucher being corrected, once it has loaded. Everything waits on
  // it: prefilling half a form and then overwriting it is worse than a
  // moment of 'Loading'.
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    // An edit keeps the number it was issued under, so nothing is peeked.
    if (editId) return;
    accountingApi.paymentNumber(direction).then(setVoucher).catch(() => setVoucher(null));
  }, [direction, editId]);

  /**
   * Open an existing voucher.
   *
   * Its bills are fetched with `forPayment`, so the ones it already settled
   * come back even though they now owe nothing — they owe nothing BECAUSE of
   * this payment, and leaving them out would hide the rows being edited.
   */
  useEffect(() => {
    if (!editId) return;
    let dead = false;
    (async () => {
      try {
        const p = await accountingApi.payment(editId);
        if (dead) return;
        setEditing(p);
        setParty({ id: p.partyId, name: p.partyName, type: p.partyType });
        setForm({
          amount: String(p.amount ?? ''),
          discount: String(p.paymentDiscount ?? p.discount ?? ''),
          date: p.date || todayStr(),
          mode: p.mode || 'Cash',
          bankAccountId: p.bankAccountId || '',
          reference: p.reference || '',
          notes: p.notes || '',
        });

        const r = await accountingApi.openBills(p.partyId, p.partyType, editId);
        if (dead) return;
        const rows = r.rows || [];
        setBills(rows);

        // Restore the split exactly as it was recorded, and tick only the
        // bills it touched — not every open bill, which is the default for a
        // NEW payment but would silently re-spread an edited one.
        const money = {}; const tds = {}; const disc = {};
        for (const a of p.settled) {
          if (!a.invoiceId) continue;
          money[a.invoiceId] = a.received;
          if (a.tds) tds[a.invoiceId] = a.tds;
          if (a.discount) disc[a.invoiceId] = a.discount;
        }
        setAlloc(money); setRowTds(tds); setRowDisc(disc);
        setTouched(true);
        setPicked(new Set(p.settled.map((a) => a.invoiceId).filter(Boolean)));
        setKeepOnAccount(p.settled.length === 0);
      } catch (e) {
        if (!dead) showToast(describeError(e, 'Could not open this payment'), 'error');
      }
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  // Opened against a party, its bills are fetched straight away — nobody is
  // going to pick it from a list it is already the answer to.
  useEffect(() => {
    if (!lockedParty || editId) return;
    const settles = out ? lockedParty.type === 'vendor' : lockedParty.type === 'client';
    if (!settles) { setBills([]); return; }
    accountingApi.openBills(lockedParty.id, lockedParty.type)
      .then((r) => { setBills(r.rows || []); setOffers(Number(r.offers) || 0); setPicked(initialSelection(r.rows || [])); })
      .catch((e) => {
        setBills([]);
        showToast(describeError(e, 'Could not load this party\u2019s bills'), 'error');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedParty && lockedParty.id, out]);

  // The statutory rate table, for the Apply TDS picker. Only a receipt can
  // carry TDS withheld BY someone: on a payment out we are the one deducting,
  // which is the TDS voucher screen's job, not this one.
  useEffect(() => {
    if (out) return;
    accountingApi.tdsSections().then((r) => setSections(Array.isArray(r) ? r : [])).catch(() => setSections([]));
  }, [out]);

  // ── party search ────────────────────────────────────────────────────────
  // EVERY party, both customers and suppliers, on both screens. They live in
  // separate collections here, so searching only one hid every party filed on
  // the other — and a printing shop buys from and sells to the same people.
  // An empty query browses rather than returning nothing.
  useEffect(() => {
    if (party || lockedParty) { setMatches([]); return undefined; }
    const id = setTimeout(() => {
      accountingApi.searchParties(q.trim(), null)
        .then((r) => setMatches(Array.isArray(r) ? r : []))
        .catch(() => setMatches([]));
    }, q.trim() ? 250 : 0);
    return () => clearTimeout(id);
  }, [q, party, lockedParty]);

  // A payment settles bills only when the money flows the way bills are paid:
  // a customer paying in, or a supplier being paid out. The other two
  // combinations are refunds — real, but they move the party's balance and
  // settle nothing, so there is no bill list to show.
  const settlesBills = party && (out ? party.type === 'vendor' : party.type === 'client');

  const pickParty = async (p) => {
    setParty(p); setMatches([]); setBills(null);
    setAlloc({}); setTouched(false); setRowTds({}); setRowDisc({}); setPicked(new Set());
    setKeepOnAccount(false);
    const settles = out ? p.type === 'vendor' : p.type === 'client';
    if (!settles) { setBills([]); return; }
    try {
      const r = await accountingApi.openBills(p.id, p.type);
      setBills(r.rows || []);
      setOffers(Number(r.offers) || 0);
      setPicked(initialSelection(r.rows || []));
    } catch (e) {
      setBills([]);
      showToast(describeError(e, 'Could not load this party’s bills'), 'error');
    }
  };

  // ── allocation ──────────────────────────────────────────────────────────
  // The bills on screen, after the filter box; and of those, the ticked ones,
  // which are the only ones the money touches. Filtering hides a row but
  // does not untick it — searching should not quietly change the payment.
  const shownBills = useMemo(() => {
    const all = bills || [];
    const needle = billQ.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((b) => String(b.no || '').toLowerCase().includes(needle));
  }, [bills, billQ]);
  const chosenBills = useMemo(
    () => (bills || []).filter((b) => picked.has(b.id)),
    [bills, picked],
  );

  const settleable = R2(Number(form.amount) + Number(form.discount));
  // TDS and write-offs settle a bill without being money, so they add to what
  // this payment can clear.

  /**
   * Oldest-first spread of whatever is available — the default behaviour.
   *
   * The map holds the MONEY on each row; the row's total relief is that plus
   * its own TDS and write-off, which is what the bill's Due is measured
   * against.
   */
  const autoAlloc = useMemo(() => {
    const outp = {};
    let left = settleable;
    for (const b of chosenBills) {
      const nc = R2(Number(rowTds[b.id] || 0) + Number(rowDisc[b.id] || 0));
      const money = R2(Math.min(Math.max(0, b.due - nc), Math.max(0, left)));
      if (money > 0 || nc > 0) outp[b.id] = money;
      left = R2(left - money);
    }
    return outp;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosenBills, settleable, JSON.stringify(rowTds), JSON.stringify(rowDisc)]);

  // Until the user edits a row, the allocation follows the amount as it is
  // typed. After that it is theirs and must not be rewritten underneath them.
  const effective = touched ? alloc : autoAlloc;
  // The money on the rows, which is what the Amount Received has to cover.
  const allocated = R2(chosenBills.reduce((a, b) => a + (Number(effective[b.id]) || 0), 0));
  const unapplied = R2(settleable - allocated);
  const over = allocated > settleable + 0.001;
  // Column totals, as the screenshot's footer shows them.
  const tdsTotal = R2(chosenBills.reduce((a, b) => a + Number(rowTds[b.id] || 0), 0));
  const discTotal = R2(chosenBills.reduce((a, b) => a + Number(rowDisc[b.id] || 0), 0));
  const dueTotal = R2(chosenBills.reduce((a, b) => a + b.due, 0));

  /**
   * Tick or untick one bill.
   *
   * Unticking clears whatever was keyed against it: leaving a stale TDS
   * figure on a bill this payment no longer settles would re-apply it the
   * moment the box was ticked again.
   */
  const togglePick = (id) => {
    const next = new Set(picked);
    if (next.has(id)) {
      next.delete(id);
      setAlloc((m) => { const c = { ...m }; delete c[id]; return c; });
      setRowTds((m) => { const c = { ...m }; delete c[id]; return c; });
      setRowDisc((m) => { const c = { ...m }; delete c[id]; return c; });
      if (next.size === 0) setTouched(false);
    } else {
      next.add(id);
      setKeepOnAccount(false);
    }
    setPicked(next);
  };

  // The header box acts on what is VISIBLE, which is what a filtered list
  // makes you expect: tick these, not the forty you cannot see.
  const allShownPicked = shownBills.length > 0 && shownBills.every((b) => picked.has(b.id));
  const toggleAllShown = () => {
    if (allShownPicked) {
      const hidden = new Set([...picked].filter((id) => !shownBills.some((b) => b.id === id)));
      setPicked(hidden);
      const retain = (values) => Object.fromEntries(Object.entries(values).filter(([id]) => hidden.has(id)));
      setAlloc(retain); setRowTds(retain); setRowDisc(retain);
      if (hidden.size === 0) setTouched(false);
    } else {
      setPicked((prev) => new Set([...prev, ...shownBills.map((b) => b.id)]));
      setKeepOnAccount(false);
    }
  };

  /**
   * The MONEY the ticked bills still need, once the relief that is NOT money
   * — TDS the customer withheld, write-offs — is taken off them.
   *
   * `pending` carries the figure being applied right now, which has not
   * reached state yet when this is called from the modal.
   */
  const moneyNeeded = (pending) => {
    const at = (kind, id) => (
      pending && pending.kind === kind && pending.id === id
        ? Number(pending.value) || 0
        : Number((kind === 'tds' ? rowTds : rowDisc)[id] || 0)
    );
    return R2(chosenBills.reduce(
      (a, b) => a + Math.max(0, R2(b.due - at('tds', b.id) - at('discount', b.id))), 0,
    ));
  };

  const setRow = (billId, value) => {
    setPicked((prev) => new Set([...prev, billId]));
    setKeepOnAccount(false);
    setAlloc({ ...effective, [billId]: value });
    setTouched(true);
  };

  const cashSelected = isCashMode(form.mode);

  const save = async () => {
    if (!party) { showToast('Choose a party first', 'error'); return; }
    if (!(Number(form.amount) > 0)) { showToast('Enter the amount', 'error'); return; }
    if (settlesBills && bills === null) { showToast('Wait for the invoices to load', 'error'); return; }
    if (settlesBills && bills.length > 0 && picked.size === 0 && !keepOnAccount) {
      showToast('Select the invoice this payment belongs to, or choose Keep on account', 'error'); return;
    }
    if (chosenBills.some((b) => Number(effective[b.id] || 0) < 0 || R2(Number(effective[b.id] || 0) + Number(rowTds[b.id] || 0) + Number(rowDisc[b.id] || 0)) > b.due)) {
      showToast('The settlement for an invoice cannot exceed its due amount', 'error'); return;
    }
    if (over) { showToast('You have allocated more than the payment', 'error'); return; }
    setSaving(true);
    try {
      // `applied` is the MONEY on the row; the server adds the row's TDS and
      // write-off to get the relief the bill actually receives.
      const allocations = chosenBills
        .map((bill) => ({
          invoiceId: bill.id,
          applied: R2(effective[bill.id]),
          tds: R2(rowTds[bill.id]),
          discount: R2(rowDisc[bill.id]),
        }))
        .filter((a) => a.applied > 0 || a.tds > 0 || a.discount > 0);
      const body = {
        // The party's own side decides which head the money posts against;
        // the SCREEN decides which way it went. Sending the screen's side as
        // the party type would file a supplier's refund as money paid out.
        partyType: party.type,
        direction,
        amount: R2(form.amount),
        discount: R2(form.discount),
        date: form.date,
        mode: form.mode,
        bankAccountId: cashSelected ? null : (form.bankAccountId || null),
        reference: form.reference || null,
        notes: form.notes || null,
        allocations,
      };
      const r = editId
        // The party can be changed on an edit, so it travels in the body:
        // the URL names the payment, not who it was against.
        ? await accountingApi.updatePayment(editId, { ...body, partyId: party.id })
        : await accountingApi.partyPayment(party.id, body);
      showToast(`${(r && r.payment && r.payment.paymentNo) || 'Payment'} ${editId ? 'updated' : 'saved'}`, 'success');
      if (onSaved) onSaved(r);
    } catch (e) {
      showToast(describeError(e, 'Could not save this payment'), 'error');
      setSaving(false);
    }
  };

  const totalDue = R2((bills || []).reduce((a, b) => a + b.due, 0));

  const actions = (
    <div className="flex" style={{ gap: 8 }}>
      <button className="btn btn-ghost btn-sm" onClick={onCancel} disabled={saving}>Cancel</button>
      <button className="btn btn-primary btn-sm" onClick={save} disabled={saving || !party} data-testid="payment-save">
        {saving ? '…' : (editId ? 'Save Changes' : 'Save')}
      </button>
    </div>
  );

  return (
    <div data-legacy-id={`page-record-payment-${direction}`}>
      {!embedded && (
        <div className="flex items-center justify-between" style={{ gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          <div className="flex items-center" style={{ gap: 10 }}>
            <button className="btn btn-ghost btn-sm" onClick={onCancel}>←</button>
            <h2 style={{ fontSize: 19, fontWeight: 600, margin: 0 }}>
              {editId ? 'Edit' : 'Record'} {out ? 'Payment Out' : 'Payment In'}
              {(editing || voucher) && (
                <span style={{ color: 'var(--text3)', fontWeight: 400 }}>
                  {' '}#{editing ? editing.paymentNo : voucher.number}
                </span>
              )}
            </h2>
          </div>
          {actions}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) minmax(300px, 1fr)', gap: 14, marginBottom: 14 }}>
        {/* ── who, and how much ── */}
        <div className="card">
          <div className="form-group">
            <label>Party Name</label>
            {party ? (
              <div className="flex items-center justify-between" style={{ gap: 8 }}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ fontWeight: 600 }}>{party.name}</span>
                  <span style={{ color: 'var(--text3)', fontSize: 11.5 }}>
                    {' · '}{party.type === 'vendor' ? 'Supplier' : 'Customer'}
                  </span>
                </span>
                {!lockedParty && !editId && (
                  <button className="btn btn-xs btn-ghost" data-testid="payment-change-party"
                    onClick={() => {
                      setParty(null); setQ(''); setBills(null);
                      setAlloc({}); setTouched(false); setRowTds({}); setRowDisc({}); setPicked(new Set());
                    }}>
                    Change
                  </button>
                )}
              </div>
            ) : (
              <input className="input" autoFocus data-testid="payment-party"
                placeholder="Search any party by name or number — or just pick one below"
                value={q} onChange={(e) => setQ(e.target.value)} />
            )}
          </div>

          {!party && (
            <div style={{ border: '1px solid var(--border)', borderRadius: 8, maxHeight: 220, overflowY: 'auto', marginBottom: 10 }}>
              {!matches.length ? (
                <div style={{ padding: 14, textAlign: 'center', color: 'var(--text3)', fontSize: 12.5 }}>
                  {q.trim() ? 'No party matches that.' : 'Loading parties…'}
                </div>
              ) : matches.map((c) => (
                <button key={`${c.type}-${c.id}`} type="button" className="btn btn-ghost" data-testid="payment-party-match"
                  onClick={() => pickParty(c)}
                  style={{ display: 'flex', width: '100%', textAlign: 'left', borderRadius: 0, padding: '8px 10px', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{c.name}</span>
                    {c.phone && <span style={{ color: 'var(--text3)', fontSize: 11.5 }}> · {c.phone}</span>}
                  </span>
                  {/* Which side they are filed on, because it decides whether
                      this payment can settle bills or is a refund. */}
                  <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 20, whiteSpace: 'nowrap', background: 'var(--surface2)', color: 'var(--text3)' }}>
                    {c.type === 'vendor' ? 'Supplier' : 'Customer'}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label>{out ? 'Amount Paid' : 'Amount Received'}</label>
              <input className="input" type="number" min="0" step="0.01" value={form.amount}
                data-testid="payment-amount"
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label>{out ? 'Payment Out' : 'Payment In'} Discount</label>
              <input className="input" type="number" min="0" step="0.01" value={form.discount}
                data-testid="payment-discount"
                onChange={(e) => setForm((f) => ({ ...f, discount: e.target.value }))} />
              <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 3 }}>
                Written off, not received — it settles the bill alongside the money.
              </div>
            </div>
          </div>
        </div>

        {/* ── when, how, and the voucher ── */}
        <div className="card">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label>Payment Date</label>
              <input className="input" type="date" value={form.date}
                onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label>Payment Mode</label>
              <select className="input" value={form.mode} data-testid="payment-mode"
                onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value }))}>
                {modeOptions(form.mode).map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label>{out ? 'Payment Out' : 'Payment In'} Number</label>
              <input className="input" readOnly value={(editing && editing.paymentNo) || (voucher ? voucher.paymentNo : '…')}
                data-testid="payment-number"
                title="Taken when you save, so an abandoned form does not burn a number" />
            </div>
            {!cashSelected && (
              <div className="form-group" style={{ margin: 0 }}>
                <label>Bank Account</label>
                <BankAccountSelect value={form.bankAccountId}
                  onChange={(v) => setForm((f) => ({ ...f, bankAccountId: v }))} />
              </div>
            )}
            <div className="form-group" style={{ margin: 0, gridColumn: '1 / -1' }}>
              <label>Reference</label>
              <input className="input" value={form.reference} placeholder="UTR, cheque no…"
                onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} />
            </div>
            <div className="form-group" style={{ margin: 0, gridColumn: '1 / -1' }}>
              <label>Notes</label>
              <textarea className="input" rows={2} value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
        </div>
      </div>

      {/* ── the bills this settles ── */}
      <div className="card" style={{ padding: 0 }}>
        {!party ? (
          <div style={{ padding: 50, textAlign: 'center', color: 'var(--text3)' }}>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>No party selected</div>
            <div style={{ fontSize: 13 }}>Choose a party above to see what they owe.</div>
          </div>
        ) : !settlesBills ? (
          // Money flowing against the party's usual side is a refund. Real,
          // and worth recording — it just settles nothing.
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--text3)', fontSize: 13 }}>
            <div style={{ fontWeight: 600, color: 'var(--text2)', marginBottom: 4 }}>
              {out ? 'Refund to a customer' : 'Refund from a supplier'}
            </div>
            {party.name} is a {party.type === 'vendor' ? 'supplier' : 'customer'}, so money
            {out ? ' going out to them' : ' coming in from them'} is a refund rather than a
            settlement. It moves their balance and is not applied to any bill.
          </div>
        ) : bills === null ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text3)', fontSize: 13 }}>Loading bills…</div>
        ) : !bills.length ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text3)', fontSize: 13 }}>
            {party.name} has nothing outstanding. The whole amount will be held on account.
            {/* The commonest reason for standing here confused: the customer
                HAS a document, it is just not a bill. Saying only "nothing
                outstanding" to someone looking at a proforma on the next
                screen reads as a fault in the software. */}
            {offers > 0 && (
              <div style={{ marginTop: 10, color: 'var(--amber)' }} data-testid="offers-note">
                {offers === 1 ? 'They have 1 proforma or quotation' : `They have ${offers} proformas or quotations`}
                {', which is an offer and not money owed. Convert it to a tax invoice to settle a payment against it.'}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between" style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontWeight: 600, fontSize: 13.5 }}>
                Settle invoices with this payment
                <span style={{ fontWeight: 400, color: 'var(--text3)' }}>
                  {' · '}{inr(dueTotal)} selected of {inr(totalDue)}
                </span>
              </span>
              {picked.size === 0 && <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                <input type="checkbox" checked={keepOnAccount} onChange={(e) => setKeepOnAccount(e.target.checked)} /> Keep on account
              </label>}
              <div className="flex items-center" style={{ gap: 8, flexWrap: 'wrap' }}>
                {picked.size > 0 && (
                  <span data-testid="picked-chip"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 600, padding: '3px 10px', borderRadius: 20, background: 'var(--surface2)' }}>
                    {picked.size} Invoice{picked.size > 1 ? 's' : ''} Selected
                    <button aria-label="Clear selection" type="button" className="btn btn-ghost btn-xs" title="Clear the selection"
                      data-testid="picked-clear"
                      onClick={() => { setPicked(new Set()); setAlloc({}); setRowTds({}); setRowDisc({}); setTouched(false); setKeepOnAccount(false); }}
                      style={{ padding: 0, lineHeight: 1 }}><Icon name="X" size={14} /></button>
                  </span>
                )}
                <input className="input" style={{ width: 160 }} placeholder="🔍  Invoice #"
                  data-testid="bill-search" value={billQ} onChange={(e) => setBillQ(e.target.value)} />
              </div>
            </div>

            {/* The list scrolls in its own right, so a party with forty open
                bills keeps the running totals below in view instead of pushing
                them off the bottom of the page. The header sticks to the top of
                that scroller so the columns stay labelled. */}
            <div style={{ overflow: 'auto', maxHeight: 340 }} data-testid="bill-scroller">
              <table className="crm-table" style={{ fontSize: 12.5, minWidth: 700 }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: 'var(--surface, #fff)', boxShadow: 'inset 0 -1px 0 var(--border)' }}>
                  <tr>
                    <th style={{ width: 34 }}>
                      <input type="checkbox" data-testid="bill-select-all"
                        title={allShownPicked ? 'Clear these' : 'Select these'}
                        checked={allShownPicked} onChange={toggleAllShown} />
                    </th>
                    <th>Invoice #</th><th>Date</th>
                    <th style={{ textAlign: 'right' }}>Total</th>
                    <th style={{ textAlign: 'right' }}>Due</th>
                    {!out && <th style={{ textAlign: 'right' }}>TDS</th>}
                    <th style={{ textAlign: 'right' }}>Discount</th>
                    <th style={{ textAlign: 'right', width: 150 }}>
                      {out ? 'Amount Paid' : 'Amount Received'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {!shownBills.length && (
                    <tr><td colSpan={out ? 6 : 7} style={{ padding: 24, textAlign: 'center', color: 'var(--text3)' }}>
                      No invoice matches that.
                    </td></tr>
                  )}
                  {shownBills.map((b) => {
                    const on = picked.has(b.id);
                    return (
                    <tr key={b.id} data-testid="open-bill-row"
                      style={{ opacity: on ? 1 : 0.5 }}>
                      <td>
                        <input type="checkbox" checked={on} data-testid="bill-pick"
                          onChange={() => togglePick(b.id)} />
                      </td>
                      <td style={{ fontFamily: 'monospace', fontSize: 11.5 }}>{b.no || '—'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{pretty(b.date)}</td>
                      <td style={{ textAlign: 'right' }}>{inr(b.total)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>{inr(b.due)}</td>
                      {/* TDS is tax the CUSTOMER withheld, so it belongs on a
                          receipt only. On a payment out we are the deductor,
                          which is the TDS voucher screen's job. */}
                      {!out && (
                        <td style={{ textAlign: 'right' }}>
                          {Number(rowTds[b.id]) > 0 ? (
                            <button type="button" className="btn btn-ghost btn-xs" data-testid="bill-tds-set"
                              onClick={() => setApplying({ bill: b, kind: 'tds' })}
                              style={{ padding: 0, fontWeight: 600 }}>{inr(Number(rowTds[b.id]))}</button>
                          ) : (
                            <button type="button" className="btn btn-ghost btn-xs" data-testid="bill-tds"
                              onClick={() => setApplying({ bill: b, kind: 'tds' })}
                              style={{ padding: 0, color: 'var(--primary, #2563EB)' }}>Apply TDS</button>
                          )}
                        </td>
                      )}
                      <td style={{ textAlign: 'right' }}>
                        {Number(rowDisc[b.id]) > 0 ? (
                          <button type="button" className="btn btn-ghost btn-xs" data-testid="bill-discount-set"
                            onClick={() => setApplying({ bill: b, kind: 'discount' })}
                            style={{ padding: 0, fontWeight: 600 }}>{inr(Number(rowDisc[b.id]))}</button>
                        ) : (
                          <button type="button" className="btn btn-ghost btn-xs" data-testid="bill-discount"
                            onClick={() => setApplying({ bill: b, kind: 'discount' })}
                            style={{ padding: 0, color: 'var(--primary, #2563EB)' }}>Apply Discount</button>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <input className="input" type="number" min="0" max={b.due} step="0.01"
                          data-testid="bill-allocation"
                          style={{ width: 130, textAlign: 'right' }}
                          value={effective[b.id] ?? ''}
                          onChange={(e) => setRow(b.id, e.target.value)} />
                      </td>
                    </tr>
                    );
                  })}
                </tbody>

                {/* Pinned to the bottom of the scroller, and inside the same
                    table so the columns line up by construction rather than by
                    me guessing widths twice. Sticky goes on the cells: a
                    sticky <tfoot> element is not something browsers agree on. */}
                <tfoot data-testid="bill-totals">
                  <tr>
                    {[
                      // Column order: checkbox, Invoice #, Date, Total, Due,
                      // [TDS], Discount, Amount. The label sits under Invoice #
                      // rather than in the 34px checkbox column.
                      null,
                      <>Total <span style={{ fontWeight: 400, color: 'var(--text3)' }}>
                        · {picked.size} of {bills.length} selected
                      </span></>,
                      null,
                      inr(chosenBills.reduce((a, b) => a + b.total, 0)),
                      inr(dueTotal),
                      ...(out ? [] : [inr(tdsTotal)]),
                      inr(discTotal),
                      inr(allocated),
                    ].map((cell, i) => (
                      <td key={i}
                        data-testid={!out && i === 5 ? 'tds-total' : undefined}
                        style={{
                          position: 'sticky', bottom: 0, zIndex: 2,
                          background: 'var(--surface, #fff)',
                          boxShadow: 'inset 0 2px 0 var(--border)',
                          fontWeight: 700,
                          textAlign: i >= 3 ? 'right' : 'left',
                          whiteSpace: 'nowrap',
                        }}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}

        {party && (
          <div className="flex items-center justify-between" style={{ padding: '12px 14px', borderTop: '1px solid var(--border)', gap: 16, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12.5, color: 'var(--text3)' }}>
              Settling <b style={{ color: 'var(--text)' }}>{inr(allocated)}</b>
              {Number(form.discount) > 0 && <> (incl. {inr(Number(form.discount))} discount)</>}
            </span>
            {over ? (
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--red)' }} data-testid="payment-over">
                {inr(allocated - settleable)} more than the payment
              </span>
            ) : unapplied > 0 ? (
              <span style={{ fontSize: 12.5, color: 'var(--amber)' }} data-testid="payment-onaccount">
                {inr(unapplied)} will be held on account
              </span>
            ) : (
              <span style={{ fontSize: 12.5, color: 'var(--green)' }}>Fully applied</span>
            )}
          </div>
        )}
      </div>

      {embedded && (
        <div className="flex" style={{ justifyContent: 'flex-end', marginTop: 14 }}>{actions}</div>
      )}

      {applying && (
        <ApplyToBillModal
          bill={applying.bill}
          kind={applying.kind}
          sections={sections}
          onSectionsChanged={setSections}
          current={applying.kind === 'tds' ? rowTds[applying.bill.id] : rowDisc[applying.bill.id]}
          onClose={() => setApplying(null)}
          onApply={(value) => {
            const set = applying.kind === 'tds' ? setRowTds : setRowDisc;
            const billId = applying.bill.id;
            set((m) => ({ ...m, [billId]: value }));
            // Saying what the customer kept back says what they are actually
            // paying. Until an amount is typed there is no money for the
            // spread to place, so the row read ₹0 and the receipt had to be
            // worked out by hand — apply 2% TDS to a ₹19,529 bill and nothing
            // appeared under Amount Received at all. Fill in what the ticked
            // bills still need; it is an ordinary field and stays editable.
            //
            // Only while the amount is still blank. What was received is a
            // fact the user knows and we do not, so a figure they have
            // already entered is never rewritten underneath them.
            if (picked.has(billId) && !(Number(form.amount) > 0)) {
              const need = moneyNeeded({ id: billId, kind: applying.kind, value });
              if (need > 0) setForm((f) => ({ ...f, amount: String(need) }));
            }
            setApplying(null);
          }}
        />
      )}
    </div>
  );
}

/** The standalone screen: the same form, with the router wired to it. */
export default function RecordPaymentPage() {
  const { direction: dirParam } = useParams();
  const direction = dirParam === 'out' ? 'out' : 'in';
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editId = params.get('id');
  // Return to the screen that opened this form. This matters for edits: pushing
  // the voucher route here left the editor underneath it in browser history,
  // so the browser Back button reopened the editor. Direct links still have a
  // useful in-app destination.
  const back = () => {
    const idx = window.history.state && window.history.state.idx;
    if (typeof idx === 'number' && idx > 0) {
      navigate(-1);
      return;
    }
    const fallback = editId
      ? `/payment-view?id=${encodeURIComponent(editId)}`
      : `/payments/${direction}`;
    navigate(fallback, { replace: true });
  };
  return <PaymentForm direction={direction} editId={editId} onCancel={back} onSaved={back} />;
}

/**
 * Apply TDS, or a discount, to one bill.
 *
 * TDS is picked as a RATE and shown as an amount, because that is how it is
 * agreed and how the customer's certificate will read — but what is stored is
 * the rupees, since a rate on a part-paid bill is ambiguous about which figure
 * it applies to.
 *
 * The rate is taken on the bill BEFORE GST. Where the tax is shown separately
 * on the invoice it is not the supplier's income, so nothing is withheld from
 * it (CBDT Circular 23/2017) — taking 2% of a GST-inclusive total deducts 2%
 * of the customer's own tax as well, and the certificate will not match.
 */
function ApplyToBillModal({ bill, kind, sections, onSectionsChanged, current, onClose, onApply }) {
  const isTds = kind === 'tds';
  // TDS is based on the full invoice's taxable value, even when an earlier
  // payment has reduced the remaining due. Older API responses may omit the
  // explicit taxable value, so use the ex-GST value or derive it from total-tax.
  const billTotal = Number(bill.total) || 0;
  const billTaxable = bill.taxableValue != null
    ? Math.max(0, Number(bill.taxableValue) || 0)
    : bill.exGst != null
      ? Math.max(0, Number(bill.exGst) || 0)
    : bill.tax != null && billTotal > 0
        ? Math.max(0, billTotal - (Number(bill.tax) || 0))
        : Math.max(0, Number(bill.due) || 0);
  const tdsBase = R2(billTaxable);
  // TDS is deducted in WHOLE RUPEES — that is how the certificate and the
  // challan read, and it is what keeps the receipt a round figure: ₹19,529
  // less ₹331 is ₹19,198, where an unrounded ₹330.58 would have asked the
  // shop to bank ₹19,198.42. Typing an amount by hand still accepts paise;
  // this rounds only the figure a RATE produces.
  const fromRate = (pct) => Math.round((tdsBase * (Number(pct) || 0)) / 100);
  const [rate, setRate] = useState('');
  const [amount, setAmount] = useState(current ? String(current) : '');
  const [adding, setAdding] = useState(null);   // { code, name, rate }
  const [savingRate, setSavingRate] = useState(false);

  // A rate is picked by its position in the list, not by its percentage: two
  // sections share 10%, and keying on the number alone would make picking one
  // silently select the other.
  const pick = (idx) => {
    if (idx === ADD_NEW) { setAdding({ code: '', name: '', rate: '' }); return; }
    setRate(idx);
    if (idx === '') return;
    const s = sections[Number(idx)];
    if (!s) return;
    // Rates apply to the invoice's taxable value before GST, independent of
    // how much remains outstanding on this particular receipt.
    setAmount(String(fromRate(s.defaultRate)));
  };

  const saveRate = async () => {
    const code = String(adding.code || '').trim();
    if (!code) { showToast('Enter the section, e.g. 194J', 'error'); return; }
    if (!(Number(adding.rate) >= 0)) { showToast('Enter the rate', 'error'); return; }
    setSavingRate(true);
    try {
      const added = await accountingApi.addTdsRate({
        code, name: adding.name, rate: R2(adding.rate),
      });
      const fresh = await accountingApi.tdsSections();
      onSectionsChanged(fresh);
      // Select what was just added, so adding it IS choosing it.
      const idx = fresh.findIndex((s) => String(s.code) === String(added.code)
        && Number(s.defaultRate) === Number(added.rate));
      setAdding(null);
      if (idx >= 0) { setRate(String(idx)); setAmount(String(fromRate(added.rate))); }
    } catch (e) {
      showToast(describeError(e, 'Could not add that rate'), 'error');
    } finally { setSavingRate(false); }
  };

  const value = R2(amount);
  const tooMuch = value > bill.due + 0.001;

  return (
    <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: 430, maxWidth: '100%', maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', padding: 16, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.35)' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>
            {isTds ? 'Apply TDS' : 'Apply Discount'}
          </h3>
          <button aria-label="Close" className="btn btn-xs btn-ghost" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 12 }}>
          {bill.no || 'This bill'} · {inr(bill.due)} outstanding
          {/* Named only when it differs, so a bill with no GST on it does not
              grow a second figure identical to the first. */}
          {isTds && Math.abs(tdsBase - bill.due) > 0.005
            ? <span data-testid="tds-base"> · <strong>{inr(tdsBase)}</strong> before GST</span> : null}
        </div>

        {isTds && !adding && (
          <div className="form-group">
            <label>TDS</label>
            <select className="input" value={rate} onChange={(e) => pick(e.target.value)} data-testid="tds-rate">
              <option value="">Select Tds Rate</option>
              {sections.map((s, i) => (
                // Rate first, then section, then what it covers — the order
                // the rate is quoted in and the thing you scan the list for.
                <option key={`${s.code}-${s.defaultRate}-${i}`} value={String(i)}>
                  {Number(s.defaultRate).toFixed(1)}% - {s.code}  {s.name}
                </option>
              ))}
              <option value={ADD_NEW}>+ Add New Tds Rate</option>
            </select>
          </div>
        )}

        {isTds && adding && (
          <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, marginBottom: 12 }}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>New TDS rate</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label>Section</label>
                <input className="input" autoFocus placeholder="194J" data-testid="new-tds-code"
                  value={adding.code}
                  onChange={(e) => setAdding((a) => ({ ...a, code: e.target.value }))} />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label>Rate %</label>
                <input className="input" type="number" min="0" max="100" step="0.01" placeholder="2"
                  data-testid="new-tds-rate" value={adding.rate}
                  onChange={(e) => setAdding((a) => ({ ...a, rate: e.target.value }))} />
              </div>
              <div className="form-group" style={{ margin: 0, gridColumn: '1 / -1' }}>
                <label>Description</label>
                <input className="input" placeholder="What this rate is for"
                  data-testid="new-tds-name" value={adding.name}
                  onChange={(e) => setAdding((a) => ({ ...a, name: e.target.value }))} />
              </div>
            </div>
            <div className="flex" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
              <button className="btn btn-xs btn-ghost" onClick={() => setAdding(null)} disabled={savingRate}>Cancel</button>
              <button className="btn btn-xs btn-primary" onClick={saveRate} disabled={savingRate}
                data-testid="new-tds-save">{savingRate ? '…' : 'Add rate'}</button>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 6 }}>
              Saved for this company and offered here from now on.
            </div>
          </div>
        )}

        <div className="form-group">
          <label>{isTds ? 'TDS applicable on bill (before GST)' : 'Discount on bill'}</label>
          <input className="input" type="number" min="0" step="0.01" autoFocus={!isTds}
            data-testid="apply-amount" value={amount}
            onChange={(e) => { setAmount(e.target.value); setRate(''); }} />
          {/* Typing an amount clears the rate: once a bill is part-paid a rate
              is ambiguous about which figure it was taken on, so the rupees are
              what gets stored either way. */}
          {tooMuch && (
            <div style={{ fontSize: 11.5, color: 'var(--red)', marginTop: 3 }}>
              More than the {inr(bill.due)} still owed on this bill.
            </div>
          )}
        </div>

        <div style={{ fontSize: 11.5, color: 'var(--text3)', marginBottom: 12 }}>
          {isTds
            ? 'Taken on the bill before GST — tax shown separately is not withheld from. The customer keeps it back and pays it to the government, so it settles the bill without reaching your account, and is held as TDS Receivable until you claim it.'
            : 'Written off. It settles the bill alongside the money received.'}
        </div>

        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-sm btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-sm btn-primary" data-testid="apply-save"
            disabled={tooMuch} onClick={() => onApply(value)}>Save</button>
        </div>
      </div>
    </div>
  );
}

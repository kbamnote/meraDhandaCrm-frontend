/**
 * One person's salary slip: view, print, download, look back at past months,
 * and, for somebody who may, correct a slip saved before the salary workflow.
 *
 * There is one design of slip (PayrollSlip.jsx). A slip saved before it is
 * shown and downloaded in the same design, with its own saved amounts.
 */
import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useT } from '../../i18n/LanguageContext';
import { hrApi, describeError } from '../../services/api';
import { showToast } from './toast';
import { PayrollSlipModal, downloadPayrollSlip, slipView } from './PayrollSlip';

const S = {
  historyTitle: { en: 'Past Slips', hi: 'पिछली स्लिप्स', hinglish: 'Past Slips', gu: 'અગાઉની સ્લિપ', mr: 'मागील स्लिप्स', mwr: 'पैली री स्लिप' },
  currentSlip:  { en: 'Current Cycle', hi: 'मौजूदा साइकिल', hinglish: 'Current Cycle', gu: 'હાલનું ચક્ર', mr: 'चालू चक्र', mwr: 'हाल रो चक्र' },
};

/** Saves the slip as a PDF, whichever month it is from. */
export async function downloadSlipPdf(record, period, companyName) {
  try { await downloadPayrollSlip(slipView(record, period), companyName); }
  catch { showToast('PDF could not be created. Please retry.', 'error'); }
}

function SlipWithHistory({ open, onClose, record, period, company, canEdit = false, onSaved, counted }) {
  const t = useT(S);
  const { tenant } = useAuth();
  const [historySlips, setHistorySlips] = useState([]);
  const [activeRecord, setActiveRecord] = useState(record);
  const [activePeriod, setActivePeriod] = useState(period);
  // Correcting the slip by hand. The computed figures are right for the
  // ordinary month and wrong for the month somebody worked a Sunday, broke
  // a machine, or was promised a bonus at the counter — and the shop pays
  // what was agreed, not what the formula said.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setActiveRecord(record);
    setActivePeriod(period);
  }, [record, period]);

  useEffect(() => {
    if (!open || !record?.userId) return;
    hrApi.payrollSlips({ userId: record.userId })
      .then((data) => {
        setHistorySlips(Array.isArray(data) ? data : []);
      })
      .catch(() => setHistorySlips([]));
  }, [open, record?.userId]);

  const startEdit = () => {
    setDraft({
      gross: String(activeRecord.gross ?? ''),
      deduction: String(activeRecord.deduction ?? ''),
      advanceDeduction: String(activeRecord.advanceDeduction ?? ''),
      net: String(activeRecord.net ?? ''),
      note: '',
    });
    setEditing(true);
  };

  // Net follows the parts as they are typed, because a slip whose net does
  // not equal gross less the deductions is one nobody can check — but it
  // stays editable, since the figure that was actually agreed wins.
  const setField = (k, v) => setDraft((d) => {
    const next = { ...d, [k]: v };
    if (k !== 'net' && k !== 'note') {
      const n = (x) => Number(next[x]) || 0;
      next.net = String(Math.round((n('gross') - n('deduction') - n('advanceDeduction')) * 100) / 100);
    }
    return next;
  });

  // What attendance says today, for a slip saved before it was put right.
  // The advance stays: that money was already recovered.
  const countAgain = () => setDraft((d) => ({
    ...d, present: counted.present, absent: counted.unpaidDays, deduction: String(counted.deduction),
    net: String(Math.max(0, Math.round(((Number(d.gross) || 0) - counted.deduction - (Number(d.advanceDeduction) || 0)) * 100) / 100)),
    note: d.note || 'Worked out again from attendance',
  }));

  const saveEdit = async () => {
    if (!activeRecord.id && !activeRecord._id) {
      showToast('This slip has not been generated yet — run payroll for the month first', 'error');
      return;
    }
    setSaving(true);
    try {
      const body = {
        gross: Number(draft.gross) || 0,
        deduction: Number(draft.deduction) || 0,
        advanceDeduction: Number(draft.advanceDeduction) || 0,
        net: Number(draft.net) || 0,
        ...(draft.absent === undefined ? {} : { present: draft.present, absent: draft.absent }),
        note: draft.note || undefined,
      };
      const saved = await hrApi.editSlip(activeRecord.id || activeRecord._id, body);
      setActiveRecord(saved);
      setEditing(false);
      showToast('Salary slip updated', 'success');
      if (onSaved) onSaved(saved);
    } catch (e) {
      showToast(describeError(e, 'Could not update this slip'), 'error');
    } finally { setSaving(false); }
  };

  const resetEdit = async () => {
    if (!window.confirm('Put this slip back to the figures payroll computed?\n\nWhatever was corrected by hand is lost.')) return;
    setSaving(true);
    try {
      const saved = await hrApi.resetSlip(activeRecord.id || activeRecord._id);
      setActiveRecord(saved);
      setEditing(false);
      showToast('Back to the computed figures', 'success');
      if (onSaved) onSaved(saved);
    } catch (e) {
      showToast(describeError(e, 'Could not reset this slip'), 'error');
    } finally { setSaving(false); }
  };

  if (!open || !activeRecord) return null;
  const pick = (slip, when) => { setEditing(false); setActiveRecord(slip); setActivePeriod(when); };
  const correctable = canEdit && activeRecord.workflowVersion !== 2;

  // The slip below follows what is typed; it is saved only on Save.
  const typed = editing && draft ? slipView({
    ...activeRecord,
    ...Object.fromEntries(['gross', 'deduction', 'advanceDeduction', 'net'].map((k) => [k, Number(draft[k]) || 0])),
    ...(draft.absent === undefined ? {} : { present: draft.present, absent: draft.absent }),
  }, activePeriod) : null;

  return (
    <PayrollSlipModal record={slipView(activeRecord, activePeriod)} preview={typed} companyName={company || tenant?.name} onClose={onClose}>
      {historySlips.length > 0 && (
        <div className="flex items-center gap-2" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)' }}>{t('historyTitle')}:</span>
          <button type="button" className={`btn btn-xs ${activeRecord === record ? 'btn-primary' : 'btn-ghost'}`} onClick={() => pick(record, period)}>
            {t('currentSlip')}{period?.month ? ` (${period.month})` : ''}
          </button>
          {historySlips.map((slip) => (
            <button key={slip.id || slip._id} type="button" className={`btn btn-xs ${activeRecord === slip ? 'btn-primary' : 'btn-ghost'}`} onClick={() => pick(slip, { month: slip.month })}>
              {slip.month}
            </button>
          ))}
        </div>
      )}
      {/* Corrected by hand: say so on the slip, with who and why. A figure
          that does not match the formula and does not say why is the one
          somebody queries at the counter. */}
      {activeRecord.edited && !editing && (
        <div data-testid="slip-edited-note"
          style={{ marginTop: 14, padding: '8px 10px', borderRadius: 8, background: 'var(--surface2)', fontSize: 12, color: 'var(--text2)' }}>
          <b>Corrected by hand</b>
          {activeRecord.editedByName ? ' by ' + activeRecord.editedByName : ''}
          {activeRecord.editNote ? ' — ' + activeRecord.editNote : ''}
          {activeRecord.computed && activeRecord.computed.net != null && (
            <div style={{ color: 'var(--text3)', marginTop: 2 }}>
              Payroll computed ₹{(Number(activeRecord.computed.net) || 0).toLocaleString('en-IN')}. A payroll re-run leaves this slip alone.
            </div>
          )}
        </div>
      )}

      {editing && (
        <div data-testid="slip-edit" style={{ marginTop: 14, padding: 12, borderRadius: 8, border: '1px solid var(--border)' }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Correct this slip</div>
          {counted && activeRecord === record && (
            <div style={{ fontSize: 12, marginBottom: 8 }}>
              Attendance now says {counted.present} days present, {counted.unpaidDays} unpaid.{' '}
              <button type="button" className="btn btn-outline btn-xs" onClick={countAgain}>Use attendance</button>
            </div>
          )}
          <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
            {[['gross', 'Gross ₹'], ['deduction', 'Absence ₹'], ['advanceDeduction', 'Advance ₹'], ['net', 'Net ₹']].map(([k, label]) => (
              <div className="form-group" key={k} style={{ flex: 1, minWidth: 120, margin: 0 }}>
                <label style={{ fontSize: 11, color: 'var(--text2)' }}>{label}</label>
                <input className="input input-num" data-testid={`slip-${k}`} type="number" min="0" step="0.01"
                  value={draft[k]} onChange={(e) => setField(k, e.target.value)} />
              </div>
            ))}
          </div>
          <div className="form-group" style={{ marginTop: 8, marginBottom: 0 }}>
            <label style={{ fontSize: 11, color: 'var(--text2)' }}>Why (printed on nothing, kept on the record)</label>
            <input className="input" data-testid="slip-note" placeholder="e.g. Sunday working agreed with owner"
              value={draft.note} onChange={(e) => setField('note', e.target.value)} />
          </div>
        </div>
      )}

      {correctable && (
        <div className="flex justify-end gap-2" style={{ marginBottom: 14 }}>
          {!editing && (
            <button type="button" className="btn btn-outline btn-sm" data-testid="slip-edit-btn" onClick={startEdit}>
              ✎ Edit
            </button>
          )}
          {!editing && activeRecord.edited && (
            <button type="button" className="btn btn-ghost btn-sm" data-testid="slip-reset-btn"
              disabled={saving} onClick={resetEdit}>
              Reset to computed
            </button>
          )}
          {editing && (
            <>
              <button type="button" className="btn btn-ghost btn-sm" disabled={saving}
                onClick={() => setEditing(false)}>Cancel</button>
              <button type="button" className="btn btn-primary btn-sm" data-testid="slip-save"
                disabled={saving} onClick={saveEdit}>{saving ? 'Saving…' : 'Save'}</button>
            </>
          )}
        </div>
      )}
    </PayrollSlipModal>
  );
}

export default function StaffSalarySlipModal(props) {
  if (props.record?.workflowVersion === 2) return props.open ? <PayrollSlipModal record={props.record} onClose={props.onClose} /> : null;
  return <SlipWithHistory {...props} />;
}

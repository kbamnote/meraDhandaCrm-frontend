/**
 * Employee numbers that run on. An admin checks the whole list here, filled
 * from a file if there is one, and saves it once; after that every new person
 * gets the next number, and a leaver's number is never given again.
 */
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { authApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from '../common/toast';
import { EMPLOYEE_NUMBERS_TEXT } from './employeeNumbersText';
import './employeeWorkspace.css';
import './employeeNumbers.css';

const tidy = (v) => String(v || '').trim();
const key = (v) => tidy(v).replace(/\s+/g, ' ').toLowerCase();
/** The running number after the last dash: 34 for both 26-34 and 19226-34. */
export const serial = (v) => { const m = /-(\d{1,6})$/.exec(tidy(v)); return m ? Number(m[1]) : null; };
const clashes = (a, b) => key(a) === key(b) || (serial(a) !== null && serial(a) === serial(b));
export const nextNumber = (prefix, numbers) => `${prefix}${Math.max(0, ...numbers.map((n) => serial(n) || 0)) + 1}`;

/** Rows of a Number, Name, Status file. Status "left" means reserve it. */
export function readNumbers(text) {
  const rows = String(text || '').replace(/^\ufeff/, '').split(/\r?\n/).map((line) => line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, '').trim()));
  return rows.filter(([number, name]) => name && serial(number) !== null).map(([number, name, status]) => ({ number, name, left: /^left$/i.test(status || '') }));
}

function NumbersWindow({ staff, start, onClose, onSaved }) {
  const t = useT(EMPLOYEE_NUMBERS_TEXT);
  const [numbers, setNumbers] = useState(() => Object.fromEntries(staff.map((u) => [u.id, u.employeeId || ''])));
  const [prefix, setPrefix] = useState(start.prefix || '26-');
  const [reserved, setReserved] = useState(start.reserved || []);
  const [unknown, setUnknown] = useState([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const set = (id, v) => setNumbers((n) => ({ ...n, [id]: v }));

  const why = useMemo(() => Object.fromEntries(staff.map((u) => {
    const mine = tidy(numbers[u.id]);
    if (!mine) return [u.id, ''];
    const left = reserved.find((r) => key(r.number) === key(mine));
    if (left) return [u.id, `${t('isReserved')} ${left.name || left.number}`];
    return [u.id, staff.some((o) => o.id !== u.id && tidy(numbers[o.id]) && clashes(numbers[o.id], mine)) ? t('twice') : ''];
  })), [staff, numbers, reserved, t]);
  const next = nextNumber(prefix, [...Object.values(numbers), ...reserved.map((r) => r.number)]);
  const badPrefix = !/^[A-Za-z0-9][A-Za-z0-9 ._/-]*-$/.test(prefix.trim());
  const stop = badPrefix || Object.values(why).some(Boolean);

  const fill = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    const rows = readNumbers(await file.text());
    if (!rows.length) { setProblem(t('badFile')); return; }
    setProblem('');
    const found = {}, lost = [];
    for (const row of rows.filter((r) => !r.left)) {
      const who = staff.filter((u) => key(u.name) === key(row.name));
      if (who.length === 1) found[who[0].id] = row.number; else lost.push(row);
    }
    setNumbers((n) => ({ ...n, ...found })); setUnknown(lost);
    setReserved((old) => [...old, ...rows.filter((r) => r.left && !old.some((o) => key(o.number) === key(r.number))).map(({ number, name }) => ({ number, name }))]);
  };
  const save = async () => {
    setBusy(true); setProblem('');
    const was = start.reserved || [];
    const has = (list, r) => list.some((x) => key(x.number) === key(r.number));
    try {
      const saved = await authApi.saveEmployeeNumbers({
        prefix: prefix.trim(),
        numbers: Object.fromEntries(staff.filter((u) => tidy(numbers[u.id]) !== tidy(u.employeeId)).map((u) => [u.id, tidy(numbers[u.id])])),
        reserve: reserved.filter((r) => !has(was, r)), release: was.filter((r) => !has(reserved, r)).map((r) => r.number),
      });
      showToast(t('saved'), 'success'); onSaved(saved);
    } catch (e) { setProblem(e.response?.data?.error || t('failed')); } finally { setBusy(false); }
  };

  return (
    <div className="employee-passport-overlay" role="dialog" aria-modal="true" aria-label={t('title')}>
      <div className="employee-passport emp-numbers">
        <div className="employee-section-heading">
          <div><h2>{t('title')}</h2><p>{t('intro')}</p></div>
          <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
            <label className="btn btn-outline btn-sm">{t('fill')}<input type="file" hidden accept=".csv,.txt,text/csv,text/plain" aria-label={t('fill')} disabled={busy} onChange={fill} /></label>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || stop} onClick={save}>{busy ? t('saving') : t('save')}</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onClose}>{t('close')}</button>
          </div>
        </div>
        {problem && <p className="emp-numbers-note" role="alert">{problem}</p>}
        {unknown.length > 0 && <div className="emp-numbers-note" data-testid="not-found">{t('notFound')} <b>{unknown.map((r) => `${r.number} ${r.name}`).join(', ')}</b></div>}
        <div className="emp-numbers-next">
          <label>{t('prefix')}<input className="input" maxLength={20} value={prefix} onChange={(e) => setPrefix(e.target.value)} />{badPrefix && <span className="emp-numbers-bad">{t('badPrefix')}</span>}</label>
          {!badPrefix && <div>{t('next')}<strong data-testid="next-number">{next}</strong></div>}
        </div>
        <div className="emp-numbers-list">
          {staff.map((u) => (
            <div key={u.id} className="emp-numbers-row" data-testid="number-row">
              <span className="emp-numbers-who"><b>{u.name || u.email}</b><span>{[u.customRole, u.active === false ? t('inactive') : ''].filter(Boolean).join(' · ')}</span></span>
              <span className="emp-numbers-set">
                <input className="input" aria-label={`${u.name || u.email}`} maxLength={30} value={numbers[u.id] || ''} disabled={busy} onChange={(e) => set(u.id, e.target.value)} />
                {why[u.id] ? <span className="emp-numbers-bad">{why[u.id]}</span> : u.employeeId && tidy(numbers[u.id]) !== u.employeeId ? <span className="emp-numbers-was">{t('was')}: {u.employeeId}</span> : null}
              </span>
              <span className="emp-numbers-give">{!tidy(numbers[u.id]) && !badPrefix && <button type="button" className="btn btn-ghost btn-xs" disabled={busy} onClick={() => set(u.id, next)}>{t('give')}</button>}</span>
            </div>
          ))}
        </div>
        {reserved.length > 0 && <>
          <h3>{t('reserved')} ({reserved.length})</h3><p className="emp-numbers-hint">{t('reservedHint')}</p>
          <ul className="emp-numbers-reserved">{reserved.map((r) => <li key={r.number}><b>{r.number}</b> {r.name}<button type="button" aria-label={`${t('release')}: ${r.number}`} title={t('release')} disabled={busy} onClick={() => { if (window.confirm(`${r.number} ${r.name}\n${t('releaseAsk')}`)) setReserved((x) => x.filter((o) => o !== r)); }}>×</button></li>)}</ul>
        </>}
      </div>
    </div>
  );
}

/** Needs a server that knows running numbers; without one there is no button. */
export default function EmployeeNumbers({ staff, state, onSaved }) {
  const t = useT(EMPLOYEE_NUMBERS_TEXT);
  const [open, setOpen] = useState(null);
  if (!state) return null;
  const show = async () => {
    const start = await authApi.employeeNumbers().catch(() => state);
    setOpen({ start, staff: staff.filter((u) => u.role !== 'customer').sort((a, b) => (serial(a.employeeId) ?? 1e9) - (serial(b.employeeId) ?? 1e9) || String(a.name || a.email).localeCompare(String(b.name || b.email))) });
  };
  return <><button type="button" className="btn btn-outline btn-sm" onClick={show}>{t('title')}</button>{open && createPortal(<NumbersWindow {...open} onClose={() => setOpen(null)} onSaved={(s) => { setOpen(null); onSaved(s); }} />, document.body)}</>;
}

/**
 * ID cards for many people at once: HR ticks who, or takes everybody listed,
 * and gets one PDF with each person's front and back, ready to print.
 * Photos and details are still changed one by one on the staff profile.
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { showToast } from '../common/toast';
import { smallImage } from '../../utils/smallImage';
import { canPrint, cardDetails, downloadIdCards, missingDetails } from './idCardArt';
import './staffIdCard.css';

const cardOf = (s) => cardDetails({ person: { name: s.name || s.email, designation: s.customRole, employeeId: s.employeeId }, personal: { bloodGroup: s.idCard?.blood, idPhotoUrl: s.idCard?.photo } });

function BulkWindow({ staff, onClose }) {
  const [people] = useState(() => staff.map((s) => {
    const card = cardOf(s);
    const english = [card.name, card.designation, card.employeeNo].every(canPrint);
    return { id: s.id, department: s.department || '', card, english, ready: !!card.photo && english, missing: missingDetails(card) };
  }));
  const [picked, setPicked] = useState(() => new Set());
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [dates, setDates] = useState(() => { const { issue, expire } = cardDetails({}); return { issue, expire }; });
  const [done, setDone] = useState(null); // { n, of } while the file is being made
  const [problem, setProblem] = useState('');

  const find = q.trim().toLowerCase();
  const shown = people.filter((p) => (!dept || p.department === dept) && (!find || [p.card.name, p.card.designation, p.card.employeeNo, p.department].some((v) => v.toLowerCase().includes(find))));
  const ready = shown.filter((p) => p.ready);
  const chosen = people.filter((p) => picked.has(p.id));
  const all = ready.length > 0 && ready.every((p) => picked.has(p.id));
  const depts = [...new Set(people.map((p) => p.department).filter(Boolean))].sort();
  const waiting = people.filter((p) => !p.ready).length;
  const busy = !!done;

  const tick = (ids, on) => setPicked((old) => { const next = new Set(old); ids.forEach((id) => (on ? next.add(id) : next.delete(id))); return next; });
  const download = async (list) => {
    setProblem(''); setDone({ n: 0, of: list.length });
    try {
      const failed = await downloadIdCards(list.map((p) => ({ ...p.card, ...dates })), (n) => setDone({ n, of: list.length }));
      if (failed.length) setProblem(`Downloaded without ${failed.join(', ')}: the photo could not be loaded. Try them again.`);
      else showToast(`${list.length} ID card${list.length === 1 ? '' : 's'} downloaded`, 'success');
    } catch { setProblem('Could not make the ID cards. Check the internet and try again.'); } finally { setDone(null); }
  };
  const note = (p) => (!p.card.photo ? 'ID card photo not added' : !p.english ? 'Name, designation and ID must be in English letters' : p.missing.length ? `Will print without: ${p.missing.join(', ')}` : 'Ready');

  return (
    <div className="employee-passport-overlay" role="dialog" aria-modal="true" aria-label="Download ID cards">
      <div className="employee-passport id-bulk">
        <div className="employee-section-heading">
          <div><h2>Download ID cards</h2><p>One PDF, with the front and back of each card.</p></div>
          <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
            <button className="btn btn-primary btn-sm" disabled={busy || !chosen.length} onClick={() => download(chosen)}>Download selected ({chosen.length})</button>
            <button className="btn btn-outline btn-sm" disabled={busy || !ready.length} onClick={() => download(ready)}>Download all ({ready.length})</button>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={onClose}>Close</button>
          </div>
        </div>
        {done && <p className="id-card-note" role="status">Preparing {done.n} of {done.of}…</p>}
        {problem && <p className="id-card-note" role="alert">{problem}</p>}
        <div className="id-bulk-tools">
          <input className="input" type="search" aria-label="Search employees" placeholder="Search name, designation or ID" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)}><option value="">All departments</option>{depts.map((d) => <option key={d}>{d}</option>)}</select>
          {[['issue', 'Date of issue'], ['expire', 'Date of expire']].map(([k, label]) => <label key={k}>{label}<input className="input" inputMode="numeric" maxLength={10} value={dates[k]} onChange={(e) => setDates((d) => ({ ...d, [k]: e.target.value }))} /></label>)}
        </div>
        {waiting > 0 && <p className="id-bulk-hint">{waiting} {waiting === 1 ? 'person cannot' : 'people cannot'} be downloaded yet. Open their staff profile, then ID card, to fix what is shown beside the name.</p>}
        <label className="id-bulk-row id-bulk-all"><input type="checkbox" checked={all} disabled={busy || !ready.length} onChange={(e) => tick(ready.map((p) => p.id), e.target.checked)} /><b>Select all</b></label>
        <div className="id-bulk-list">
          {shown.map((p) => (
            <label key={p.id} className={`id-bulk-row ${p.ready ? '' : 'off'}`} data-testid="id-bulk-row">
              <input type="checkbox" aria-label={p.card.name} checked={picked.has(p.id)} disabled={busy || !p.ready} onChange={(e) => tick([p.id], e.target.checked)} />
              {p.card.photo ? <img src={smallImage(p.card.photo, 96)} alt="" loading="lazy" /> : <span className="id-bulk-none" />}
              <span className="id-bulk-name"><b>{p.card.name}</b><span>{[p.card.designation, p.card.employeeNo, p.department].filter(Boolean).join(' · ') || '—'}</span></span>
              <span className="id-bulk-state">{note(p)}</span>
            </label>
          ))}
          {!shown.length && <p className="id-bulk-hint">Nobody matches.</p>}
        </div>
      </div>
    </div>
  );
}

export default function BulkIdCards({ staff }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" className="btn btn-outline" onClick={() => setOpen(true)}>Download ID cards</button>{open && createPortal(<BulkWindow staff={staff} onClose={() => setOpen(false)} />, document.body)}</>;
}

/**
 * ID card photos for many people at once. Each file is named after the person,
 * "26-13 Asha Rao.png"; HR sees who each photo goes to, then saves once.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { employeesApi, uploadApi } from '../../services/api';
import { showToast } from '../common/toast';
import { loadImage, PHOTO_PX } from './idCardArt';
import './staffIdCard.css';

const key = (v) => String(v || '').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

/** Who a file belongs to: by the number it starts with, else by the name. Two
 *  different answers, or two people of one name, count as not known. */
export function ownerOf(fileName, staff) {
  const base = key(String(fileName).replace(/\.[a-z]+$/i, ''));
  const [, number, name] = /^(\S*-\d+)?\s*(.*)$/.exec(base);
  const byNumber = number ? staff.filter((s) => key(s.employeeId) === number) : [];
  const byName = name ? staff.filter((s) => key(s.name) === name) : [];
  if (byNumber.length > 1 || byName.length > 1) return null;
  if (byNumber[0] && byName[0] && byNumber[0].id !== byName[0].id) return null;
  return byNumber[0] || byName[0] || null;
}

/** A picture already made to the card's photo space stays exactly as it is;
 *  any other photo has its background taken out first. */
async function prepare(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15 * 1024 * 1024) throw new Error('Choose a JPG, PNG or WebP photo up to 15 MB.');
  const url = URL.createObjectURL(file);
  try {
    const picture = await loadImage(url);
    if (file.type === 'image/png' && picture.width === PHOTO_PX.w && picture.height === PHOTO_PX.h) return new File([file], 'id-card-photo.png', { type: 'image/png' });
    const { cutOutPerson, placePerson, photoFile } = await import('./cutOutPerson');
    return await photoFile(placePerson(await cutOutPerson(picture), { size: 1, x: 0, y: 0 }));
  } finally { URL.revokeObjectURL(url); }
}

function PhotosWindow({ staff, onSaved, onClose }) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState('');
  const made = useRef([]);
  useEffect(() => () => made.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const change = (at, v) => setRows((old) => old.map((r, i) => (i === at ? { ...r, ...v } : r)));
  const person = (id) => staff.find((s) => s.id === id);

  const pick = async (e) => {
    const files = [...(e.target.files || [])]; e.target.value = '';
    const next = [];
    for (const [i, file] of files.entries()) {
      setBusy(`Preparing ${i + 1} of ${files.length}…`);
      try {
        const ready = await prepare(file), url = URL.createObjectURL(ready), who = ownerOf(file.name, staff);
        made.current.push(url);
        // A photo somebody already has is never replaced unless HR ticks it.
        next.push({ name: file.name, file: ready, url, id: who?.id || '', on: !!who && !who.idCard?.photo, state: '' });
      } catch (x) { next.push({ name: file.name, id: '', on: false, state: /person|photo|picture/i.test(x?.message || '') ? x.message : 'Could not open this photo' }); }
    }
    setRows((old) => [...old.filter((o) => !next.some((n) => n.name === o.name)), ...next].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })));
    setBusy('');
  };
  const going = rows.filter((r) => r.on && r.id && r.file && r.state !== 'Saved');
  const twice = going.find((r, i) => going.findIndex((o) => o.id === r.id) !== i);
  const save = async () => {
    let done = 0, failed = 0;
    for (const [at, r] of rows.entries()) {
      if (!going.includes(r)) continue;
      setBusy(`Saving ${done + failed + 1} of ${going.length}…`);
      try {
        const { url } = await uploadApi.upload(r.file);
        const now = await employeesApi.get(r.id);
        await employeesApi.update(r.id, { personal: { idPhotoUrl: url }, recordVersion: now.recordVersion || 0 });
        change(at, { state: 'Saved' }); done += 1;
      } catch (x) { change(at, { state: x.response?.data?.error || 'Not saved. Try again.' }); failed += 1; }
    }
    setBusy('');
    if (done) onSaved();
    showToast(failed ? `${done} saved, ${failed} not saved` : `${done} ID card photo${done === 1 ? '' : 's'} saved`, failed ? 'error' : 'success');
  };
  const note = (r) => r.state || (!r.id ? 'Choose the person' : person(r.id)?.idCard?.photo ? 'Already has a photo. Tick to replace it.' : 'Ready');

  return (
    <div className="employee-passport-overlay" role="dialog" aria-modal="true" aria-label="Add ID card photos">
      <div className="employee-passport id-bulk">
        <div className="employee-section-heading">
          <div><h2>Add ID card photos</h2><p>Choose many photos together. Name each file like 26-13 Asha Rao. Check who each photo goes to, then save.</p></div>
          <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
            <label className="btn btn-outline btn-sm">Choose photos<input type="file" hidden multiple accept="image/png,image/jpeg,image/webp" aria-label="Choose photos" disabled={!!busy} onChange={pick} /></label>
            <button type="button" className="btn btn-primary btn-sm" disabled={!!busy || !going.length || !!twice} onClick={save}>Save photos ({going.length})</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={onClose}>Close</button>
          </div>
        </div>
        {busy && <p className="id-card-note" role="status">{busy}</p>}
        {twice && <p className="id-card-note" role="alert">{person(twice.id)?.name} has two photos ticked. Keep one.</p>}
        {rows.length > 0 && <div className="id-bulk-list">
          {rows.map((r, at) => (
            <div key={r.name} className={`id-bulk-row id-photo-row ${r.file ? '' : 'off'}`} data-testid="id-photo-row">
              <input type="checkbox" aria-label={`Save ${r.name}`} checked={r.on} disabled={!!busy || !r.id || !r.file || r.state === 'Saved'} onChange={(e) => change(at, { on: e.target.checked })} />
              {r.url ? <img src={r.url} alt="" /> : <span className="id-bulk-none" />}
              <span className="id-bulk-name"><b>{r.name}</b><span>{note(r)}</span></span>
              <select className="input" aria-label={`Person for ${r.name}`} value={r.id} disabled={!!busy || !r.file || r.state === 'Saved'} onChange={(e) => change(at, { id: e.target.value, on: !!e.target.value && !person(e.target.value)?.idCard?.photo, state: '' })}>
                <option value="">Choose the person</option>{staff.map((s) => <option key={s.id} value={s.id}>{[s.name || s.email, s.employeeId].filter(Boolean).join(' · ')}</option>)}
              </select>
            </div>
          ))}
        </div>}
      </div>
    </div>
  );
}

export default function IdCardPhotos({ staff, onSaved }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" className="btn btn-outline" onClick={() => setOpen(true)}>Add ID card photos</button>{open && createPortal(<PhotosWindow staff={staff} onSaved={onSaved} onClose={() => setOpen(false)} />, document.body)}</>;
}

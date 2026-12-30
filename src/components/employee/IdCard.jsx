import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import { employeesApi, uploadApi } from '../../services/api';
import { showToast } from '../common/toast';
import { canPrint, cardDetails, downloadIdCard, drawCard, hasIdCard, loadImage, missingDetails } from './idCardArt';
import MyIdCard from './MyIdCard';
import './staffIdCard.css';

const START = { size: 1, x: 0, y: 0 };
const SLIDERS = [['size', 'Size', 0.5, 3], ['x', 'Left / right', -0.6, 0.6], ['y', 'Up / down', -0.6, 0.6]];

function IdCardWindow({ data, onSaved, onClose }) {
  const [details, setDetails] = useState(() => cardDetails(data));
  const [person, setPerson] = useState(null); // a new photo being placed: { canvas, box }
  const [move, setMove] = useState(START);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const front = useRef(null), back = useRef(null);
  const profilePhoto = data.personal?.photoUrl || data.person.avatar;
  const missing = missingDetails(details);
  const unprintable = ![details.name, details.designation, details.employeeNo].every(canPrint);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const photo = person ? (await import('./cutOutPerson')).placePerson(person, move) : details.photo ? await loadImage(details.photo) : null;
        // Drawn off screen first, so a slow older drawing never lands on a newer one.
        const a = document.createElement('canvas'), b = document.createElement('canvas');
        await drawCard(a, b, details, photo);
        if (!live || !front.current) return;
        for (const [to, from] of [[front.current, a], [back.current, b]]) { to.width = from.width; to.height = from.height; to.getContext('2d').drawImage(from, 0, 0); }
        setProblem('');
      } catch { if (live) setProblem('Could not show the card. Check the internet and open it again.'); }
    })();
    return () => { live = false; };
  }, [details, person, move]);

  const choose = async (src) => {
    setBusy('cut');
    try {
      const { cutOutPerson } = await import('./cutOutPerson');
      const found = await cutOutPerson(await loadImage(src));
      setMove(START); setPerson(found);
    } catch (e) { showToast(/person|picture/.test(e?.message || '') ? e.message : 'Could not remove the background. Try again.', 'error'); } finally { setBusy(''); }
  };
  const pick = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15 * 1024 * 1024) { showToast('Choose a JPG, PNG or WebP photo up to 15 MB.', 'error'); return; }
    const url = URL.createObjectURL(file);
    try { await choose(url); } finally { URL.revokeObjectURL(url); }
  };
  const savePhoto = async () => {
    setBusy('save');
    try {
      const { placePerson, photoFile } = await import('./cutOutPerson');
      const { url } = await uploadApi.upload(await photoFile(placePerson(person, move)));
      await employeesApi.update(data.person.id, { personal: { idPhotoUrl: url }, recordVersion: data.recordVersion || 0 });
      setDetails((d) => ({ ...d, photo: url })); setPerson(null);
      showToast('ID card photo saved', 'success');
      await onSaved();
    } catch (e) { showToast(e.response?.data?.error || 'Could not save the photo. Try again.', 'error'); } finally { setBusy(''); }
  };
  const download = async () => {
    setBusy('pdf');
    try { await downloadIdCard(details); } catch { showToast('Could not make the ID card PDF. Try again.', 'error'); } finally { setBusy(''); }
  };
  const year = (k, label) => <label>{label}<input className="input" inputMode="numeric" maxLength={10} value={details[k]} onChange={(e) => setDetails((d) => ({ ...d, [k]: e.target.value }))} /></label>;

  return (
    <div className="employee-passport-overlay" role="dialog" aria-modal="true" aria-label="Staff ID card">
      <div className="employee-passport id-card">
        <div className="employee-section-heading">
          <div><h2>ID card</h2><p>{data.person.name}{data.person.designation ? ` · ${data.person.designation}` : ''}</p></div>
          <div className="flex gap-2">
            <button className="btn btn-primary btn-sm" disabled={!!busy || !!person || !details.photo || unprintable} onClick={download}>{busy === 'pdf' ? 'Preparing…' : 'Download PDF'}</button>
            <button className="btn btn-outline btn-sm" onClick={onClose}>Close</button>
          </div>
        </div>
        <div className="id-card-body">
          <div className="id-card-sides"><canvas ref={front} role="img" aria-label="Front of the card" /><canvas ref={back} role="img" aria-label="Back of the card" /></div>
          <div className="id-card-side">
            {problem && <p role="alert">{problem}</p>}
            {missing.length > 0 && !person && <p className="id-card-note">Still missing: {missing.join(', ')}.{missing.some((m) => m !== 'ID card photo') ? ' Fill these in on the staff profile.' : ''}</p>}
            {unprintable && <p className="id-card-note" role="alert">The name, designation and employee ID must be in English letters to print on this card.</p>}
            <h3>ID card photo</h3>
            {person ? <>
              {SLIDERS.map(([k, label, min, max]) => <label key={k}>{label}<input type="range" aria-label={label} min={min} max={max} step="0.01" value={move[k]} onChange={(e) => setMove((m) => ({ ...m, [k]: Number(e.target.value) }))} /></label>)}
              <div className="flex gap-2"><button className="btn btn-primary btn-sm" disabled={!!busy} onClick={savePhoto}>{busy === 'save' ? 'Saving…' : 'Save photo'}</button><button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => setPerson(null)}>Cancel</button></div>
            </> : busy === 'cut' ? <p role="status">Removing the background…</p> : <>
              <p>Only the person is kept; the background is removed for you. A front-facing photo on a plain wall works best.</p>
              <label className="btn btn-outline btn-sm">{details.photo ? 'Change ID card photo' : 'Add ID card photo'}<input type="file" hidden aria-label="Add ID card photo" accept="image/jpeg,image/png,image/webp" disabled={!!busy} onChange={pick} /></label>
              {profilePhoto && <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => choose(profilePhoto)}>Use profile photo</button>}
            </>}
            <div className="id-card-dates">{year('issue', 'Date of issue')}{year('expire', 'Date of expire')}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function IdCard({ data, onSaved }) {
  const { tenant } = useAuth();
  const [open, setOpen] = useState(false);
  if (!hasIdCard(tenant?.name)) return null;
  // Everybody may see their own card. Changing it belongs to whoever may edit the profile.
  if (!data.can?.sections?.includes('personal')) return data.self ? <MyIdCard data={data} /> : null;
  return <><button className="btn btn-outline btn-sm" onClick={() => setOpen(true)}>ID card</button>{open && createPortal(<IdCardWindow data={data} onSaved={onSaved} onClose={() => setOpen(false)} />, document.body)}</>;
}

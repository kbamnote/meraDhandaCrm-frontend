/**
 * The person's face for the shared office device. HR ticks that the person
 * agreed, they look at the camera once, and only numbers made from the face
 * are sent; the pictures stay in this browser and are not kept.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { describeError, officeDeviceApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from '../common/toast';
import { FACE_TEXT } from './faceText';

let reader = null;
export function loadReader() {
  reader ||= new Promise((done, fail) => {
    const s = document.createElement('script');
    s.src = '/face/reader.js'; s.onload = () => done(window.FaceReader);
    s.onerror = () => { s.remove(); reader = null; fail(new Error('reader')); };
    document.head.append(s);
  });
  return reader;
}

function AddFace({ id, name, onClose, onSaved }) {
  const t = useT(FACE_TEXT);
  const video = useRef(null); const open = useRef(true);
  const [ready, setReady] = useState(false), [agreed, setAgreed] = useState(false), [busy, setBusy] = useState(false);
  const [note, setNote] = useState('preparing');
  useEffect(() => {
    open.current = true; let stop = null;
    (async () => {
      let R;
      try { R = await loadReader(); await R.load(); } catch { if (open.current) setNote('noFiles'); return; }
      if (!open.current) return;
      try { stop = await R.openCamera(video.current); } catch { if (open.current) setNote('noCamera'); return; }
      if (!open.current) { stop(); return; }
      await R.warm(video.current);
      if (!open.current) return;
      setReady(true); setNote('start');
    })();
    return () => { open.current = false; stop?.(); };
  }, []);
  const save = async () => {
    setBusy(true); setNote('look');
    try {
      const faces = await window.FaceReader.collect(video.current, { say: setNote, going: () => open.current });
      if (!open.current) return;
      if (!faces) { setNote('notDone'); return; }
      setNote('saving');
      try { await officeDeviceApi.saveFace(id, { faces, agreed: true }); }
      catch (e) {
        if (e.response?.data?.code !== 'LOOKS_LIKE' || !window.confirm(`${e.response.data.error}. ${t('addAnyway')}`)) throw e;
        await officeDeviceApi.saveFace(id, { faces, agreed: true, anyway: true });
      }
      showToast(t('added'), 'success'); onSaved();
    } catch (e) { if (open.current) { setNote('notDone'); showToast(describeError(e, t('notDone')), 'error'); } }
    finally { if (open.current) setBusy(false); }
  };
  return createPortal(
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={t('add')} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 300, display: 'flex' }}>
      <div className="card" style={{ width: 'min(440px, 100%)', padding: 20 }}>
        <h3>{t('add')}: {name}</h3>
        <video ref={video} playsInline muted style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', background: '#111827', borderRadius: 10, margin: '12px 0', transform: 'scaleX(-1)' }} />
        <p role="status" style={{ fontWeight: 600, textAlign: 'center', marginBottom: 12 }}>{t(note)}</p>
        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, marginBottom: 14 }}>
          <input type="checkbox" checked={agreed} disabled={busy} onChange={(e) => setAgreed(e.target.checked)} />{t('agreed')}
        </label>
        <div className="flex gap-2">
          <button type="button" className="btn btn-primary btn-sm" disabled={!ready || !agreed || busy} onClick={save}>{t('take')}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t('cancel')}</button>
        </div>
      </div>
    </div>, document.body);
}

export default function FaceForPunch({ id, name, active }) {
  const t = useT(FACE_TEXT);
  const [face, setFace] = useState(undefined), [adding, setAdding] = useState(false), [failed, setFailed] = useState(false);
  const load = () => officeDeviceApi.faces().then((rows) => { setFailed(false); setFace(rows.find((r) => r.userId === id) || null); }).catch(() => setFailed(true));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [id]);
  const remove = async () => {
    if (!window.confirm(t('sure'))) return;
    try { await officeDeviceApi.deleteFace(id); showToast(t('deleted'), 'success'); await load(); }
    catch (e) { showToast(describeError(e, t('failed')), 'error'); }
  };
  return (
    <section className="card emp-panel" data-testid="face-for-punch">
      <div className="crm-panel-heading emp-panel-head"><h3>{t('title')}</h3>
        <div className="flex gap-2">
          {active && face !== undefined && <button type="button" className="btn btn-outline btn-sm" onClick={() => setAdding(true)}>{t(face ? 'again' : 'add')}</button>}
          {face && <button type="button" className="btn btn-ghost btn-sm" onClick={remove}>{t('delete')}</button>}
        </div>
      </div>
      <div className="emp-panel-body" style={{ fontSize: 13 }}>
        {failed ? <span role="alert">{t('failed')}</span> : face === undefined ? '…' : face ? `✓ ${t('has')} ${new Date(face.agreedAt).toLocaleDateString('en-IN')}` : t('none')}
      </div>
      {adding && <AddFace id={id} name={name} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
    </section>
  );
}

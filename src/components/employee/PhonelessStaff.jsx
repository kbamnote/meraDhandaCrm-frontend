/** Which staff have no phone. Their attendance is marked by name, with a photo,
 *  in the app by somebody who has the "Mark others' attendance" access. */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { describeError, officeDeviceApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from '../common/toast';
import { PHONELESS_TEXT } from './phonelessText';

function ListWindow({ onClose }) {
  const t = useT(PHONELESS_TEXT);
  const [staff, setStaff] = useState(null), [failed, setFailed] = useState(false), [find, setFind] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { officeDeviceApi.staff().then(setStaff).catch(() => setFailed(true)); }, []);
  const toggle = (id) => setStaff((all) => all.map((u) => (u.id === id ? { ...u, chosen: !u.chosen } : u)));
  const chosen = (staff || []).filter((u) => u.chosen);
  const shown = (staff || []).filter((u) => `${u.name} ${u.work} ${u.employeeId || ''}`.toLowerCase().includes(find.trim().toLowerCase()));
  const save = async () => {
    setBusy(true);
    try { await officeDeviceApi.saveStaff(chosen.map((u) => u.id)); showToast(t('saved'), 'success'); onClose(); } catch (e) { showToast(describeError(e, t('notSaved')), 'error'); setBusy(false); }
  };
  return createPortal(
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={t('title')} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 300, display: 'flex' }}>
      <div className="card" style={{ width: 'min(520px, 100%)', maxHeight: '92vh', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="flex items-center justify-between"><h3>{t('title')}</h3><button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t('close')}</button></div>
        <p style={{ fontSize: 13, margin: 0 }}>{t('how')}</p>
        {failed ? <p role="alert">{t('failed')}</p> : !staff ? <p>…</p> : (
          <>
            <input className="input" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t('search')} aria-label={t('search')} />
            <div style={{ overflow: 'auto', minHeight: 0, border: '1px solid var(--border)', borderRadius: 10 }}>
              {shown.map((u) => (
                <label key={u.id} className="flex items-center" style={{ gap: 12, padding: '10px 12px', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={u.chosen} onChange={() => toggle(u.id)} style={{ width: 18, height: 18 }} />
                  <span><b>{u.name}</b><span style={{ display: 'block', fontSize: 12, color: 'var(--text2)' }}>{[u.work, u.employeeId].filter(Boolean).join(' · ')}</span></span>
                </label>
              ))}
              {!shown.length && <p style={{ padding: 12, margin: 0 }}>{t('nobody')}</p>}
            </div>
            <div className="flex items-center justify-between"><span>{t('chosen')}: <b>{chosen.length}</b></span><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? '…' : t('save')}</button></div>
          </>
        )}
      </div>
    </div>, document.body);
}

export default function PhonelessStaff() {
  const t = useT(PHONELESS_TEXT);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>{t('title')}</button>
      {open && <ListWindow onClose={() => setOpen(false)} />}
    </>
  );
}

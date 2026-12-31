/** The approved office devices, with a way to block a lost one. */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { describeError, officeDeviceApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from '../common/toast';
import { FACE_TEXT } from './faceText';

export default function OfficeDevices() {
  const t = useT(FACE_TEXT);
  const [open, setOpen] = useState(false), [data, setData] = useState(null), [failed, setFailed] = useState(false);
  const load = () => Promise.all([officeDeviceApi.devices(), officeDeviceApi.faces()])
    .then(([devices, faces]) => { setFailed(false); setData({ devices, faces: faces.length }); }).catch(() => setFailed(true));
  useEffect(() => { if (open) load(); }, [open]);
  const block = async (d) => {
    if (!window.confirm(`${d.name}: ${t('sureBlock')}`)) return;
    try { await officeDeviceApi.blockDevice(d.id); await load(); } catch (e) { showToast(describeError(e, t('failed')), 'error'); }
  };
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>{t('devices')}</button>
      {open && createPortal(
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={t('devices')} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', zIndex: 300, display: 'flex' }}>
          <div className="card" style={{ width: 'min(520px, 100%)', padding: 20 }}>
            <div className="flex items-center justify-between" style={{ marginBottom: 12 }}><h3>{t('devices')}</h3><button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>{t('close')}</button></div>
            {failed ? <p role="alert">{t('failed')}</p> : !data ? <p>…</p> : (
              <>
                {data.devices.length ? data.devices.map((d) => (
                  <div key={d.id} className="flex items-center justify-between" style={{ gap: 12, padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                    <div><b>{d.name}</b><div style={{ fontSize: 12, color: 'var(--text2)' }}>{d.addedBy ? `${t('approvedBy')} ${d.addedBy} · ` : ''}{t('lastUsed')}: {d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString('en-IN') : t('never')}</div></div>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => block(d)}>{t('block')}</button>
                  </div>
                )) : <p style={{ fontSize: 13 }}>{t('noDevices')}</p>}
                <p style={{ fontSize: 13, marginTop: 14 }}><b>{t('facesAdded')}: {data.faces}</b><br />{t('facesHow')}</p>
              </>
            )}
          </div>
        </div>, document.body)}
    </>
  );
}

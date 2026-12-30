/**
 * One's own staff ID card: to look at, print and download. There is nothing
 * here to change it with; the photo and details are HR's, on the staff profile.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from '../common/toast';
import { canPrint, cardDetails, downloadIdCard, drawCard, loadImage, missingDetails, printIdCard } from './idCardArt';
import { ID_CARD_TEXT } from './idCardText';

function MyIdCardWindow({ data, onClose }) {
  const t = useT(ID_CARD_TEXT);
  const [details] = useState(() => cardDetails(data));
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const front = useRef(null), back = useRef(null);
  const missing = missingDetails(details);
  const printable = [details.name, details.designation, details.employeeNo].every(canPrint);
  const ready = !!details.photo && printable;

  useEffect(() => {
    let live = true;
    setFailed(false);
    (async () => {
      try {
        const photo = details.photo ? await loadImage(details.photo) : null;
        if (live && front.current) await drawCard(front.current, back.current, details, photo);
      } catch { if (live) setFailed(true); }
    })();
    return () => { live = false; };
  }, [details, attempt]);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const run = async (name, work) => {
    setBusy(name);
    try { await work(details); } catch { showToast(t('fileFailed'), 'error'); } finally { setBusy(''); }
  };
  const off = !!busy || !ready;

  return (
    <div className="employee-passport-overlay" role="dialog" aria-modal="true" aria-label={t('myCard')}>
      <div className="employee-passport id-card">
        <div className="employee-section-heading">
          <div><h2>{t('myCard')}</h2><p>{details.name}{details.designation ? ` · ${details.designation}` : ''}</p></div>
          <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
            <button className="btn btn-primary btn-sm" disabled={off} onClick={() => run('print', printIdCard)}>{t(busy === 'print' ? 'preparing' : 'print')}</button>
            <button className="btn btn-outline btn-sm" disabled={off} onClick={() => run('download', downloadIdCard)}>{t(busy === 'download' ? 'preparing' : 'download')}</button>
            <button className="btn btn-ghost btn-sm" onClick={onClose}>{t('close')}</button>
          </div>
        </div>
        {failed ? <p role="alert" className="id-card-note">{t('failed')} <button className="btn btn-outline btn-xs" onClick={() => setAttempt((n) => n + 1)}>{t('retry')}</button></p> : null}
        {!printable ? <p role="alert" className="id-card-note">{t('english')}</p> : null}
        {missing.length ? <p className="id-card-note">{t(details.photo ? 'missing' : 'noPhoto')}</p> : null}
        <div className="id-card-sides id-card-mine"><canvas ref={front} role="img" aria-label={t('front')} /><canvas ref={back} role="img" aria-label={t('back')} /></div>
        <p className="id-card-hint">{t('askHr')}</p>
      </div>
    </div>
  );
}

export default function MyIdCard({ data }) {
  const t = useT(ID_CARD_TEXT);
  const [open, setOpen] = useState(false);
  return <><button className="btn btn-outline btn-sm" onClick={() => setOpen(true)}>{t('myCard')}</button>{open && createPortal(<MyIdCardWindow data={data} onClose={() => setOpen(false)} />, document.body)}</>;
}

/**
 * Photos open on top of the page, never in a new tab.
 *
 * One viewer for the whole CRM. It is mounted once, and it catches the click on
 * any link that points at a photo, so a photo added to a new screen later opens
 * the same way without that screen having to know about it. Documents, maps and
 * other links are left alone.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from './toast';
import Icon from './Icon';

const S = {
  photo: { en: 'Photo', hi: 'फ़ोटो', hinglish: 'Photo', gu: 'ફોટો', mr: 'फोटो', mwr: 'फोटो' },
  close: { en: 'Close photo', hi: 'फ़ोटो बंद करें', hinglish: 'Photo band karein', gu: 'ફોટો બંધ કરો', mr: 'फोटो बंद करा', mwr: 'फोटो बंद करो' },
  bigger: { en: 'Zoom in', hi: 'बड़ा करें', hinglish: 'Bada karein', gu: 'મોટું કરો', mr: 'मोठे करा', mwr: 'मोटो करो' },
  smaller: { en: 'Zoom out', hi: 'छोटा करें', hinglish: 'Chhota karein', gu: 'નાનું કરો', mr: 'लहान करा', mwr: 'छोटो करो' },
  save: { en: 'Download photo', hi: 'फ़ोटो डाउनलोड करें', hinglish: 'Photo download karein', gu: 'ફોટો ડાઉનલોડ કરો', mr: 'फोटो डाउनलोड करा', mwr: 'फोटो डाउनलोड करो' },
  missing: { en: 'This photo could not be loaded.', hi: 'यह फ़ोटो लोड नहीं हुई।', hinglish: 'Yeh photo load nahi hui.', gu: 'આ ફોટો લોડ થયો નહીં.', mr: 'हा फोटो लोड झाला नाही.', mwr: 'आ फोटो लोड कोनी हुई।' },
  saveFailed: { en: 'Could not download the photo.', hi: 'फ़ोटो डाउनलोड नहीं हुई।', hinglish: 'Photo download nahi hui.', gu: 'ફોટો ડાઉનલોડ થયો નહીં.', mr: 'फोटो डाउनलोड झाला नाही.', mwr: 'फोटो डाउनलोड कोनी हुई।' },
};

const PHOTO = /\.(jpe?g|png|webp|gif|bmp|avif|jfif)$/i;
const OTHER_FILE = /\.(pdf|docx?|xlsx?|csv|txt|zip|mp4|mov|webm|mp3|heic)$/i;

/** Whether an address is a picture a browser can show. */
export function isPhotoUrl(url, type = '') {
  const address = String(url || '');
  if (/^data:image\//i.test(address)) return true;
  if (!/^(https?:|blob:|\/)/i.test(address)) return false;
  const path = address.split(/[?#]/)[0];
  if (OTHER_FILE.test(path)) return false;
  return PHOTO.test(path) || /\/image\/upload\//.test(path) || /^image\/(?!hei)/i.test(type);
}

let show = null;
/** Opens a photo over the page. */
export function openPhoto(url, name = '') {
  if (url && show) show({ url, name });
}

/** A photo that opens when it is clicked. Shows nothing at all if it cannot load. */
export function ZoomPhoto({ src, alt, className, style, ...rest }) {
  const t = useT(S);
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [src]);
  if (!src || broken) return null;
  return (
    <button type="button" className="photo-open" aria-label={`${t('photo')}: ${alt || ''}`} onClick={() => openPhoto(src, alt)} {...rest}>
      <img src={src} alt={alt || ''} className={className} style={style} onError={() => setBroken(true)} />
    </button>
  );
}

/** A person's picture, or their first letter when there is none or it will not load. */
export function PersonPhoto({ src: first, other, name, className = 'emp-photo emp-small', zoom = false }) {
  const [broken, setBroken] = useState([]);
  // `other` is the photo they put on their own login, for when HR's is gone.
  const src = [first, other].find((url) => url && !broken.includes(url));
  if (!src) return <span className={className} aria-hidden="true">{(name || '?').trim().charAt(0).toUpperCase() || '?'}</span>;
  const picture = <img src={src} alt={zoom ? name || '' : ''} className={className} onError={() => setBroken((old) => [...old, src])} />;
  return zoom ? <button type="button" className="photo-open" aria-label={`Photo: ${name || ''}`} onClick={() => openPhoto(src, name)}>{picture}</button> : picture;
}

export default function PhotoViewer() {
  const t = useT(S);
  const [photo, setPhoto] = useState(null);
  const [big, setBig] = useState(false);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    show = (next) => { setPhoto(next); setBig(false); setBroken(false); };
    const click = (event) => {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const link = event.target.closest?.('a[href][target="_blank"]');
      if (!link || link.hasAttribute('download') || !isPhotoUrl(link.href, link.dataset.type)) return;
      event.preventDefault();
      event.stopPropagation();
      show({ url: link.href, name: link.dataset.name || link.querySelector('img')?.alt || link.textContent.trim() });
    };
    document.addEventListener('click', click, true);
    return () => { show = null; document.removeEventListener('click', click, true); };
  }, []);

  useEffect(() => {
    if (!photo) return undefined;
    const back = document.activeElement;
    const key = (event) => { if (event.key === 'Escape') { event.stopPropagation(); setPhoto(null); } };
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('keydown', key, true); back?.focus?.(); };
  }, [photo]);

  if (!photo) return null;
  const close = () => setPhoto(null);
  const save = async () => {
    try {
      const response = await fetch(photo.url);
      if (!response.ok) throw new Error('photo');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const ending = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      const name = (photo.name || 'photo').replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'photo';
      link.href = url;
      link.download = PHOTO.test(name) ? name : `${name}.${ending}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { showToast(t('saveFailed'), 'error'); }
  };

  return createPortal(
    <div className="photo-viewer" role="dialog" aria-modal="true" aria-label={photo.name || t('photo')} data-testid="photo-viewer">
      <div className="photo-viewer-bar">
        <span>{photo.name || t('photo')}</span>
        {!broken && <button type="button" aria-label={t(big ? 'smaller' : 'bigger')} title={t(big ? 'smaller' : 'bigger')} onClick={() => setBig(!big)}><Icon name={big ? 'ZoomOut' : 'ZoomIn'} size={20} /></button>}
        {!broken && <button type="button" aria-label={t('save')} title={t('save')} onClick={save}><Icon name="Download" size={20} /></button>}
        <button type="button" autoFocus aria-label={t('close')} title={t('close')} onClick={close}><Icon name="X" size={22} /></button>
      </div>
      <div className={`photo-viewer-stage${big ? ' is-big' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        {broken ? <p role="alert">{t('missing')}</p>
          : <img src={photo.url} alt={photo.name || t('photo')} onClick={() => setBig(!big)} onError={() => setBroken(true)} />}
      </div>
    </div>,
    document.body,
  );
}

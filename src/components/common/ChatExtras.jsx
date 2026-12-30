/** Sharing a place, and playing a video, in both chat windows. */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../../i18n/LanguageContext';
import { ROUGH_M, currentFix } from '../../utils/photoStamp';
import Icon from './Icon';

const row = (en, hi, hinglish, gu, mr, mwr) => ({ en, hi, hinglish, gu, mr, mwr });
const TEXT = {
  share: row('Send my location', 'मेरी लोकेशन भेजें', 'Meri location bhejein', 'મારું લોકેશન મોકલો', 'माझे लोकेशन पाठवा', 'म्हारी लोकेशन भेजो'),
  notice: row('Everyone in this chat will see where you are right now.', 'इस चैट में सभी को दिखेगा कि आप अभी कहां हैं।', 'Is chat mein sabko dikhega ki aap abhi kahan hain.', 'આ ચેટમાં બધાને દેખાશે કે તમે હમણાં ક્યાં છો.', 'या चॅटमधील सर्वांना तुम्ही आत्ता कुठे आहात ते दिसेल.', 'इण चैट में सगळां ने दिखसी कि थे अबार कठै हो।'),
  finding: row('Finding your location…', 'लोकेशन ढूंढ रहे हैं…', 'Location dhoondh rahe hain…', 'લોકેશન શોધી રહ્યા છીએ…', 'लोकेशन शोधत आहे…', 'लोकेशन ढूंढ रिया हां…'),
  denied: row('Location is blocked. Allow location for this website, then try again.', 'लोकेशन बंद है। इस वेबसाइट को लोकेशन की अनुमति दें, फिर कोशिश करें।', 'Location band hai. Is website ko location allow karein, phir try karein.', 'લોકેશન બંધ છે. આ વેબસાઇટને લોકેશનની મંજૂરી આપો, પછી ફરી પ્રયાસ કરો.', 'लोकेशन बंद आहे. या वेबसाइटला लोकेशनची परवानगी द्या, मग पुन्हा प्रयत्न करा.', 'लोकेशन बंद है। इण वेबसाइट ने लोकेशन री इजाजत दो, फेर कोशिश करो।'),
  unavailable: row('Could not find your location. Please try again.', 'लोकेशन नहीं मिली। फिर कोशिश करें।', 'Location nahi mili. Phir try karein.', 'લોકેશન મળ્યું નહીં. ફરી પ્રયાસ કરો.', 'लोकेशन मिळाले नाही. पुन्हा प्रयत्न करा.', 'लोकेशन कोनी मिळी। फेर कोशिश करो।'),
  rough: row('This is only approximate. A phone gives a more exact place.', 'यह सिर्फ अंदाज़न है। फ़ोन से ज़्यादा सही जगह मिलती है।', 'Yeh sirf andazan hai. Phone se zyada sahi jagah milti hai.', 'આ માત્ર અંદાજિત છે. ફોનથી વધુ ચોક્કસ જગ્યા મળે છે.', 'हे फक्त अंदाजे आहे. फोनवरून अधिक अचूक ठिकाण मिळते.', 'ओ खाली अंदाजो है। फोन सूं ज्यादा सही जगह मिळै।'),
  within: row('Within about {d}', 'लगभग {d} के अंदर', 'Lagbhag {d} ke andar', 'આશરે {d} ની અંદર', 'अंदाजे {d} च्या आत', 'लगभग {d} रै मांय'),
  location: row('Location', 'लोकेशन', 'Location', 'લોકેશન', 'लोकेशन', 'लोकेशन'),
  open: row('Open in Maps', 'मैप में खोलें', 'Map mein kholein', 'મેપમાં ખોલો', 'मॅपमध्ये उघडा', 'मैप में खोलो'),
  retry: row('Try again', 'फिर कोशिश करें', 'Phir try karein', 'ફરી પ્રયાસ કરો', 'पुन्हा प्रयत्न करा', 'फेर कोशिश करो'),
  cancel: row('Cancel', 'रद्द करें', 'Cancel', 'રદ કરો', 'रद्द करा', 'रद्द करो'),
  cannotPlay: row('This video cannot play here. Download it to watch.', 'यह वीडियो यहां नहीं चलेगा। देखने के लिए डाउनलोड करें।', 'Yeh video yahan nahi chalega. Dekhne ke liye download karein.', 'આ વિડિયો અહીં ચાલશે નહીં. જોવા માટે ડાઉનલોડ કરો.', 'हा व्हिडिओ इथे चालणार नाही. पाहण्यासाठी डाउनलोड करा.', 'ओ वीडियो अठै कोनी चालै। देखण खातर डाउनलोड करो।'),
  forward: row('Forward', 'आगे भेजें', 'Forward', 'આગળ મોકલો', 'पुढे पाठवा', 'आगै भेजो'),
  download: row('Download', 'डाउनलोड करें', 'Download', 'ડાઉનલોડ', 'डाउनलोड', 'डाउनलोड'),
};
const distance = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);
const mapsUrl = ({ lat, lng }) => `https://www.google.com/maps?q=${lat},${lng}`;

export const isVideoMedia = (media) => String(media?.type || '').startsWith('video');

export function LocationBubble({ location, mine }) {
  const t = useT(TEXT);
  return (
    <a href={mapsUrl(location)} target="_blank" rel="noreferrer" data-testid="location-bubble"
      style={{ display: 'flex', alignItems: 'center', gap: 10, color: mine ? '#fff' : 'var(--text)', textDecoration: 'none', whiteSpace: 'normal' }}>
      <Icon name="MapPin" size={24} />
      <span>
        <b style={{ display: 'block' }}>{t('location')}</b>
        {location.accuracy ? <span style={{ display: 'block', fontSize: 11.5 }}>{t('within').replace('{d}', distance(location.accuracy))}</span> : null}
        <span style={{ textDecoration: 'underline', fontSize: 12.5 }}>{t('open')}</span>
      </span>
    </a>
  );
}

/** Download and Forward, always in sight under a photo or a video. */
export function MediaActions({ media, onDownload, onForward, color = 'var(--text2)' }) {
  const t = useT(TEXT);
  const [busy, setBusy] = useState(false);
  const look = { display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 28, padding: '2px 4px', background: 'none', border: 'none', cursor: 'pointer', color, font: 'inherit', fontSize: 12, fontWeight: 600 };
  const save = async () => { setBusy(true); try { await onDownload(media); } finally { setBusy(false); } };
  return (
    <span style={{ display: 'flex', gap: 10, marginTop: 2 }}>
      <button type="button" data-testid="media-download" style={look} disabled={busy} onClick={save}><Icon name="Download" size={14} /> {t('download')}{busy ? '…' : ''}</button>
      {onForward ? <button type="button" data-testid="media-forward" style={look} onClick={onForward}><Icon name="CornerUpRight" size={14} /> {t('forward')}</button> : null}
    </span>
  );
}

/** Plays in place. Some phones record in a format browsers cannot play: say so and offer the file. */
export function VideoBubble({ media, onDownload, onForward }) {
  const t = useT(TEXT);
  const [failed, setFailed] = useState(false);
  return (
    <span style={{ display: 'block' }}>
      {failed
        ? <span role="status" style={{ display: 'block', fontSize: 12.5, marginBottom: 4 }}>{t('cannotPlay')}</span>
        : <video data-testid="video-bubble" src={media.url} controls playsInline preload="metadata" onError={() => setFailed(true)}
            style={{ display: 'block', width: 240, maxWidth: '100%', maxHeight: 280, borderRadius: 10, background: '#000' }} />}
      <MediaActions media={media} onDownload={onDownload} onForward={onForward} color="inherit" />
    </span>
  );
}

/** Finds the place first and sends only when the person says so. */
export function ShareLocation({ disabled, onSend, small }) {
  const t = useT(TEXT);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`btn btn-ghost ${small ? 'btn-xs' : 'btn-sm'}`} data-testid="chat-location-btn"
        style={{ margin: 0, ...(small && { padding: '5px 6px' }) }} title={t('share')} aria-label={t('share')} disabled={disabled} onClick={() => setOpen(true)}>
        <Icon name="MapPin" size={small ? 14 : 16} />
      </button>
      {open && <LocationSheet t={t} onSend={onSend} onClose={() => setOpen(false)} />}
    </>
  );
}

function LocationSheet({ t, onSend, onClose }) {
  const [state, setState] = useState('finding');
  const [place, setPlace] = useState(null);
  const [sending, setSending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setState('finding');
    currentFix()
      .then(({ coords }) => { if (live) { setPlace({ lat: coords.latitude, lng: coords.longitude, accuracy: Math.round(coords.accuracy) || null }); setState('ready'); } })
      .catch((e) => { if (live) setState(e?.message === 'denied' ? 'denied' : 'unavailable'); });
    return () => { live = false; };
  }, [attempt]);
  const send = async () => {
    setSending(true);
    try { await onSend(place); onClose(); } catch { setSending(false); }
  };
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t('share')}
      style={{ position: 'fixed', inset: 0, zIndex: 1250, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={(e) => { if (!sending && e.target === e.currentTarget) onClose(); }}>
      <div className="card" style={{ width: '100%', maxWidth: 380, padding: 18 }}>
        <h3 style={{ margin: 0 }}>{t('share')}</h3>
        <p style={{ color: 'var(--text2)', margin: '6px 0 14px' }}>{t('notice')}</p>
        <div role="status" style={{ marginBottom: 16 }}>
          {state !== 'ready' ? t(state) : (
            <>
              <a href={mapsUrl(place)} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>{t('open')}</a>
              {place.accuracy ? <> · {t('within').replace('{d}', distance(place.accuracy))}</> : null}
              {place.accuracy > ROUGH_M && <div style={{ color: 'var(--text2)', marginTop: 6 }}>{t('rough')} <button type="button" className="btn btn-ghost btn-xs" onClick={() => setAttempt((n) => n + 1)}>{t('retry')}</button></div>}
            </>
          )}
        </div>
        <div className="flex gap-2">
          {state === 'ready' || state === 'finding'
            ? <button type="button" className="btn btn-primary" data-testid="location-send" disabled={state !== 'ready' || sending} onClick={send}>{t('share')}</button>
            : <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>{t('retry')}</button>}
          <button type="button" className="btn btn-ghost" disabled={sending} onClick={onClose}>{t('cancel')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

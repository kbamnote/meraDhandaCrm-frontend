/** Choose the ringtone for job pop-ups and for chat. Picking one plays it. */
import { useState } from 'react';
import { useT } from '../../i18n/LanguageContext';
import { TONES, playTone, setTone, stopSound, toneFor } from '../../utils/sounds';

const S = {
  title: { en: 'Sounds', hi: 'आवाज़', hinglish: 'Sounds', gu: 'અવાજ', mr: 'आवाज', mwr: 'आवाज' },
  popup: { en: 'Job pop-up', hi: 'जॉब पॉप-अप', hinglish: 'Job pop-up', gu: 'જોબ પોપ-અપ', mr: 'जॉब पॉप-अप', mwr: 'जॉब पॉप-अप' },
  chat:  { en: 'Chat message', hi: 'चैट मैसेज', hinglish: 'Chat message', gu: 'ચેટ મેસેજ', mr: 'चॅट मेसेज', mwr: 'चैट मैसेज' },
  play:  { en: 'Play', hi: 'सुनें', hinglish: 'Sunein', gu: 'સાંભળો', mr: 'ऐका', mwr: 'सुणो' },
  ring:  { en: 'Phone ring', hi: 'फ़ोन रिंग', hinglish: 'Phone ring', gu: 'ફોન રિંગ', mr: 'फोन रिंग', mwr: 'फोन रिंग' },
  bell:  { en: 'Bell', hi: 'घंटी', hinglish: 'Bell', gu: 'ઘંટડી', mr: 'घंटी', mwr: 'घंटी' },
  chime: { en: 'Chime', hi: 'चाइम', hinglish: 'Chime', gu: 'ચાઇમ', mr: 'चाइम', mwr: 'चाइम' },
  pop:   { en: 'Short pop', hi: 'छोटी आवाज़', hinglish: 'Short pop', gu: 'ટૂંકો અવાજ', mr: 'छोटा आवाज', mwr: 'छोटी आवाज' },
  none:  { en: 'No sound', hi: 'कोई आवाज़ नहीं', hinglish: 'No sound', gu: 'અવાજ નહીં', mr: 'आवाज नाही', mwr: 'आवाज कोनी' },
};

export default function SoundSettings() {
  const t = useT(S);
  const [tones, setTones] = useState(() => ({ popup: toneFor('popup'), chat: toneFor('chat') }));
  const hear = (tone) => { stopSound(); playTone(tone); };
  const choose = (kind, tone) => { setTone(kind, tone); setTones((p) => ({ ...p, [kind]: tone })); hear(tone); };
  return (
    <details style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>🔊 {t('title')}</summary>
      {['popup', 'chat'].map((kind) => (
        <div key={kind} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <label htmlFor={`sound-${kind}`} style={{ flex: 1 }}>{t(kind)}</label>
          <select id={`sound-${kind}`} className="input" style={{ width: 128 }} value={tones[kind]} onChange={(e) => choose(kind, e.target.value)}>
            {TONES.map((tone) => <option key={tone} value={tone}>{t(tone)}</option>)}
          </select>
          <button type="button" className="btn btn-ghost btn-xs" aria-label={`${t('play')}: ${t(kind)}`} title={t('play')}
            disabled={tones[kind] === 'none'} onClick={() => hear(tones[kind])}>▶</button>
        </div>
      ))}
    </details>
  );
}

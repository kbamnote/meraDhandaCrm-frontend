/** Labels on a record: the boxes to pick or type them, and the filter above a list. */
import { useState } from 'react';
import { useT } from '../../i18n/LanguageContext';
import { MAX_LABELS, NO_LABEL, addLabels, labelsInUse, togglePicked } from '../../utils/labels';
import Icon from './Icon';

const LABEL_TEXT = {
  filter: { en: "Filter by label", hi: "लेबल से छाँटें", hinglish: "Label se filter karein", gu: "લેબલથી ફિલ્ટર કરો", mr: "लेबलने फिल्टर करा", mwr: "लेबल सूं छांटो" },
  all: { en: "All", hi: "सभी", hinglish: "Sabhi", gu: "બધાં", mr: "सर्व", mwr: "सगळा" },
  none: { en: "No label", hi: "बिना लेबल", hinglish: "Bina label", gu: "લેબલ વિના", mr: "लेबल नाही", mwr: "बिना लेबल" },
  add: { en: "Add label", hi: "लेबल जोड़ें", hinglish: "Label jodein", gu: "લેબલ ઉમેરો", mr: "लेबल जोडा", mwr: "लेबल जोड़ो" },
  type: { en: "Type a new label, e.g. Paper, Flex, Transport", hi: "नया लेबल लिखें, जैसे पेपर, फ्लेक्स, ट्रांसपोर्ट", hinglish: "Naya label likhein, jaise Paper, Flex, Transport", gu: "નવું લેબલ લખો, જેમ કે પેપર, ફ્લેક્સ, ટ્રાન્સપોર્ટ", mr: "नवीन लेबल लिहा, जसे पेपर, फ्लेक्स, ट्रान्सपोर्ट", mwr: "नयो लेबल लिखो, जियां पेपर, फ्लेक्स, ट्रांसपोर्ट" },
  used: { en: "Labels already in use:", hi: "पहले से बने लेबल:", hinglish: "Pehle se bane labels:", gu: "પહેલેથી બનેલાં લેબલ:", mr: "आधीचे लेबल:", mwr: "पैली सूं बण्योड़ा लेबल:" },
  remove: { en: "Remove label", hi: "लेबल हटाएँ", hinglish: "Label hatayein", gu: "લેબલ દૂર કરો", mr: "लेबल काढा", mwr: "लेबल हटाओ" },
};

export function LabelBadges({ value }) {
  return Array.isArray(value) && value.length
    ? <span className="flex" style={{ gap: 4, flexWrap: 'wrap' }}>{value.map((l) => <span key={l} className="badge badge-blue">{l}</span>)}</span>
    : null;
}

export function LabelsInput({ id, value, known, onChange }) {
  const t = useT(LABEL_TEXT);
  const [typed, setTyped] = useState('');
  const mine = Array.isArray(value) ? value : [];
  const add = (text) => { onChange(addLabels(mine, text, known)); setTyped(''); };
  const rest = known.filter((l) => !mine.some((m) => m.toLowerCase() === l.toLowerCase()));
  return (
    <div data-testid="labels-input">
      {mine.length ? (
        <div className="flex" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {mine.map((l) => (
            <button key={l} type="button" className="badge badge-blue" style={{ border: 0, cursor: 'pointer', fontSize: 12 }}
              aria-label={`${t('remove')}: ${l}`} onClick={() => onChange(mine.filter((m) => m !== l))}>{l} <Icon name="X" size={11} /></button>
          ))}
        </div>
      ) : null}
      {mine.length < MAX_LABELS ? (
        <div className="flex" style={{ gap: 6 }}>
          <input id={id} className="input" style={{ flex: 1 }} maxLength={120} placeholder={t('type')} value={typed}
            onChange={(e) => setTyped(e.target.value)}
            // Typed but not added is still meant to be saved.
            onBlur={() => { if (typed.trim()) add(typed); }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(typed); } }} />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => add(typed)}>{t('add')}</button>
        </div>
      ) : null}
      {rest.length ? (
        <div className="flex" style={{ gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center', fontSize: 12, color: 'var(--text2)' }}>
          {t('used')}
          {rest.map((l) => <button key={l} type="button" className="btn btn-outline btn-xs" onClick={() => add(l)}><Icon name="Plus" /> {l}</button>)}
        </div>
      ) : null}
    </div>
  );
}

export function LabelFilter({ rows, field, picked, onPick }) {
  const t = useT(LABEL_TEXT);
  const labels = labelsInUse(rows, field);
  if (!labels.length) return null;
  const bare = rows.filter((r) => !(Array.isArray(r[field]) && r[field].length)).length;
  const chip = (name, text, on, press) => (
    <button key={name} type="button" className={`btn btn-xs ${on ? 'btn-primary' : 'btn-outline'}`} aria-pressed={on} onClick={press}>{text}</button>
  );
  return (
    <div className="flex mb-4" role="group" aria-label={t('filter')} data-testid="label-filter" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <span style={{ fontSize: 13, color: 'var(--text2)' }}>{t('filter')}:</span>
      {chip('all', t('all'), !picked.length, () => onPick([]))}
      {labels.map((l) => chip(l.label, `${l.label} (${l.count})`, picked.includes(l.label), () => onPick(togglePicked(picked, l.label))))}
      {bare ? chip('none', `${t('none')} (${bare})`, picked.includes(NO_LABEL), () => onPick(togglePicked(picked, NO_LABEL))) : null}
    </div>
  );
}

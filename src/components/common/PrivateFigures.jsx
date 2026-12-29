/**
 * Figures hidden behind dots until someone presses the eye, so a screen left
 * open does not give them away. Works only inside <PrivateFigures>: the same
 * boxes on any other page show their figures as before. Nothing is remembered,
 * so leaving the page or refreshing it hides everything again.
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import Icon from './Icon';
import { useT } from '../../i18n/LanguageContext';

const T = {
  show: { en: 'Show', hi: 'दिखाएँ', hinglish: 'Dikhao', gu: 'બતાવો', mr: 'दाखवा', mwr: 'दिखाओ' },
  hide: { en: 'Hide', hi: 'छिपाएँ', hinglish: 'Chhupao', gu: 'છુપાવો', mr: 'लपवा', mwr: 'छुपाओ' },
  showAll: { en: 'Show all numbers', hi: 'सभी नंबर दिखाएँ', hinglish: 'Sab numbers dikhao', gu: 'બધા નંબર બતાવો', mr: 'सर्व आकडे दाखवा', mwr: 'सगळा नंबर दिखाओ' },
  hideAll: { en: 'Hide all numbers', hi: 'सभी नंबर छिपाएँ', hinglish: 'Sab numbers chhupao', gu: 'બધા નંબર છુપાવો', mr: 'सर्व आकडे लपवा', mwr: 'सगळा नंबर छुपाओ' },
  hidden: { en: 'Hidden', hi: 'छिपा हुआ', hinglish: 'Chhupa hua', gu: 'છુપાયેલું', mr: 'लपवलेले', mwr: 'छुप्योड़ो' },
};

const Page = createContext(null);
const Box = createContext(false);

export function PrivateFigures({ children }) {
  // `turn` moves on with each press of the top eye, which overrules the boxes.
  const [state, setState] = useState({ all: false, turn: 0 });
  const toggleAll = useCallback(() => setState((s) => ({ all: !s.all, turn: s.turn + 1 })), []);
  const value = useMemo(() => ({ ...state, toggleAll }), [state, toggleAll]);
  return <Page.Provider value={value}>{children}</Page.Provider>;
}

/** The eye at the top of the page: every number at once. */
export function EyeForAll() {
  const t = useT(T);
  const { all, toggleAll } = useContext(Page);
  return (
    <button type="button" className="btn btn-outline btn-sm" data-testid="eye-all" onClick={toggleAll}>
      <Icon name={all ? 'EyeOff' : 'Eye'} /> {t(all ? 'hideAll' : 'showAll')}
    </button>
  );
}

/** One box's own eye. `eye` is null, and nothing is hidden, on other pages. */
export function usePrivate(label) {
  const t = useT(T);
  const page = useContext(Page);
  const [own, setOwn] = useState(null);
  if (!page) return { hidden: false, eye: null };
  const shown = own?.turn === page.turn ? own.shown : page.all;
  const name = `${t(shown ? 'hide' : 'show')}: ${label}`;
  return {
    hidden: !shown,
    eye: (
      <button type="button" className="private-eye" aria-label={name} title={name} onClick={() => setOwn({ turn: page.turn, shown: !shown })}>
        <Icon name={shown ? 'EyeOff' : 'Eye'} size={16} />
      </button>
    ),
  };
}

/** Always the same number of dots: their count must not hint at the figure. */
export function Dots() {
  const t = useT(T);
  return <span className="private-dots" role="img" aria-label={t('hidden')}>••••••</span>;
}

/** For a chart or table, whose eye covers everything inside it. */
export const HiddenBox = Box.Provider;
export const useHiddenBox = () => useContext(Box);
export function Private({ children }) {
  return useHiddenBox() ? <Dots /> : children;
}

/** A sentence with its amounts and counts dotted out; bill numbers stay. */
export function PrivateText({ text }) {
  if (!useHiddenBox()) return text;
  return String(text || '').split(' ').map((w) => (/^[(₹]*\d[\d,]*(\.\d+)?[).,]*$/.test(w) ? '••••' : w)).join(' ');
}

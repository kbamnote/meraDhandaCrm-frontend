/**
 * What kind of thing a machine is. Three kinds are built in and translated;
 * the rest are the shop's own names, offered again wherever a kind is chosen.
 */
import { useState } from 'react';
import { useT } from '../../i18n/LanguageContext';

const S = {
  machine: { en: 'Machine', hi: 'मशीन', hinglish: 'Machine', gu: 'મશીન', mr: 'मशीन', mwr: 'मशीन' },
  computer: { en: 'Computer', hi: 'कंप्यूटर', hinglish: 'Computer', gu: 'કમ્પ્યુટર', mr: 'संगणक', mwr: 'कंप्यूटर' },
  other: { en: 'Something else', hi: 'और कुछ', hinglish: 'Aur kuch', gu: 'બીજું કંઈક', mr: 'दुसरे काही', mwr: 'और कीं' },
  all: { en: 'All', hi: 'सब', hinglish: 'Sab', gu: 'બધા', mr: 'सर्व', mwr: 'सगळा' },
  add: { en: '＋ Add new category', hi: '＋ नई कैटेगरी जोड़ें', hinglish: '＋ Nayi category jodein', gu: '＋ નવી કેટેગરી ઉમેરો', mr: '＋ नवीन वर्ग जोडा', mwr: '＋ नई कैटेगरी जोड़ो' },
  name: { en: 'New category name', hi: 'नई कैटेगरी का नाम', hinglish: 'Nayi category ka naam', gu: 'નવી કેટેગરીનું નામ', mr: 'नवीन वर्गाचे नाव', mwr: 'नई कैटेगरी रो नाम' },
  filter: { en: 'Category', hi: 'कैटेगरी', hinglish: 'Category', gu: 'કેટેગરી', mr: 'वर्ग', mwr: 'कैटेगरी' },
};
const BUILT_IN = ['machine', 'computer', 'other'];
const NEW = '__new__';
export const categoryKey = (v) => String(v || 'machine').trim().toLowerCase();

export function useCategoryName() {
  const t = useT(S);
  return (v) => (BUILT_IN.includes(categoryKey(v)) ? t(categoryKey(v)) : v);
}

/** The choice in a form: what is known already, or a new name typed in. */
export function CategoryPick({ id, value, known = [], onChange }) {
  const t = useT(S);
  const nameOf = useCategoryName();
  const [typing, setTyping] = useState(false);
  const own = [...new Map([...known, value].filter((c) => c && !BUILT_IN.includes(categoryKey(c))).map((c) => [categoryKey(c), c])).values()];
  return (
    <>
      <select id={id} className="input" data-testid={id} value={typing ? NEW : value}
        onChange={(e) => {
          const isNew = e.target.value === NEW;
          setTyping(isNew);
          onChange(isNew ? '' : e.target.value);
        }}>
        {[...BUILT_IN, ...(typing ? known : own)].map((c) => <option key={c} value={c}>{nameOf(c)}</option>)}
        <option value={NEW}>{t('add')}</option>
      </select>
      {typing ? (
        <input className="input" style={{ marginTop: 6 }} data-testid={`${id}-new`} aria-label={t('name')} placeholder={t('name')}
          required maxLength={40} autoFocus value={value} onChange={(e) => onChange(e.target.value)} />
      ) : null}
    </>
  );
}

/** One button for each kind in a list; nothing to choose while there is one. */
export function CategoryFilter({ rows, value, onChange }) {
  const t = useT(S);
  const nameOf = useCategoryName();
  const groups = new Map();
  for (const row of rows) {
    const key = categoryKey(row.category);
    groups.set(key, { name: groups.get(key)?.name || row.category || 'machine', n: (groups.get(key)?.n || 0) + 1 });
  }
  if (groups.size < 2) return null;
  return (
    <div className="flex" role="group" aria-label={t('filter')} data-testid="category-filter" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
      {[['', { name: t('all'), n: rows.length }], ...groups].map(([key, g]) => (
        <button key={key} type="button" className={`btn btn-sm ${key === value ? 'btn-primary' : 'btn-outline'}`} aria-pressed={key === value}
          onClick={() => onChange(key)}>{key ? nameOf(g.name) : g.name} ({g.n})</button>
      ))}
    </div>
  );
}
export const inCategory = (rows, value) => (value && rows.some((r) => categoryKey(r.category) === value)
  ? rows.filter((r) => categoryKey(r.category) === value) : rows);

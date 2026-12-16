/**
 * Language dropdown — shows the native language names. Drops into auth pages
 * and the topbar. Persists via LanguageContext.
 */
import { memo } from 'react';
import { LANGUAGES, useLang } from '../../i18n/LanguageContext';
import Icon from './Icon';

function LanguageSwitcher({ style }) {
  const { lang, setLang } = useLang();
  return (
    <span className="language-picker">
      <Icon name="Globe" size={15} />
      <select
        className="input"
        value={lang}
        onChange={(e) => setLang(e.target.value)}
        aria-label="Language"
        style={style}
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>{l.native}</option>
        ))}
      </select>
    </span>
  );
}

export default memo(LanguageSwitcher);

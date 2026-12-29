/**
 * Keeps one failure from blanking the whole site.
 *
 * React removes everything on screen when a component throws and nothing
 * catches it. The commonest throw is a page file that is no longer there: each
 * release renames them, so a tab left open across a release asks for an old
 * one. A reload brings the new list of files, so that case reloads by itself,
 * once. Anything else says so and leaves the menu usable.
 */
import { Component } from 'react';
import { useT } from '../../i18n/LanguageContext';

const S = {
  title:  { en: 'This page could not open', hi: 'यह पेज नहीं खुल सका', hinglish: 'Yeh page nahi khul saka', gu: 'આ પેજ ખૂલી શક્યું નહીં', mr: 'हे पेज उघडू शकले नाही', mwr: 'ओ पेज कोनी खुल सक्यो' },
  help:   { en: 'Check your internet, then press Reload.', hi: 'इंटरनेट देखें, फिर रीलोड दबाएं।', hinglish: 'Internet check karein, phir Reload dabayein.', gu: 'ઇન્ટરનેટ તપાસો, પછી રીલોડ દબાવો.', mr: 'इंटरनेट तपासा, मग रीलोड दाबा.', mwr: 'इंटरनेट देखो, पछै रीलोड दबाओ।' },
  reload: { en: 'Reload', hi: 'रीलोड करें', hinglish: 'Reload', gu: 'રીલોડ કરો', mr: 'रीलोड करा', mwr: 'रीलोड करो' },
};

const KEY = 'md_page_reload';
// Each browser words a missing page file differently.
const MISSING_FILE = /dynamically imported module|importing a module script failed|unable to preload css|ChunkLoadError/i;
export const isMissingFile = (error) => MISSING_FILE.test(`${error?.name} ${error?.message}`);

const page = { reload: () => window.location.reload() };
export { page };

/**
 * True the first time a page fails under one release. The release is part of
 * the mark, so a reload that changes nothing can never repeat itself.
 */
function mayReload() {
  if (navigator.onLine === false) return false;
  const release = document.querySelector('script[type="module"][src]')?.getAttribute('src') || '';
  const mark = `${release} ${window.location.pathname}`;
  try {
    if (sessionStorage.getItem(KEY) === mark) return false;
    sessionStorage.setItem(KEY, mark);
    return sessionStorage.getItem(KEY) === mark;
  } catch { return false; }
}

function Failed({ error }) {
  const t = useT(S);
  return (
    <div className="card" role="alert" style={{ maxWidth: 480, margin: '60px auto', textAlign: 'center' }}>
      <h3>{t('title')}</h3>
      <p style={{ color: 'var(--text2)', margin: '8px 0 16px' }}>{t('help')}</p>
      <button type="button" className="btn btn-primary" onClick={() => page.reload()}>{t('reload')}</button>
      {error?.message && <p style={{ color: 'var(--text3)', fontSize: 11, marginTop: 14, overflowWrap: 'anywhere' }}>{String(error.message).slice(0, 160)}</p>}
    </div>
  );
}

/** `resetKey`: a new value (the address) tries again. `quiet`: show nothing at all. */
export default class ErrorBoundary extends Component {
  state = { error: null, reloading: false };

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error) {
    if (!this.props.quiet && isMissingFile(error) && mayReload()) {
      this.setState({ reloading: true });
      page.reload();
    }
  }

  componentDidUpdate(before) {
    if (this.state.error && before.resetKey !== this.props.resetKey) this.setState({ error: null, reloading: false });
  }

  render() {
    const { error, reloading } = this.state;
    if (!error) return this.props.children;
    if (this.props.quiet) return null;
    if (reloading) return <div className="center-screen"><div className="spinner" /></div>;
    return <Failed error={error} />;
  }
}

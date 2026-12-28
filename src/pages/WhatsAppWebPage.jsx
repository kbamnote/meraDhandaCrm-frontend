import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/common/Icon';
import './companyEmail.css';
import './communications.css';

/**
 * WhatsApp Web, inside the CRM where the browser allows it.
 *
 * WhatsApp Web answers every request with X-Frame-Options: DENY, which forbids
 * EVERY site from framing it. Put in an iframe anyway it loads and stays blank
 * white — checked in a browser, not inferred from the header — and a blank box
 * looks far more broken than a button.
 *
 * A page cannot test for this itself: a frame the browser refused looks
 * cross-origin exactly like one that worked, so there is nothing to measure.
 * The companion extension in extension/whatsapp-panel removes that header for
 * WhatsApp loaded from this site only, and marks the page so we know it is
 * safe to embed. Where the mark is absent the panel would be blank, so it
 * opens in a window of its own instead.
 */
const WHATSAPP_WEB = 'https://web.whatsapp.com';
const WINDOW_NAME = 'meradhandaWhatsAppWeb';
const canEmbed = () => document.documentElement.getAttribute('data-whatsapp-embed') === 'on';

export default function WhatsAppWebPage() {
  const [embed, setEmbed] = useState(canEmbed);
  const [blocked, setBlocked] = useState(false);
  const [opened, setOpened] = useState(false);

  const open = useCallback(() => {
    // A named window, so clicking again returns to the same one. A second
    // WhatsApp would sign the first out and drop someone mid-conversation.
    const width = Math.min(1180, Math.max(900, Math.round(window.screen.availWidth * 0.62)));
    const height = Math.max(640, Math.round(window.screen.availHeight * 0.88));
    const handle = window.open(
      WHATSAPP_WEB, WINDOW_NAME,
      `width=${width},height=${height},left=${Math.max(0, window.screen.availWidth - width)},top=0`,
    );
    // No 'noopener' in those features, deliberately. With it set window.open
    // ALWAYS returns null, so this check called every successful open a
    // blocked one: the window appeared and the page said the browser had
    // stopped it. The handle is the only way to tell the two apart.
    setBlocked(!handle);
    setOpened(!!handle);
    // Clicking again should raise the window that is already open, rather
    // than looking dead because that window sits behind the browser.
    if (handle) { try { handle.focus(); } catch { /* cross-origin; never fatal */ } }
  }, []);

  useEffect(() => {
    document.title = 'WhatsApp Web · MeraDhanda CRM';
    // The extension marks the page at document_start, but an install made
    // while this tab was open only lands on reload — so look once more rather
    // than showing the fallback to someone who has just installed it.
    const again = setTimeout(() => setEmbed(canEmbed()), 400);
    return () => clearTimeout(again);
  }, []);

  if (embed) {
    return (
      <div className="whatsapp-web-page">
        <header className="company-email-header">
          <div><h2><Icon name="MessageSquare" className="crm-icon-inline" /> WhatsApp Web</h2></div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={open}>Open in its own window</button>
        </header>
        <section className="company-email-webmail" aria-label="WhatsApp Web">
          <iframe src={WHATSAPP_WEB} title="WhatsApp Web" className="company-email-frame" />
        </section>
      </div>
    );
  }

  return (
    <div className="whatsapp-web-page">
      <header className="ui-head">
        <h2 className="crm-page-title"><Icon name="MessageSquare" className="crm-icon-inline" /> WhatsApp Web</h2>
      </header>

      <section className="card whatsapp-web-card">
        <p className="whatsapp-web-lead">Open the company WhatsApp in its own window, beside the CRM.</p>

        <button type="button" className="btn btn-primary" onClick={open}>
          <Icon name="ArrowUpRight" className="crm-icon-inline" /> Open WhatsApp Web
        </button>

        {blocked && (
          <p className="whatsapp-web-error" role="alert">
            Your browser blocked the window. Allow pop-ups for this site, or{' '}
            <a href={WHATSAPP_WEB} target="_blank" rel="noreferrer">open WhatsApp Web in a new tab</a>.
          </p>
        )}
        {opened && !blocked && (
          <p className="whatsapp-web-note" role="status">
            Opened. Clicking again brings that same window back — don&rsquo;t sign in twice, as the second
            sign-in ends the first one.
          </p>
        )}

        <p className="whatsapp-web-note">
          To have WhatsApp inside this page instead, install the MeraDhanda WhatsApp panel extension on this
          computer, then reload. WhatsApp blocks every website from showing it, and the extension lifts that
          for this site only.
        </p>
      </section>
    </div>
  );
}

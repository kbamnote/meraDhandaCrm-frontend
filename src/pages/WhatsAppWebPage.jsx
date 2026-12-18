import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/common/Icon';

/**
 * WhatsApp Web, reachable from the CRM.
 *
 * Company Email shows Hostinger's webmail inside the page, and the obvious
 * thing is to do the same here. It cannot be done. WhatsApp Web answers every
 * request with
 *
 *   X-Frame-Options: DENY
 *
 * which forbids EVERY site from putting it in a frame — not just ours, and not
 * only the login page. Tried anyway, the frame loads and stays blank white,
 * which looks far more broken than a button does. Hostinger sends no such
 * header, which is the whole reason that one works.
 *
 * So it opens in a window of its own. The window is NAMED, so clicking again
 * brings the same one back rather than opening a second WhatsApp — logging in
 * twice would knock the first session out.
 */
const WHATSAPP_WEB = 'https://web.whatsapp.com';
const WINDOW_NAME = 'meradhandaWhatsAppWeb';

export default function WhatsAppWebPage() {
  const [blocked, setBlocked] = useState(false);
  const [opened, setOpened] = useState(false);

  const open = useCallback(() => {
    // A named window of a usable size, placed beside the CRM rather than on
    // top of it where it would hide the job someone is working from.
    const width = Math.min(1180, Math.max(900, Math.round(window.screen.availWidth * 0.62)));
    const height = Math.max(640, Math.round(window.screen.availHeight * 0.88));
    const handle = window.open(
      WHATSAPP_WEB, WINDOW_NAME,
      `width=${width},height=${height},left=${Math.max(0, window.screen.availWidth - width)},top=0,noopener`,
    );
    // Popup blockers return null. Say so, instead of a button that looks dead.
    setBlocked(!handle);
    setOpened(!!handle);
  }, []);

  useEffect(() => { document.title = 'WhatsApp Web · MeraDhanda CRM'; }, []);

  return (
    <div className="whatsapp-web-page">
      <header>
        <h2><Icon name="MessageSquare" className="crm-icon-inline" /> WhatsApp Web</h2>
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
          WhatsApp does not allow itself to be shown inside another website, so it cannot sit in this page
          the way Company Email does. Scanning the QR code once keeps you signed in on this computer.
        </p>
      </section>
    </div>
  );
}

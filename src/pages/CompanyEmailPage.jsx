import { useEffect } from 'react';
import Icon from '../components/common/Icon';
import './companyEmail.css';

/**
 * Company Email — the provider's own webmail, opened in the page.
 *
 * This used to be a mail client built on the CRM's own API: connect a mailbox
 * with its password, list messages over IMAP, reply over SMTP. It could not
 * work here. The server's host blocks every outgoing mail port — IMAP on 993
 * signs in, 465 and 587 both time out — so replying was impossible from the
 * server whatever we wrote.
 *
 * Loading the provider's webmail moves the connection to the BROWSER, which
 * reaches the mail host directly and never passes through our server. Sending
 * works, and no mailbox password is typed into the CRM or stored by it.
 *
 * Hostinger sets no framing header, and its sign-in screen does render in
 * place — checked in a browser from this very origin, not inferred from
 * headers. What it cannot promise is the step AFTER sign-in. Hostinger Mail is
 * a single-page app that keeps its session in a cookie on mail.hostinger.com,
 * and inside our frame that is a THIRD-PARTY cookie. A browser set to block
 * those — which is now the default in private windows and increasingly
 * everywhere — accepts the password, drops the cookie, and the app's own
 * /core/api/v2/mailboxes call comes back 401. The user sees the sign-in screen
 * again, or an inbox that never fills, with nothing to explain it.
 *
 * Nothing in our code can override that: the rule is the browser's, and only
 * the provider can lift it, by setting its session cookie SameSite=None with
 * Partitioned. So the frame stays — it works wherever those cookies are
 * allowed — and alongside it sits a plain way out that always works. An
 * unexplained empty box is the one outcome worth ruling out.
 *
 * Titan answers X-Frame-Options: SAMEORIGIN and refuses framing outright, so
 * it never gets a frame at all.
 */
const WEBMAIL = {
  hostinger: { url: 'https://mail.hostinger.com', name: 'Hostinger Mail', embeddable: true },
  titan: { url: 'https://app.titan.email', name: 'Titan Mail', embeddable: false },
};

// Until a tenant can choose one, this is the provider Print World uses.
const PROVIDER = 'hostinger';

export default function CompanyEmailPage() {
  const webmail = WEBMAIL[PROVIDER] || WEBMAIL.hostinger;

  useEffect(() => { document.title = 'Company Email · MeraDhanda CRM'; }, []);

  return (
    <div className="company-email">
      <header className="company-email-header">
        <div>
          <h2><Icon name="Mail" className="crm-icon-inline" /> Company Email</h2>
        </div>
        <a className="btn btn-ghost btn-sm" href={webmail.url} target="_blank" rel="noreferrer">
          Open in new tab
        </a>
      </header>

      {webmail.embeddable ? (
        <section className="company-email-webmail" aria-label={webmail.name}>
          <p className="company-email-thirdparty">
            Signed in but the inbox stays empty, or the password screen keeps coming back?
            That is your browser refusing to keep {webmail.name}&rsquo;s sign-in while it sits
            inside another site. Nothing is wrong with your password.{' '}
            <a href={webmail.url} target="_blank" rel="noreferrer">
              Open {webmail.name} in its own tab
            </a>{' '}
            — it signs in normally there.
          </p>
          <iframe src={webmail.url} title={webmail.name} className="company-email-frame" />
        </section>
      ) : (
        <section className="card company-email-webmail-blocked">
          <h3>{webmail.name}</h3>
          <p>{webmail.name} does not allow itself to be opened inside another site, so it has to open in its own tab.</p>
          <a className="btn btn-primary btn-sm" href={webmail.url} target="_blank" rel="noreferrer">Open {webmail.name}</a>
        </section>
      )}
    </div>
  );
}

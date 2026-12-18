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
 * Hostinger sets no framing restriction, so it loads in place — verified in a
 * browser, not assumed from its headers. Titan answers
 * X-Frame-Options: SAMEORIGIN and refuses to be framed by anyone, so it gets a
 * button instead; an empty box would just look broken.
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

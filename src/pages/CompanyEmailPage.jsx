import { useEffect, useState } from 'react';
import Icon from '../components/common/Icon';
import { showToast } from '../components/common/toast';
import { companyEmailApi, describeError } from '../services/api';
import './companyEmail.css';

function addressLabel(address) {
  if (!address?.email) return '—';
  return address.name ? `${address.name} <${address.email}>` : address.email;
}

function EmailMessage({ message, canReply, uidValidity, accountId }) {
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  async function reply(event) {
    event.preventDefault();
    if (sending || !replyText.trim()) return;
    setSending(true);
    setError('');
    try {
      const result = await companyEmailApi.reply(message.uid, { text: replyText, uidValidity, accountId });
      setReplyText('');
      showToast(result.sentCopySaved ? 'Reply sent' : 'Reply sent. The provider could not save a copy in Sent.', result.sentCopySaved ? 'success' : 'info');
    } catch (err) {
      setError(describeError(err, 'Could not send reply'));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <h3>{message.subject}</h3>
      <dl className="company-email-envelope">
        <dt>From</dt><dd>{addressLabel(message.from)}</dd>
        <dt>To</dt><dd>{addressLabel(message.to)}</dd>
        {message.date && <><dt>Date</dt><dd>{new Date(message.date).toLocaleString()}</dd></>}
      </dl>
      <div className="company-email-body">{message.text || 'No readable text in this email.'}</div>
      {message.attachments.length > 0 && (
        <p className="company-email-muted">Attachments in webmail · {message.attachments.map((item) => item.name).join(', ')}</p>
      )}
      {canReply && message.replyTo?.email && (
        <form className="company-email-reply" onSubmit={reply}>
          <label htmlFor="company-email-reply">Reply to {addressLabel(message.replyTo)}</label>
          <textarea id="company-email-reply" className="input" rows={4} maxLength={50000}
            value={replyText} onChange={(event) => setReplyText(event.target.value)} disabled={sending} required />
          {error && <p className="company-email-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary" disabled={sending || !replyText.trim()}>
            <Icon name="Send" /> {sending ? 'Sending…' : 'Send reply'}
          </button>
        </form>
      )}
    </>
  );
}

// The provider's own webmail, opened here.
//
// Reading mail through the CRM needs IMAP and sending needs SMTP, and this
// server's host blocks every outgoing mail port — so sending could not work
// from here whatever we wrote. Loading the provider's webmail instead moves
// the connection to the BROWSER, which talks to the mail host directly and
// never passes through our server. Sending works again, and no mailbox
// password is ever typed into the CRM or stored by it.
//
// Hostinger sets no framing restriction, so it loads in place. Titan answers
// X-Frame-Options: SAMEORIGIN and refuses to be framed by anyone, so it only
// gets a button — an empty box would just look broken.
const WEBMAIL = {
  hostinger: { url: 'https://mail.hostinger.com', name: 'Hostinger Mail', embeddable: true },
  titan: { url: 'https://app.titan.email', name: 'Titan Mail', embeddable: false },
};

function Webmail({ webmail }) {
  if (!webmail.embeddable) {
    return (
      <section className="card company-email-webmail-blocked">
        <h3>{webmail.name}</h3>
        <p>{webmail.name} does not allow itself to be opened inside another site, so it has to open in its own tab.</p>
        <a className="btn btn-primary btn-sm" href={webmail.url} target="_blank" rel="noreferrer">Open {webmail.name}</a>
      </section>
    );
  }
  return (
    <section className="company-email-webmail" aria-label={webmail.name}>
      <iframe src={webmail.url} title={webmail.name} className="company-email-frame" />
    </section>
  );
}

function MailboxSetup({ personal, canConnect, onChanged }) {
  const [email, setEmail] = useState(personal?.address || '');
  const [password, setPassword] = useState('');
  const [provider, setProvider] = useState(personal?.provider || 'hostinger');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await companyEmailApi.connect({ email, password, provider });
      setPassword('');
      await onChanged();
    } catch (failure) {
      setError(describeError(failure, 'Could not connect the work mailbox'));
    } finally { setBusy(false); }
  }

  async function disconnect() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await companyEmailApi.disconnect();
      await onChanged();
    } catch (failure) {
      setError(describeError(failure, 'Could not disconnect the work mailbox'));
    } finally { setBusy(false); }
  }

  return (
    <section className="card company-email-setup" aria-label="Your work mailbox">
      <h3>Your work mailbox</h3>
      {canConnect ? (
        <form onSubmit={save}>
          <label>Work email
            <input type="email" className="input" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required disabled={busy} />
          </label>
          <label>Email provider
            <select className="input" value={provider} onChange={(event) => setProvider(event.target.value)} disabled={busy}>
              <option value="hostinger">Hostinger Email</option><option value="titan">Titan Email</option>
            </select>
          </label>
          <label>Mailbox password
            <input type="password" className="input" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" maxLength={1024} required disabled={busy} />
          </label>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Working…' : personal ? 'Reconnect mailbox' : 'Connect my email'}</button>
        </form>
      ) : <p>Work mailbox setup is awaiting company configuration.</p>}
      {personal && <button type="button" className="btn btn-ghost btn-sm" onClick={disconnect} disabled={busy}>Disconnect my email</button>}
      {error && <p className="company-email-error" role="alert">{error}</p>}
    </section>
  );
}

export default function CompanyEmailPage() {
  const [status, setStatus] = useState(null);
  // Webmail first: it is the one that can send.
  const [view, setView] = useState('webmail');
  const [statusError, setStatusError] = useState('');
  const [folder, setFolder] = useState('inbox');
  const [offset, setOffset] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(null);
  const [listError, setListError] = useState('');
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState(null);
  const [messageError, setMessageError] = useState('');
  const [mailer, setMailer] = useState('');
  const [showSetup, setShowSetup] = useState(false);
  const accounts = status?.accounts || (status?.connected ? [{ address: status.address, canSend: status.canSend }] : []);
  const personal = accounts.find((account) => account.kind === 'personal');
  const account = accounts.find((item) => item.id === mailer) || accounts[0];
  const webmail = WEBMAIL[personal?.provider] || WEBMAIL.hostinger;
  const accountId = account?.id;
  const connected = !!account;

  useEffect(() => {
    let active = true;
    companyEmailApi.status().then((data) => {
      if (active) setStatus(data);
    }).catch((error) => {
      if (active) setStatusError(describeError(error, 'Could not load company email'));
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!connected) return;
    let active = true;
    companyEmailApi.messages(folder, offset, accountId).then((data) => {
      if (active) setPage(data);
    }).catch((error) => {
      if (active) setListError(describeError(error, 'Could not load messages'));
    });
    return () => { active = false; };
  }, [connected, folder, offset, refresh, accountId]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    companyEmailApi.message(selected.uid, selected.folder, selected.uidValidity, selected.accountId).then((data) => {
      if (active) setMessage(data);
    }).catch((error) => {
      if (active) setMessageError(describeError(error, 'Could not open message'));
    });
    return () => { active = false; };
  }, [selected]);

  function loadPage(nextFolder, nextOffset) {
    setFolder(nextFolder);
    setOffset(nextOffset);
    setPage(null);
    setListError('');
    setSelected(null);
    setMessage(null);
    setMessageError('');
    setRefresh((value) => value + 1);
  }

  function openMessage(uid) {
    if (selected?.uid === uid) return;
    setMessage(null);
    setMessageError('');
    setSelected({ uid, folder, uidValidity: page.uidValidity, accountId });
  }

  async function reloadAccounts() {
    const data = await companyEmailApi.status();
    setStatus(data);
    setMailer('');
    setShowSetup(false);
    loadPage('inbox', 0);
  }

  return (
    <div className="company-email">
      <header className="company-email-header">
        <div>
          <h2><Icon name="Mail" className="crm-icon-inline" /> Company Email</h2>
          {account?.address && <p className="company-email-muted">{account.address}</p>}
        </div>
        <div className="company-email-views">
          <button type="button" className={`btn btn-sm ${view === 'webmail' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={view === 'webmail'} onClick={() => setView('webmail')}>Webmail</button>
          <button type="button" className={`btn btn-sm ${view === 'crm' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={view === 'crm'} onClick={() => setView('crm')}>In CRM</button>
          {view === 'webmail' ? (
            // If signing in inside the frame ever misbehaves, the same mailbox
            // is one click away in a tab of its own.
            <a className="btn btn-ghost btn-sm" href={webmail.url} target="_blank" rel="noreferrer">Open in new tab</a>
          ) : connected && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => loadPage(folder, 0)} disabled={!page && !listError}>
              <Icon name="RefreshCw" /> Refresh
            </button>
          )}
        </div>
      </header>
      {view === 'webmail' && <Webmail webmail={webmail} />}
      {view === 'crm' && (<>
      {statusError && <p className="company-email-error" role="alert">{statusError}</p>}
      {!status && !statusError && <p role="status">Loading company email…</p>}
      {connected && (status.canConnect || personal) && (
        <button type="button" className="btn btn-ghost btn-sm" aria-expanded={showSetup} onClick={() => setShowSetup(!showSetup)}>
          {personal ? 'Manage my mailbox' : 'Add my work email'}
        </button>
      )}
      {status && (showSetup || !connected) && (
        <MailboxSetup key={personal?.id || 'new'} personal={personal} canConnect={status.canConnect} onChanged={reloadAccounts} />
      )}
      {accounts.length > 1 && (
        <label className="company-email-account">Mailbox
          <select className="input" value={accountId} onChange={(event) => {
            setMailer(event.target.value);
            loadPage('inbox', 0);
          }}>
            {accounts.map((item) => <option key={item.id} value={item.id}>{item.address}{item.kind === 'shared' ? ' (Shared)' : ''}</option>)}
          </select>
        </label>
      )}
      {connected && account && account.canSend === false && (
        // The mailbox opened but this server cannot reach its outgoing mail
        // ports, so replying is hidden. Say why, or the missing Reply button
        // reads as the mailbox being broken.
        <p className="company-email-readonly" role="status">
          Reading only — this server cannot reach {account.address.split('@').pop()}&rsquo;s outgoing mail service, so replies are turned off.
        </p>
      )}
      {connected && (
        <>
          <nav aria-label="Email folders" className="company-email-folders">
            {['inbox', 'sent'].map((item) => (
              <button type="button" key={item} className={`btn btn-sm ${item === folder ? 'btn-primary' : 'btn-ghost'}`}
                aria-pressed={item === folder} onClick={() => loadPage(item, 0)}>
                <Icon name={item === 'inbox' ? 'Inbox' : 'Send'} /> {item === 'inbox' ? 'Inbox' : 'Sent'}
              </button>
            ))}
          </nav>
          <div className="company-email-workspace">
            <section className="card company-email-list" aria-label="Messages">
              {listError && <p className="company-email-error" role="alert">{listError}</p>}
              {!page && !listError && <p role="status">Loading messages…</p>}
              {page?.messages.length === 0 && <p className="company-email-muted">No messages on this page.</p>}
              {page?.messages.map((item) => {
                const contact = folder === 'sent' ? item.to : item.from;
                return (
                  <button type="button" key={item.uid} className="company-email-row"
                    aria-pressed={item.uid === selected?.uid} onClick={() => openMessage(item.uid)}>
                    <span>{contact?.name || contact?.email || '—'}</span>
                    <strong>{item.subject}</strong>
                    {item.date && <time dateTime={item.date}>{new Date(item.date).toLocaleDateString()}</time>}
                  </button>
                );
              })}
              {page && (page.previousOffset != null || page.nextOffset != null) && (
                <footer className="company-email-pager">
                  <button type="button" className="btn btn-ghost btn-sm" disabled={page.previousOffset == null}
                    onClick={() => loadPage(folder, page.previousOffset)}>Newer</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={page.nextOffset == null}
                    onClick={() => loadPage(folder, page.nextOffset)}>Older</button>
                </footer>
              )}
            </section>
            <section className="card company-email-detail" aria-label="Open message">
              {!selected && <p className="company-email-muted">Select an email to read it.</p>}
              {selected && !message && !messageError && <p role="status">Opening message…</p>}
              {messageError && <p className="company-email-error" role="alert">{messageError}</p>}
              {message && <EmailMessage key={message.uid} message={message} canReply={folder === 'inbox' && account.canSend}
                uidValidity={selected.uidValidity} accountId={selected.accountId} />}
            </section>
          </div>
        </>
      )}
      </>)}
    </div>
  );
}

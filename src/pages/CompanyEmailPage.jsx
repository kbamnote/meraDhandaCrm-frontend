import { useEffect, useState } from 'react';
import Icon from '../components/common/Icon';
import { showToast } from '../components/common/toast';
import { companyEmailApi, describeError } from '../services/api';
import { useAuth } from '../context/AuthContext';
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
      <div className="company-email-message-heading"><span className="company-email-icon"><Icon name="Mail" size={20} /></span><h3>{message.subject || '(No subject)'}</h3></div>
      <dl className="company-email-envelope">
        <dt>From</dt><dd>{addressLabel(message.from)}</dd>
        <dt>To</dt><dd>{addressLabel(message.to)}</dd>
        {message.date && <><dt>Date</dt><dd>{new Date(message.date).toLocaleString()}</dd></>}
      </dl>
      <div className="company-email-body">{message.text || 'No readable text in this email.'}</div>
      {(message.attachments || []).length > 0 && (
        <p className="company-email-muted">Attachments in webmail · {message.attachments.map((item) => item.name).join(', ')}</p>
      )}
      {canReply && message.replyTo?.email && (
        <form className="company-email-reply" onSubmit={reply}>
          <label htmlFor="company-email-reply"><Icon name="CornerUpLeft" size={16} /> Reply to {addressLabel(message.replyTo)}</label>
          <textarea id="company-email-reply" className="input" rows={4} maxLength={50000}
            placeholder="Write your reply…" value={replyText} onChange={(event) => setReplyText(event.target.value)} disabled={sending} required />
          {error && <p className="company-email-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary" disabled={sending || !replyText.trim()}>
            <Icon name="Send" /> {sending ? 'Sending…' : 'Send reply'}
          </button>
        </form>
      )}
    </>
  );
}

function NewEmail({ account, onClose, onSent }) {
  const [draft, setDraft] = useState({ to: '', subject: '', text: '' });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const change = (field) => (event) => setDraft({ ...draft, [field]: event.target.value });

  async function send(event) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError('');
    try {
      const result = await companyEmailApi.send({ ...draft, accountId: account.id });
      showToast(result.sentCopySaved ? 'Email sent' : 'Email sent. The provider could not save a copy in Sent.', result.sentCopySaved ? 'success' : 'info');
      onSent();
    } catch (err) {
      setError(describeError(err, 'Could not send the email'));
      setSending(false);
    }
  }

  function cancel() {
    const written = Object.values(draft).some((value) => value.trim());
    if (!written || window.confirm('Discard this email?')) onClose();
  }

  return (
    <form className="card company-email-compose" aria-label="New email" onSubmit={send}>
      <h3>New email</h3>
      <p className="company-email-muted">From {account.address}</p>
      <label>To
        <input type="email" className="input" placeholder="name@example.com" value={draft.to} maxLength={254} disabled={sending} required autoFocus onChange={change('to')} />
      </label>
      <label>Subject
        <input className="input" value={draft.subject} maxLength={300} disabled={sending} required onChange={change('subject')} />
      </label>
      <label>Message
        <textarea className="input" rows={5} value={draft.text} maxLength={50000} disabled={sending} required onChange={change('text')} />
      </label>
      {error && <p className="company-email-error" role="alert">{error}</p>}
      <div className="company-email-compose-actions">
        <button type="button" className="btn btn-ghost" onClick={cancel} disabled={sending}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={sending || !Object.values(draft).every((value) => value.trim())}>
          <Icon name="Send" /> {sending ? 'Sending…' : 'Send email'}
        </button>
      </div>
    </form>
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
      <div className="company-email-setup-heading">
        <span className="company-email-icon"><Icon name="Mail" size={26} /></span>
        <h3>Your work mailbox</h3>
        <p>Connect your work email to read and reply from Mera Dhanda.</p>
      </div>
      {canConnect ? (
        <form onSubmit={save}>
          <label>Work email
            <input type="email" className="input" placeholder="you@company.com" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required disabled={busy} />
          </label>
          <label>Email provider
            <select className="input" value={provider} onChange={(event) => setProvider(event.target.value)} disabled={busy}>
              <option value="hostinger">Hostinger Email</option><option value="titan">Titan Email</option>
            </select>
          </label>
          <label>Mailbox password
            <input type="password" className="input" placeholder="Enter your mailbox password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" maxLength={1024} required disabled={busy} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}><Icon name="ArrowUpRight" size={17} />{busy ? 'Working…' : personal ? 'Reconnect mailbox' : 'Connect my email'}</button>
        </form>
      ) : <p>Your company administrator needs to enable mailbox connections on the email server before you can add your work email.</p>}
      {personal && <button type="button" className="btn btn-ghost btn-sm company-email-disconnect" onClick={disconnect} disabled={busy}>Disconnect my email</button>}
      {error && <p className="company-email-error" role="alert">{error}</p>}
    </section>
  );
}

export default function CompanyEmailPage() {
  const { profile } = useAuth();
  const [status, setStatus] = useState(null);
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
  const [composing, setComposing] = useState(false);
  const [statusRetry, setStatusRetry] = useState(0);
  const accounts = status?.accounts || (status?.connected ? [{ address: status.address, canSend: status.canSend }] : []);
  const personal = accounts.find((account) => account.kind === 'personal');
  const account = accounts.find((item) => item.id === mailer) || accounts[0];
  const accountId = account?.id;
  const connected = !!account;

  useEffect(() => {
    let active = true;
    setStatus(null);
    setStatusError('');
    setMailer('');
    setShowSetup(false);
    setComposing(false);
    companyEmailApi.status().then((data) => {
      if (active) setStatus(data);
    }).catch((error) => {
      if (active) setStatusError(describeError(error, 'Could not load company email'));
    });
    return () => { active = false; };
  }, [profile?.id, profile?.tenantId, statusRetry]);

  useEffect(() => {
    setPage(null);
    setListError('');
    setSelected(null);
    setMessage(null);
    setMessageError('');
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
          <p className="company-email-muted">{account?.address || 'Your work conversations, in one place.'}</p>
        </div>
        {connected && <div className="company-email-header-actions">
          {account.canSend && !composing && <button type="button" className="btn btn-primary btn-sm" onClick={() => setComposing(true)}>
            <Icon name="Pencil" /> New email
          </button>}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => loadPage(folder, 0)} disabled={!page && !listError}>
            <Icon name="RefreshCw" /> Refresh
          </button>
        </div>}
      </header>
      {statusError && <p className="company-email-error" role="alert">{statusError} <button className="btn btn-ghost btn-sm" onClick={() => setStatusRetry(value => value + 1)}>Retry</button></p>}
      {!status && !statusError && <p role="status">Loading company email…</p>}
      {connected && (status.canConnect || personal) && (
        <button type="button" className="btn btn-ghost btn-sm company-email-manage" aria-expanded={showSetup} onClick={() => setShowSetup(!showSetup)}>
          <Icon name="Settings" size={16} />{personal ? 'Manage my mailbox' : 'Add my work email'}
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
          Your inbox is connected. Sending is unavailable because the CRM server cannot reach {account.address.split('@').pop()}&rsquo;s outgoing mail service. Ask your administrator to check SMTP connectivity.
        </p>
      )}
      {connected && account.canSend && composing && (
        <NewEmail account={account} onClose={() => setComposing(false)}
          onSent={() => { setComposing(false); if (folder === 'sent') loadPage('sent', 0); }} />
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
              <div className="company-email-list-heading"><h3>{folder === 'inbox' ? 'Inbox' : 'Sent'}</h3>{page && <span>{page.messages.length} on this page</span>}</div>
              {listError && <p className="company-email-error" role="alert">{listError}</p>}
              {!page && !listError && <p role="status">Loading messages…</p>}
              {page?.messages.length === 0 && <div className="company-email-empty"><Icon name="Inbox" size={30} /><p>No messages on this page.</p></div>}
              {page?.messages.map((item) => {
                const contact = folder === 'sent' ? item.to : item.from;
                return (
                  <button type="button" key={item.uid} className="company-email-row"
                    aria-pressed={item.uid === selected?.uid} onClick={() => openMessage(item.uid)}>
                    <span className="company-email-avatar" aria-hidden="true">{(contact?.name || contact?.email || '?').trim().slice(0, 1).toUpperCase()}</span>
                    <span className="company-email-row-content"><span className="company-email-row-meta"><span>{contact?.name || contact?.email || '—'}</span>{item.date && <time dateTime={item.date}>{new Date(item.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time>}</span><strong>{item.subject || '(No subject)'}</strong></span>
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
              {!selected && <div className="company-email-empty company-email-empty-reader"><span className="company-email-icon"><Icon name="Mail" size={30} /></span><h3>Select a conversation</h3><p>Select an email to read it.</p></div>}
              {selected && !message && !messageError && <p role="status">Opening message…</p>}
              {messageError && <p className="company-email-error" role="alert">{messageError}</p>}
              {message && <EmailMessage key={message.uid} message={message} canReply={folder === 'inbox' && account.canSend}
                uidValidity={selected.uidValidity} accountId={selected.accountId} />}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

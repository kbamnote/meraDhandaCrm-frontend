import { useEffect, useState } from 'react';
import Icon from '../components/common/Icon';
import { showToast } from '../components/common/toast';
import { companyEmailApi, describeError } from '../services/api';
import './companyEmail.css';

function addressLabel(address) {
  if (!address?.email) return '—';
  return address.name ? `${address.name} <${address.email}>` : address.email;
}

function EmailMessage({ message, canReply, uidValidity }) {
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  async function reply(event) {
    event.preventDefault();
    if (sending || !replyText.trim()) return;
    setSending(true);
    setError('');
    try {
      const result = await companyEmailApi.reply(message.uid, { text: replyText, uidValidity });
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

export default function CompanyEmailPage() {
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
  const connected = status?.connected === true;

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
    companyEmailApi.messages(folder, offset).then((data) => {
      if (active) setPage(data);
    }).catch((error) => {
      if (active) setListError(describeError(error, 'Could not load messages'));
    });
    return () => { active = false; };
  }, [connected, folder, offset, refresh]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    companyEmailApi.message(selected.uid, selected.folder, selected.uidValidity).then((data) => {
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
    setSelected({ uid, folder, uidValidity: page.uidValidity });
  }

  return (
    <div className="company-email">
      <header className="company-email-header">
        <div>
          <h2><Icon name="Mail" className="crm-icon-inline" /> Company Email</h2>
          {status?.address && <p className="company-email-muted">{status.address}</p>}
        </div>
        {connected && (
          <button type="button" className="btn btn-ghost" onClick={() => loadPage(folder, 0)} disabled={!page && !listError}>
            <Icon name="RefreshCw" /> Refresh
          </button>
        )}
      </header>
      {statusError && <p className="company-email-error" role="alert">{statusError}</p>}
      {!status && !statusError && <p role="status">Loading company email…</p>}
      {status && !connected && <div className="card">Company email is not configured. Contact your CRM administrator.</div>}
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
              {message && <EmailMessage key={message.uid} message={message} canReply={folder === 'inbox' && status.canSend} uidValidity={selected.uidValidity} />}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

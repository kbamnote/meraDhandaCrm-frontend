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

/*
 * What this person has already loaded, kept while the CRM stays open so that
 * going back to a list or an email shows it at once. Memory only, and emptied
 * as soon as somebody else signs in on the same screen.
 */
const mail = { owner: '', pages: new Map(), messages: new Map() };
const keep = (store, key, value, most) => { store.delete(key); store.set(key, value); if (store.size > most) store.delete(store.keys().next().value); };
export function forgetMail(owner = '') { mail.owner = owner; mail.pages.clear(); mail.messages.clear(); }

function Avatar({ contact }) {
  return <span className="mail-avatar" aria-hidden="true">{(contact?.name || contact?.email || '?').trim().slice(0, 1).toUpperCase()}</span>;
}

/** Today by the clock, other days by date, as people expect of a mail list. */
function listTime(value) {
  const date = new Date(value), now = new Date();
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(date.getFullYear() !== now.getFullYear() && { year: '2-digit' }) });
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
      <h3 className="mail-subject">{message.subject || '(No subject)'}</h3>
      <div className="mail-sender">
        <Avatar contact={message.from} />
        <div><b>{message.from?.name || message.from?.email || '—'}</b>
          <span>{[message.from?.name && message.from.email, `to ${addressLabel(message.to)}`].filter(Boolean).join(' · ')}</span></div>
        {message.date && <time dateTime={message.date}>{new Date(message.date).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>}
      </div>
      <div className="company-email-body">{message.text || 'No readable text in this email.'}</div>
      {(message.attachments || []).length > 0 && (
        <div className="mail-attachments">
          {message.attachments.map((item, index) => <span key={`${item.name}-${index}`}><Icon name="Paperclip" size={14} /> {item.name}</span>)}
          <small>Open your webmail to download attachments.</small>
        </div>
      )}
      {canReply && message.replyTo?.email && (
        <form className="company-email-reply" onSubmit={reply}>
          <label htmlFor="company-email-reply"><Icon name="CornerUpLeft" size={16} /> Reply to {addressLabel(message.replyTo)}</label>
          <textarea id="company-email-reply" className="input" rows={3} maxLength={50000}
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
      <header><h3>New email</h3><button type="button" className="btn btn-ghost btn-xs" aria-label="Close new email" onClick={cancel} disabled={sending}><Icon name="X" size={16} /></button></header>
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
  const [labels, setLabels] = useState([]);
  const [labelsError, setLabelsError] = useState('');
  const [labelEditor, setLabelEditor] = useState(null);
  const [labelBusy, setLabelBusy] = useState(false);
  const [metadataBusy, setMetadataBusy] = useState(false);
  const [filterLabel, setFilterLabel] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const accounts = status?.accounts || (status?.connected ? [{ address: status.address, canSend: status.canSend }] : []);
  const personal = accounts.find((account) => account.kind === 'personal');
  const account = accounts.find((item) => item.id === mailer) || accounts[0];
  const accountId = account?.id;
  const connected = !!account;
  const [checking, setChecking] = useState(false);
  const owner = `${profile?.tenantId || ''}:${profile?.id || ''}`;
  if (mail.owner !== owner) forgetMail(owner);

  useEffect(() => {
    setLabels([]); setLabelsError(''); setLabelEditor(null); setFilterLabel(''); setStarredOnly(false); setSearch(''); setSearchText(''); setOffset(0);
    if (!connected) return;
    let active = true;
    companyEmailApi.labels(accountId).then(data => { if (active) setLabels(data.labels || []); }).catch(error => { if (active) setLabelsError(describeError(error, 'Could not load labels')); });
    return () => { active = false; };
  }, [connected, accountId]);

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
    const key = JSON.stringify([owner, accountId, folder, offset, search, filterLabel, starredOnly]);
    setPage((connected && mail.pages.get(key)) || null);
    setListError('');
    setSelected(null);
    setMessage(null);
    setMessageError('');
    if (!connected) return;
    let active = true;
    setChecking(true);
    companyEmailApi.messages(folder, offset, accountId, { q: search, labelId: filterLabel, starred: starredOnly || undefined }).then((data) => {
      if (!active) return;
      keep(mail.pages, key, data, 20);
      setPage(data);
    }).catch((error) => {
      if (active) setListError(describeError(error, 'Could not load messages'));
    }).finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [connected, folder, offset, refresh, accountId, search, filterLabel, starredOnly]);

  useEffect(() => {
    if (!selected) return;
    // An email never changes once it has arrived, so it is fetched once.
    const key = JSON.stringify([owner, selected.accountId, selected.folder, selected.uidValidity, selected.uid]);
    if (mail.messages.has(key)) { setMessage(mail.messages.get(key)); return; }
    let active = true;
    companyEmailApi.message(selected.uid, selected.folder, selected.uidValidity, selected.accountId).then((data) => {
      if (!active) return;
      keep(mail.messages, key, data, 50);
      setMessage(data);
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
  function closeMessage() { setSelected(null); setMessage(null); setMessageError(''); }

  async function reloadAccounts() {
    forgetMail(owner);
    const data = await companyEmailApi.status();
    setStatus(data);
    setMailer('');
    setShowSetup(false);
    loadPage('inbox', 0);
  }

  async function saveLabel(event) {
    event.preventDefault();
    if (labelBusy) return;
    setLabelBusy(true); setLabelsError('');
    try {
      const saved = await companyEmailApi.saveLabel(accountId, labelEditor);
      setLabels(previous => [...previous.filter(label => label.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));
      setLabelEditor(null);
    } catch (error) { setLabelsError(describeError(error, 'Could not save label')); }
    finally { setLabelBusy(false); }
  }
  async function removeLabel(label) {
    if (!window.confirm(`Delete label “${label.name}”? The emails will remain in your mailbox.`)) return;
    setLabelBusy(true); setLabelsError('');
    try {
      await companyEmailApi.deleteLabel(accountId, label.id);
      mail.pages.clear();
      setLabels(previous => previous.filter(item => item.id !== label.id));
      setPage(previous => previous && ({ ...previous, messages: previous.messages.map(item => ({ ...item, labelIds: (item.labelIds || []).filter(id => id !== label.id) })) }));
      if (filterLabel === label.id) { setFilterLabel(''); loadPage(folder, 0); }
    } catch (error) { setLabelsError(describeError(error, 'Could not delete label')); }
    finally { setLabelBusy(false); }
  }
  async function updateMetadata(item, patch) {
    if (metadataBusy || !page) return;
    setMetadataBusy(true);
    try {
      await companyEmailApi.messageMetadata({ accountId, folder, uid: item.uid, uidValidity: page.uidValidity, ...patch });
      mail.pages.clear();
      const updated = { ...item, ...patch };
      const removed = (starredOnly && !updated.starred) || (filterLabel && !(updated.labelIds || []).includes(filterLabel));
      setPage(previous => previous && ({ ...previous, messages: previous.messages.map(row => row.uid === item.uid ? updated : row).filter(row => !removed || row.uid !== item.uid) }));
      if (removed && selected?.uid === item.uid) { setSelected(null); setMessage(null); }
    } catch (error) { showToast(describeError(error, 'Could not update message'), 'error'); }
    finally { setMetadataBusy(false); }
  }
  const selectedItem = page?.messages?.find(item => item.uid === selected?.uid);
  const folderTitle = folder === 'sent' ? 'Sent' : 'Inbox';
  const viewTitle = filterLabel ? `${labels.find(label => label.id === filterLabel)?.name || 'Label'} · ${folderTitle}` : starredOnly ? `Starred · ${folderTitle}` : folderTitle;

  return (
    <div className="company-email">
      <header className="company-email-header">
        <h2><Icon name="Mail" className="crm-icon-inline" /> Company Email</h2>
        {connected && <div className="company-email-header-actions">
          {accounts.length > 1 ? (
            <select className="input" aria-label="Mailbox" value={accountId} disabled={labelBusy || metadataBusy} onChange={(event) => {
              setMailer(event.target.value);
              loadPage('inbox', 0);
            }}>
              {accounts.map((item) => <option key={item.id} value={item.id}>{item.address}{item.kind === 'shared' ? ' (Shared)' : ''}</option>)}
            </select>
          ) : <span className="company-email-muted">{account.address}</span>}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => loadPage(folder, 0)} disabled={!page && !listError}>
            <Icon name="RefreshCw" size={16} /> Refresh
          </button>
          {(status.canConnect || personal) && <button type="button" className="btn btn-ghost btn-sm" aria-expanded={showSetup} onClick={() => setShowSetup(!showSetup)}>
            <Icon name="Settings" size={16} /> {personal ? 'My mailbox' : 'Add my email'}
          </button>}
        </div>}
      </header>
      {statusError && <p className="company-email-error" role="alert">{statusError} <button className="btn btn-ghost btn-sm" onClick={() => setStatusRetry(value => value + 1)}>Retry</button></p>}
      {!status && !statusError && <p role="status">Loading company email…</p>}
      {status && (showSetup || !connected) && (
        <MailboxSetup key={personal?.id || 'new'} personal={personal} canConnect={status.canConnect} onChanged={reloadAccounts} />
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
      {labelsError && !labelEditor && <p className="company-email-error" role="alert">{labelsError}</p>}
      {labelEditor && <div className="mail-label-overlay"><form className="card mail-label-dialog" role="dialog" aria-modal="true" aria-label={labelEditor.id ? 'Edit email label' : 'Create email label'} onSubmit={saveLabel}>
        <h3>{labelEditor.id ? 'Edit label' : 'New label'}</h3>
        {labelsError && <p className="company-email-error" role="alert">{labelsError}</p>}
        <label>Label name<input className="input" autoFocus required maxLength={60} value={labelEditor.name} disabled={labelBusy} onChange={event => setLabelEditor(previous => ({ ...previous, name: event.target.value }))} /></label>
        <label>Label color<input type="color" value={labelEditor.color} disabled={labelBusy} onChange={event => setLabelEditor(previous => ({ ...previous, color: event.target.value }))} /></label>
        <div className="flex gap-2"><button type="button" className="btn" disabled={labelBusy} onClick={() => setLabelEditor(null)}>Cancel</button><button className="btn btn-primary" disabled={labelBusy || !labelEditor.name.trim()}>{labelBusy ? 'Saving…' : 'Save label'}</button></div>
      </form></div>}
      {connected && (
        <div className={`mail-app ${selected ? 'is-reading' : ''}`}>
          <aside className="mail-navigation" aria-label="Mailbox navigation">
            {account.canSend && <button type="button" className="btn btn-primary mail-compose-button" disabled={composing} onClick={() => setComposing(true)}><Icon name="Pencil" size={17} /> Compose</button>}
            <nav aria-label="Email folders">
              {['inbox', 'sent'].map((item) => (
                <button type="button" key={item} className="mail-nav-item" aria-pressed={item === folder && !filterLabel && !starredOnly}
                  onClick={() => { setFilterLabel(''); setStarredOnly(false); setSearch(''); setSearchText(''); loadPage(item, 0); }}>
                  <Icon name={item === 'inbox' ? 'Inbox' : 'Send'} size={17} /> {item === 'inbox' ? 'Inbox' : 'Sent'}
                </button>
              ))}
              <button type="button" className="mail-nav-item" aria-pressed={starredOnly} onClick={() => { setFilterLabel(''); setStarredOnly(true); loadPage(folder, 0); }}><Icon name="Star" size={17} /> Starred</button>
            </nav>
            <div className="mail-label-heading"><b>Labels</b><button type="button" className="btn btn-ghost btn-xs" aria-label="Create label" title="Create label" disabled={labelBusy} onClick={() => setLabelEditor({ name: '', color: '#3b82f6' })}><Icon name="Plus" size={16} /></button></div>
            {labels.map(label => <div className="mail-label-entry" key={label.id}>
              <button type="button" className="mail-nav-item" aria-pressed={filterLabel === label.id} onClick={() => { setFilterLabel(label.id); setStarredOnly(false); loadPage(folder, 0); }}><i className="mail-label-dot" style={{ background: label.color }} /><span>{label.name}</span></button>
              <button type="button" className="btn btn-ghost btn-xs" aria-label={`Edit label ${label.name}`} disabled={labelBusy} onClick={() => setLabelEditor({ ...label })}><Icon name="Pencil" size={13} /></button>
              <button type="button" className="btn btn-ghost btn-xs" aria-label={`Delete label ${label.name}`} disabled={labelBusy} onClick={() => removeLabel(label)}><Icon name="Trash2" size={13} /></button>
            </div>)}
          </aside>

          <section className="mail-list" aria-label="Messages">
            <form className="mail-search" role="search" onSubmit={event => { event.preventDefault(); setSearch(searchText.trim()); loadPage(folder, 0); }}>
              <Icon name="Search" size={17} />
              <input type="search" enterKeyHint="search" aria-label="Search email" placeholder={`Search ${folderTitle}`} maxLength={200} value={searchText} onChange={event => setSearchText(event.target.value)} />
              {search && <button className="btn btn-ghost btn-xs" aria-label="Clear email search" type="button" onClick={() => { setSearch(''); setSearchText(''); loadPage(folder, 0); }}><Icon name="X" size={15} /></button>}
            </form>
            <div className="mail-list-heading"><h3>{search ? `Results for “${search}”` : viewTitle}</h3>
              {(filterLabel || starredOnly) && <select className="input" aria-label="Folder for filtered mail" value={folder} onChange={event => loadPage(event.target.value, 0)}><option value="inbox">Inbox</option><option value="sent">Sent</option></select>}
              <span role={page && checking ? 'status' : undefined}>{page && checking ? 'Checking for new email…' : page?.total != null ? `${page.total} messages` : ''}</span></div>
            <div className="mail-rows">
              {listError && <p className="company-email-error" role="alert">{listError}</p>}
              {!page && !listError && <p role="status">Loading messages…</p>}
              {page?.messages.length === 0 && <div className="company-email-empty"><Icon name="Inbox" size={30} /><p>{search ? 'No email matches this search.' : 'No messages here.'}</p></div>}
              {page?.messages.map((item) => {
                const contact = folder === 'sent' ? item.to : item.from;
                // Opened here counts as read here; the mailbox itself is not changed.
                const unread = !item.seen && !mail.messages.has(JSON.stringify([owner, accountId, folder, page.uidValidity, item.uid]));
                const tags = (item.labelIds || []).map(id => labels.find(label => label.id === id)).filter(Boolean);
                return (
                  <div key={item.uid} className={`mail-row ${unread ? 'is-unread' : ''}`} data-selected={item.uid === selected?.uid}>
                    <button type="button" className="mail-open-message" aria-pressed={item.uid === selected?.uid} onClick={() => openMessage(item.uid)}>
                      <Avatar contact={contact} />
                      <span className="mail-row-text">
                        <span className="mail-row-top"><span>{contact?.name || contact?.email || '—'}</span>{item.date && <time dateTime={item.date}>{listTime(item.date)}</time>}</span>
                        <span className="mail-row-subject">{item.subject || '(No subject)'}</span>
                        {tags.length > 0 && <span className="mail-row-tags">{tags.map(label => <span key={label.id}><i className="mail-label-dot" style={{ background: label.color }} />{label.name}</span>)}</span>}
                      </span>
                    </button>
                    <button type="button" className="mail-star-button" disabled={metadataBusy} aria-label={`${item.starred ? 'Unstar' : 'Star'} email ${item.subject || '(No subject)'}`} aria-pressed={!!item.starred} onClick={() => updateMetadata(item, { starred: !item.starred })}><Icon name="Star" size={17} /></button>
                  </div>
                );
              })}
            </div>
            {page && (page.previousOffset != null || page.nextOffset != null) && (
              <footer className="company-email-pager">
                <button type="button" className="btn btn-ghost btn-sm" disabled={page.previousOffset == null}
                  onClick={() => loadPage(folder, page.previousOffset)}>Newer</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={page.nextOffset == null}
                  onClick={() => loadPage(folder, page.nextOffset)}>Older</button>
              </footer>
            )}
          </section>

          <section className="mail-reader" aria-label="Open message">
            {selectedItem && <div className="mail-message-actions"><button type="button" className="btn btn-ghost btn-sm mail-back" onClick={closeMessage}><Icon name="ArrowLeft" size={16} /> Back</button><details><summary className="btn btn-ghost btn-sm"><Icon name="Tag" size={15} /> Labels</summary><div className="mail-label-picker">{labels.length ? labels.map(label => <label key={label.id}><input type="checkbox" disabled={metadataBusy} checked={(selectedItem.labelIds || []).includes(label.id)} onChange={event => updateMetadata(selectedItem, { labelIds: event.target.checked ? [...(selectedItem.labelIds || []), label.id] : (selectedItem.labelIds || []).filter(id => id !== label.id) })} />{label.name}</label>) : <span>Create a label from the left menu first.</span>}</div></details></div>}
            {!selected && <div className="company-email-empty"><Icon name="Mail" size={34} /><p>Choose an email to read it here.</p></div>}
            {selected && !message && !messageError && <p role="status">Opening message…</p>}
            {messageError && <p className="company-email-error" role="alert">{messageError}</p>}
            {message && <EmailMessage key={message.uid} message={message} canReply={folder === 'inbox' && account.canSend}
              uidValidity={selected.uidValidity} accountId={selected.accountId} />}
          </section>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../components/common/Icon';
import { showToast } from '../components/common/toast';
import { describeError, officialWhatsAppApi } from '../services/api';
import { socket } from '../services/realtime';

const emptyPage = { threads: [], hasMore: false };
const stamp = (value) => new Date(value).toLocaleString();
const customer = (thread) => thread.contactName || `+${thread.phone}`;

function ThreadPanel({ data, status, assignees, refresh, offset, setOffset }) {
  const { thread, messages, hasMore } = data;
  const [assigneeId, setAssignee] = useState('');
  const [reason, setReason] = useState('');
  const [text, setText] = useState('');
  const [requestId, setRequestId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ownsThread = thread.assignedTo === status.userId;
  const withinReplyWindow = Date.now() - thread.lastInboundAt < 24 * 60 * 60 * 1000;

  async function assign(event) {
    event.preventDefault();
    const to = event.nativeEvent.submitter?.value === 'takeover' ? status.userId : assigneeId;
    if (!to || !reason.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await officialWhatsAppApi.assign(thread.id, { assigneeId: to, reason, version: thread.version });
      setAssignee('');
      setReason('');
      showToast(result.notified ? 'Assignment saved' : 'Assignment saved. A notification could not be delivered.', result.notified ? 'success' : 'info');
    } catch (err) {
      setError(describeError(err, 'Could not change assignment'));
    } finally {
      setBusy(false);
      refresh();
    }
  }

  async function reply(event) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    const id = requestId || crypto.randomUUID();
    setRequestId(id);
    setBusy(true);
    setError('');
    try {
      await officialWhatsAppApi.reply(thread.id, { text, requestId: id });
      setText('');
      setRequestId(null);
      setOffset(0);
      showToast('Reply sent', 'success');
    } catch (err) {
      setError(describeError(err, 'Could not send reply'));
    } finally {
      setBusy(false);
      refresh();
    }
  }

  return (
    <>
      <h3 style={{ margin: '0 0 4px', overflowWrap: 'anywhere' }}>{customer(thread)}</h3>
      <p className="text-sm" style={{ color: 'var(--text2)', margin: '0 0 12px' }}>
        +{thread.phone} · {thread.assigneeName || 'Unassigned'}
      </p>
      {error && <p className="text-sm" role="alert" style={{ color: 'var(--red)' }}>{error}</p>}
      <div className="flex gap-2" style={{ marginBottom: 8 }}>
        {offset > 0 && <button className="btn btn-ghost btn-xs" onClick={() => setOffset(Math.max(0, offset - 100))}>Newer messages</button>}
        {hasMore && <button className="btn btn-ghost btn-xs" onClick={() => setOffset(offset + 100)}>Older messages</button>}
      </div>
      <div role="region" aria-label="Messages" style={{ overflowY: 'auto', maxHeight: '45vh', marginBottom: 12 }}>
        {messages.map((message) => (
          <div key={message.id} style={{ padding: '8px 0', borderTop: '1px solid var(--border)' }}>
            <div className="text-sm" style={{ color: 'var(--text2)' }}>
              {message.direction === 'inbound' ? customer(thread) : message.byName || 'Company'} · {stamp(message.timestamp)}
              {message.status && message.status !== 'sent' && ` · ${message.status}`}
            </div>
            {message.kind !== 'text' && <span className="text-sm">{message.kind} attachment</span>}
            {message.text && <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.text}</div>}
          </div>
        ))}
      </div>
      {ownsThread && (withinReplyWindow ? (
        <form onSubmit={reply} style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
          <label htmlFor="official-wa-reply">Reply</label>
          <textarea className="input" id="official-wa-reply" rows={3} maxLength={4096}
            value={text} disabled={busy} onChange={(event) => { setText(event.target.value); setRequestId(null); }} />
          <button className="btn btn-primary btn-sm" type="submit" disabled={busy || !text.trim()} style={{ justifySelf: 'start' }}>
            <Icon name="Send" /> Send reply
          </button>
        </form>
      ) : <p className="text-sm">Reply window closed. A new customer message will reopen it.</p>)}

      {status.canManage && (
        <form onSubmit={assign} style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
          <label htmlFor="official-wa-reason">Handoff reason</label>
          <input className="input" id="official-wa-reason" value={reason} maxLength={500}
            onChange={(event) => setReason(event.target.value)} disabled={busy} required />
          <label htmlFor="official-wa-employee">Assign to</label>
          <select className="input" id="official-wa-employee" value={assigneeId}
            onChange={(event) => setAssignee(event.target.value)} disabled={busy}>
            <option value="">Choose employee</option>
            {assignees.filter((item) => item.id !== thread.assignedTo && item.id !== status.userId)
              .map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
            {!ownsThread && <button type="submit" value="takeover" className="btn btn-ghost btn-sm" disabled={busy || !reason.trim()}>Take over</button>}
            <button type="submit" value="transfer" className="btn btn-primary btn-sm"
              disabled={busy || !reason.trim() || !assigneeId}>{thread.assignedTo ? 'Transfer conversation' : 'Assign conversation'}</button>
          </div>
        </form>
      )}
      <h4 style={{ margin: '0 0 6px' }}>Activity history</h4>
      {thread.activity.length ? (
        <ol style={{ margin: 0, paddingLeft: 20 }}>
          {thread.activity.map((entry, index) => (
            <li key={`${entry.at}-${index}`} style={{ marginBottom: 6, overflowWrap: 'anywhere' }}>
              {stamp(entry.at)} · {entry.byName} {entry.type === 'takeover' ? 'took over' : 'assigned'}
              {entry.type !== 'takeover' && ` to ${entry.toName}`}. {entry.fromName && `Previous owner: ${entry.fromName}. `}{entry.reason}
            </li>
          ))}
        </ol>
      ) : <p className="text-sm">No handoffs yet.</p>}
    </>
  );
}

export default function OfficialWhatsAppPage() {
  const [params, setParams] = useSearchParams();
  const id = params.get('id');
  const [status, setStatus] = useState(null);
  const [assignees, setAssignees] = useState([]);
  const [page, setPage] = useState(emptyPage);
  const [pageOffset, setPageOffset] = useState(0);
  const [selection, setSelection] = useState(null);
  const [messagePage, setMessagePage] = useState({ id, offset: 0 });
  const messageOffset = messagePage.id === id ? messagePage.offset : 0;
  const [error, setError] = useState('');
  const [threadError, setThreadError] = useState(null);
  const [revision, setRevision] = useState(0);
  const connected = status?.connected;
  const refresh = () => setRevision((value) => value + 1);

  useEffect(() => {
    let active = true;
    officialWhatsAppApi.status().then((data) => {
      if (!active) return;
      setStatus(data);
      if (data.connected && data.canManage) {
        officialWhatsAppApi.assignees().then((users) => { if (active) setAssignees(users); })
          .catch((err) => { if (active) setError(describeError(err, 'Could not load employees')); });
      }
    }).catch((err) => { if (active) setError(describeError(err, 'Could not open the inbox')); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!connected) return undefined;
    const onChange = (event) => { if (event?.path === 'mpw/officialWhatsApp') refresh(); };
    socket.on('data:change', onChange);
    socket.on('connect', refresh);
    return () => {
      socket.off('data:change', onChange);
      socket.off('connect', refresh);
    };
  }, [connected]);

  useEffect(() => {
    if (!connected) return undefined;
    let active = true;
    officialWhatsAppApi.threads(pageOffset).then((rows) => {
      if (active) setPage(rows);
    }).catch((err) => {
      if (active) setError(describeError(err, 'Could not load conversations'));
    });
    return () => { active = false; };
  }, [connected, pageOffset, revision]);

  useEffect(() => {
    if (!connected || !id) return undefined;
    let active = true;
    officialWhatsAppApi.thread(id, messageOffset).then((data) => {
      if (!active) return;
      setThreadError(null);
      setSelection(data);
    }).catch((err) => {
      if (!active) return;
      setSelection(null);
      setThreadError({ id, text: describeError(err, 'Could not open conversation') });
    });
    return () => { active = false; };
  }, [connected, id, messageOffset, revision]);

  return (
    <div>
      <div className="flex items-center justify-between" style={{ marginBottom: 12, gap: 8 }}>
        <h2 className="crm-page-title" style={{ margin: 0 }}><Icon name="MessageSquare" className="crm-icon-inline" /> Official WhatsApp</h2>
        {connected && <button className="btn btn-ghost btn-sm" onClick={refresh}><Icon name="RefreshCw" /> Refresh</button>}
      </div>
      {error && <p role="alert" style={{ color: 'var(--red)' }}>{error}</p>}
      {!status && !error && <p role="status">Loading inbox…</p>}
      {status && !connected && (
        // Company Email can show Hostinger's webmail in place because Hostinger
        // permits it. WhatsApp Web answers X-Frame-Options: DENY, which forbids
        // EVERY site from framing it — the browser enforces that, so the same
        // trick cannot work here however it is written.
        //
        // The way to have WhatsApp inside the CRM is the inbox below, which
        // talks to Meta's Cloud API over ordinary HTTPS. Until that is
        // configured, open WhatsApp Web in its own tab.
        <section className="card whatsapp-unconfigured">
          <p>The official company WhatsApp inbox is not configured for this workspace.</p>
          <p className="whatsapp-muted">
            WhatsApp Web cannot be opened inside another site — WhatsApp blocks that for every site, so it has to open in its own tab.
          </p>
          <a className="btn btn-primary btn-sm" href="https://web.whatsapp.com" target="_blank" rel="noreferrer">
            Open WhatsApp Web
          </a>
        </section>
      )}
      {connected && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 12, alignItems: 'start' }}>
          <section className="card" aria-label="Conversations">
            {!page.threads.length && <p>No conversations on this page.</p>}
            {page.threads.map((thread) => (
              <button key={thread.id} type="button" onClick={() => setParams({ id: thread.id })}
                className="btn btn-ghost" aria-pressed={thread.id === id}
                style={{ display: 'block', width: '100%', textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                <strong>{customer(thread)}</strong>
                <span className="text-sm" style={{ display: 'block', color: 'var(--text2)' }}>{thread.assigneeName || 'Unassigned'}</span>
              </button>
            ))}
            {pageOffset > 0 && <button className="btn btn-ghost btn-xs" onClick={() => setPageOffset(pageOffset - 50)}>Previous</button>}
            {page.hasMore && <button className="btn btn-ghost btn-xs" onClick={() => setPageOffset(pageOffset + 50)}>Next</button>}
          </section>
          <section className="card" aria-label="Open conversation">
            {!id && <p>Select a conversation.</p>}
            {threadError?.id === id && <p role="alert">{threadError.text}</p>}
            {id && selection?.thread.id !== id && threadError?.id !== id && <p role="status">Loading conversation…</p>}
            {selection?.thread.id === id && <ThreadPanel key={id} data={selection} status={status} assignees={assignees}
              refresh={refresh} offset={messageOffset} setOffset={(offset) => setMessagePage({ id, offset })} />}
          </section>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/common/Icon';
import { isSectionHidden } from '../config/access';
import { useAuth } from '../context/AuthContext';
import { chatApi, companyEmailApi, officialWhatsAppApi } from '../services/api';
import { db, onValue, ref } from '../services/realtime';
import { chatsInUse } from '../utils/chatPeople';
import './communications.css';

const channels = [
  { path: '/chat', name: 'Internal Chat', icon: 'MessageSquare' },
  { path: '/official-whatsapp', name: 'Official WhatsApp', icon: 'Phone' },
  { path: '/company-email', name: 'Company Email', icon: 'Mail' },
];

const workLinks = [
  { path: '/whatsapp-web', name: 'WhatsApp Web', icon: 'Phone' },
  { path: '/daily-tasks', name: 'Daily Tasks', icon: 'ListChecks' },
  { path: '/accounting/parties', name: 'Parties', icon: 'Users' },
  { path: '/accounting/sales', name: 'Sales Invoices', icon: 'ReceiptText' },
];

/** The staff list, read once. */
const staffOnce = () => new Promise((resolve) => {
  const stop = onValue(ref(db, 'mpw/users'), (snap) => { resolve(snap.val() || {}); setTimeout(() => stop()); });
});

const loaders = {
  '/chat': async () => {
    const [rows, staff] = await Promise.all([chatApi.conversations(), staffOnce()]);
    const conversations = chatsInUse(rows, staff);
    return { unread: conversations.reduce((total, row) => total + (row.unread || 0), 0) };
  },
  '/official-whatsapp': async () => {
    const status = await officialWhatsAppApi.status();
    if (!status.connected) return status;
    const { threads } = await officialWhatsAppApi.threads(0);
    return { ...status, threads };
  },
  '/company-email': async () => {
    const status = await companyEmailApi.status();
    if (!status.connected) return status;
    const { messages } = await companyEmailApi.messages('inbox', 0);
    return { ...status, messages: messages.slice(0, 5) };
  },
};

function WhatsAppSummary({ data }) {
  const [assignedOnly, setAssignedOnly] = useState(false);
  const threads = assignedOnly ? data.threads.filter((thread) => thread.assignedTo === data.userId) : data.threads;

  return (
    <>
      {data.canManage && (
        <label className="communications-filter">
          <input type="checkbox" checked={assignedOnly} onChange={(event) => setAssignedOnly(event.target.checked)} />
          Assigned to me
        </label>
      )}
      <h3>Recent conversations</h3>
      {threads.length ? (
        <ul className="communications-list">
          {threads.slice(0, 5).map((thread) => (
            <li key={thread.id}>
              <Link to={`/official-whatsapp?id=${encodeURIComponent(thread.id)}`}>
                <strong>{thread.contactName || `+${thread.phone}`}</strong>
                <span>{thread.assigneeName || 'Unassigned'}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p>No recent conversations in this view.</p>}
    </>
  );
}

function ChannelSummary({ path, data }) {
  if (!data) return <p role="status">Loading overview…</p>;
  if (data.error) return <p>Could not load the overview. Use Refresh to try again.</p>;
  if (data.connected === false) return <p>This channel is awaiting company setup.</p>;

  if (path === '/chat') {
    return <p><strong className="communications-count">{data.unread}</strong> unread {data.unread === 1 ? 'message' : 'messages'}</p>;
  }

  if (path === '/official-whatsapp') return <WhatsAppSummary data={data} />;

  return (
    <>
      <h3>Recent inbox messages</h3>
      {data.messages.length ? (
        <ul className="communications-list">
          {data.messages.map((message) => (
            <li key={message.uid}>
              <strong>{message.subject || 'No subject'}</strong>
              <span>{message.from?.name || message.from?.email}</span>
            </li>
          ))}
        </ul>
      ) : <p>No inbox messages.</p>}
    </>
  );
}

export default function CommunicationsPage() {
  const { profile, tenant } = useAuth();
  const [revision, setRevision] = useState(0);
  const [overview, setOverview] = useState(null);
  const canSeeEmail = Boolean(profile && !isSectionHidden('/company-email', profile));
  const canSeeWhatsApp = Boolean(profile && !isSectionHidden('/official-whatsapp', profile));
  const accountId = profile?.id;
  const tenantId = tenant?.id;
  const overviewKey = JSON.stringify([accountId, tenantId, canSeeEmail, canSeeWhatsApp, revision]);

  useEffect(() => {
    if (!accountId) return;
    let current = true;
    const paths = ['/chat'];
    if (canSeeWhatsApp) paths.push('/official-whatsapp');
    if (canSeeEmail) paths.push('/company-email');

    for (const path of paths) {
      loaders[path]().catch(() => ({ error: true })).then((data) => {
        if (current) setOverview((previous) => ({
          key: overviewKey,
          channels: { ...(previous?.key === overviewKey ? previous.channels : {}), [path]: data },
        }));
      });
    }
    return () => { current = false; };
  }, [accountId, canSeeEmail, canSeeWhatsApp, overviewKey]);

  const data = overview?.key === overviewKey ? overview.channels : {};

  return (
    <div className="communications">
      <header className="communications-header">
        <h2>Communications</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevision((value) => value + 1)}>
          <Icon name="RefreshCw" /> Refresh
        </button>
      </header>
      <div className="communications-grid">
        {channels.filter(({ path }) => profile && !isSectionHidden(path, profile)).map(({ path, name, icon }) => (
          <section className="card communications-card" key={path} aria-label={name}>
            <h2><Icon name={icon} /> {name}</h2>
            <ChannelSummary path={path} data={data[path]} />
            <Link className="btn btn-primary btn-sm" to={path}>Open {name}</Link>
          </section>
        ))}
      </div>
      <nav className="communications-work" aria-label="Related work">
        {workLinks.filter(({ path }) => profile && !isSectionHidden(path, profile)).map(({ path, name, icon }) => (
          <Link className="btn btn-ghost btn-sm" to={path} key={path}><Icon name={icon} /> {name}</Link>
        ))}
      </nav>
    </div>
  );
}

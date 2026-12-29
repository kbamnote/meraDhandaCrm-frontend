import Icon from './Icon';
/**
 * "Send to chat" — put a quotation, bill or job card into a conversation.
 *
 * Lives here rather than in ChatPage because the button belongs on the
 * document screens: you share a quotation while you are looking at the
 * quotation, not by going to chat and hunting for it.
 *
 * Only the kind and the id are sent. The server loads the document and
 * builds the card, so nothing this component does can make a card claim
 * something the document does not say.
 */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { chatApi } from '../../services/api';
// Names come off the realtime users tree, the same place the chat screen
// reads them — there is no users REST endpoint.
import { ref, onValue, db } from '../../services/realtime';
import { chatsInUse } from '../../utils/chatPeople';
import { showToast } from './toast';

const label = (u) => (u && (u.name || u.email)) || 'Staff';

export function ShareToChatModal({ kind, id, title, onClose, onDone }) {
  const [convs, setConvs] = useState([]);
  const [groups, setGroups] = useState([]);
  const [users, setUsers] = useState({});
  const [picked, setPicked] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    Promise.all([
      chatApi.conversations().catch(() => []),
      chatApi.groups().catch(() => []),
    ]).then(([c, g]) => {
      if (!alive) return;
      setConvs(Array.isArray(c) ? c : []);
      setGroups(Array.isArray(g) ? g : []);
      setLoading(false);
    });
    const off = onValue(ref(db, 'mpw/users'), (snap) => { if (alive) setUsers(snap.val() || {}); });
    return () => { alive = false; off(); };
  }, []);

  // Groups you are in, plus people you already talk to — the places you
  // can actually send to, not the whole staff list.
  const targets = useMemo(() => {
    const out = [];
    groups.forEach((g) => out.push({ key: `g:${g.id}`, to: g.id, isGroup: true, name: `👥 ${g.name || 'Group'}` }));
    chatsInUse(convs, users).filter((c) => !c.isGroup && c.otherId)
      .forEach((c) => out.push({ key: `d:${c.otherId}`, to: c.otherId, isGroup: false, name: label(users[c.otherId]) }));
    return out;
  }, [convs, groups, users]);

  const toggle = (k) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : p.concat([k])));

  const send = async () => {
    if (!picked.length) return;
    setBusy(true);
    const chosen = targets.filter((x) => picked.includes(x.key));
    let ok = 0; const failed = [];
    // One call per conversation, so one refusal does not lose the rest.
    for (const t of chosen) {
      try {
        await chatApi.shareDoc({ to: t.to, isGroup: t.isGroup, kind, id, text: note || undefined });
        ok += 1;
      } catch (e) {
        failed.push(t.name);
      }
    }
    setBusy(false);
    if (ok && !failed.length) showToast(`Sent to ${ok}`, 'success');
    // Naming who it did not reach matters more than the count: the user
    // has to know which conversation to try again.
    else if (ok) showToast(`Sent to ${ok}; could not reach ${failed.join(', ')}`, 'error');
    else showToast(`Could not send to ${failed.join(', ')}`, 'error');
    if (ok) { if (onDone) onDone(); onClose(); }
  };

  return createPortal(
    <div
      data-testid="share-chat-modal"
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 420, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}><Icon name="MessageSquare" className="crm-icon-inline" /> Send to chat</h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>
        {title && (
          <div data-testid="share-what" style={{ fontSize: 12.5, color: 'var(--text2)', marginBottom: 10, padding: '6px 9px', background: 'var(--surface2)', borderRadius: 7 }}>
            {title}
          </div>
        )}
        {loading && <div style={{ fontSize: 13, color: 'var(--text3)' }}>Loading…</div>}
        {!loading && !targets.length && (
          <div data-testid="share-no-targets" style={{ fontSize: 13, color: 'var(--text3)' }}>
            No conversations yet. Start a chat first, then share from here.
          </div>
        )}
        {targets.map((t) => (
          <label key={t.key} data-testid="share-target"
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 4px', cursor: 'pointer', borderBottom: '1px solid var(--border)' }}>
            <input type="checkbox" checked={picked.includes(t.key)} onChange={() => toggle(t.key)} />
            <span style={{ fontSize: 13.5 }}>{t.name}</span>
          </label>
        ))}
        {!!targets.length && (
          <>
            <input
              data-testid="share-note" value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="Add a message (optional)"
              style={{ width: '100%', marginTop: 10, padding: '7px 9px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13 }}
            />
            <div className="flex justify-end" style={{ gap: 8, marginTop: 12 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
              <button type="button" className="btn btn-sm" data-testid="share-send"
                disabled={busy || !picked.length} onClick={send}>
                {busy ? 'Sending…' : `Send${picked.length ? ` (${picked.length})` : ''}`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** The button itself, for a document screen or a row. */
export default function ShareToChat({ kind, id, title, compact }) {
  const [open, setOpen] = useState(false);
  if (!kind || !id) return null;
  return (
    <>
      <button type="button" className={`btn btn-ghost ${compact ? 'btn-xs' : 'btn-sm'}`}
        data-testid="share-to-chat"
        title="Send this to a chat"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
       <Icon name="MessageSquare" />  Send to chat
      </button>
      {open && (
        <ShareToChatModal kind={kind} id={id} title={title} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

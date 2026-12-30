/**
 * Docked bottom-right floating Chat widget — available on every page except
 * /chat itself. Matches a sleek compact "Messages" drawer with:
 * - Unread count badge on the collapsed bar & Chats tab
 * - Search + Chats / People pill tabs
 * - Real profile pictures (click any avatar to open UserProfileModal)
 * - Active thread view with send, inline message edit, and delete
 * - Drag the header to move it; double-click the header to dock it again
 * - One-click expand to full-screen /chat (preserving the open thread)
 */
import Icon from '../common/Icon';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ref, onValue, db, socket } from '../../services/realtime';
import { chatApi, uploadApi } from '../../services/api';
import { pastedFiles } from '../../utils/pastedFiles';
import { chatsInUse, isInactive } from '../../utils/chatPeople';
import { ringForNewChats } from '../../utils/sounds';
import { useAuth } from '../../context/AuthContext';
import { isSectionHidden } from '../../config/access';
import { useT } from '../../i18n/LanguageContext';
import useDragPosition from '../../hooks/useDragPosition';
import { TASK_EXTRA_TEXT } from '../tasks/extraText';
import { showToast } from '../common/toast';
import VoiceRecorder, { VoiceBubble } from '../common/VoiceRecorder';
import LinkedText from '../common/LinkedText';
import { LocationBubble, MediaActions, ShareLocation, VideoBubble, isVideoMedia } from '../common/ChatExtras';
import { CameraCaptureModal, ChatAvatar, ForwardModal, UserProfileModal, downloadMedia } from '../../pages/ChatPage';
import { forgetChat, lastChat, rememberChat, useChatScroll } from '../../utils/lastChat';
import { CHAT_WIDGET_RESTORE, dismissWidget, widgetDismissed } from '../../utils/chatWidgetVisibility';

const MAX_CHAT_BATCH = 10;
const dmId = (a, b) => [a, b].sort().join('_');
const userLabel = (u) => (u?.name || u?.phone || u?.email || u?.id || 'User');
const isImageMedia = (media) => (
  String(media?.type || '').startsWith('image/')
  || /\.(png|jpe?g|gif|webp|bmp)(\?|$)/i.test(String(media?.url || media?.name || ''))
);
const hhmm = (ts) => (ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
const shortDate = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  if (d.toDateString() === new Date().toDateString()) return hhmm(ts);
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

function previewOf(conv, me, usersMap) {
  const m = conv.lastMessage;
  if (!m) return '';
  const who = m.from === me ? 'You: ' : (conv.isGroup ? `${userLabel(usersMap[m.from])}: ` : '');
  if (m.deleted) return `${who}This message was deleted`;
  if (m.text) return `${who}${m.text}`;
  return `${who}📎 Attachment`;
}

export default function ChatWidget() {
  const { profile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const me = profile?.id;
  const [dismissed, setDismissed] = useState(() => widgetDismissed(me));
  useEffect(() => { setDismissed(widgetDismissed(me)); const restore = event => { if (!event.detail?.userId || event.detail.userId === me) setDismissed(false); }; window.addEventListener(CHAT_WIDGET_RESTORE, restore); return () => window.removeEventListener(CHAT_WIDGET_RESTORE, restore); }, [me]);

  // Closed by hand it still listens, so a new message is heard; /chat listens for itself.
  const away = !profile || isSectionHidden('/chat', profile) || location.pathname === '/chat';
  const hidden = dismissed || away;

  const [open, setOpen] = useState(false);
  const extra = useT(TASK_EXTRA_TEXT);
  const drag = useDragPosition('chat-widget-place', { right: 20, bottom: 0 }, `${open}${hidden}`);
  const [tab, setTab] = useState('chats'); // 'chats' | 'people'
  const [search, setSearch] = useState('');
  const [usersMap, setUsersMap] = useState({});
  const [allConvs, setConvs] = useState([]);
  const [groups, setGroups] = useState([]);
  const [active, setActive] = useState(null); // { type, id, convId, name }
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(null);
  const [sending, setSending] = useState(false);
  const [sendProgress, setSendProgress] = useState('');
  const [pendingFiles, setPendingFiles] = useState([]); // [{ id, file, url, isImg }]
  const [cameraOpen, setCameraOpen] = useState(false);
  const [profileUser, setProfileUser] = useState(null);
  const [forwarding, setForwarding] = useState(null);
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const openThreadRef = useRef(null);
  const pendingRef = useRef(pendingFiles);
  pendingRef.current = pendingFiles;

  useEffect(() => () => {
    pendingRef.current.forEach((item) => { if (item.url) URL.revokeObjectURL(item.url); });
  }, []);

  const clearPending = () => {
    setPendingFiles((prev) => {
      prev.forEach((item) => { if (item.url) URL.revokeObjectURL(item.url); });
      return [];
    });
  };

  const removePending = (id) => {
    setPendingFiles((prev) => {
      const hit = prev.find((x) => x.id === id);
      if (hit?.url) URL.revokeObjectURL(hit.url);
      return prev.filter((x) => x.id !== id);
    });
  };

  useEffect(() => {
    if (hidden) return undefined;
    const unsub = onValue(ref(db, 'mpw/users'), (snap) => setUsersMap(snap.val() || {}));
    return () => unsub();
  }, [hidden]);

  const mergedUsers = useMemo(() => {
    if (!me || !profile) return usersMap;
    return { ...usersMap, [me]: { ...(usersMap[me] || {}), ...profile, id: me } };
  }, [usersMap, me, profile]);

  const convs = useMemo(() => chatsInUse(allConvs, usersMap), [allConvs, usersMap]);
  // Somebody made inactive while their chat is open, or who was the last one open.
  const activeGone = active?.type === 'dm' && isInactive(usersMap[active.id]);
  useEffect(() => { if (activeGone) { forgetChat(me); setActive(null); } }, [activeGone, me]);

  const loadConvs = () => chatApi.conversations().then((c) => { setConvs(Array.isArray(c) ? c : []); ringForNewChats(c, me); }).catch(() => {});
  const loadGroups = () => chatApi.groups().then((g) => setGroups(Array.isArray(g) ? g : [])).catch(() => {});

  useEffect(() => {
    if (away) return undefined;
    const refresh = () => { loadConvs(); loadGroups(); };
    refresh();
    const onChange = (msg) => {
      const p = String(msg?.path || '');
      if (p.includes('chat/conversations') || p.includes('chat/messages')) loadConvs();
      if (p.includes('chat/groups')) { loadGroups(); loadConvs(); }
    };
    socket.on('data:change', onChange);
    socket.on('connect', refresh);
    return () => {
      socket.off('data:change', onChange);
      socket.off('connect', refresh);
    };
  }, [away, me]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadMessages = async (convId) => {
    const token = openThreadRef.current;
    if (token?.convId !== convId) return;
    try {
      const rows = await chatApi.messages(convId);
      if (openThreadRef.current !== token) return;
      setMessages(Array.isArray(rows) ? rows : []);
      chatApi.markRead(convId).then(loadConvs).catch(() => {});
    } catch {
      if (openThreadRef.current === token) setMessages([]);
    }
  };

  useEffect(() => {
    if (hidden || !open || !active) {
      openThreadRef.current = null;
      return undefined;
    }
    const { convId } = active;
    openThreadRef.current = { convId };
    setMessages([]);
    setEditing(null);
    setText('');
    clearPending();
    setCameraOpen(false);
    loadMessages(convId);
    const onChange = (msg) => {
      if (msg?.path === `mpw/chat/messages/${convId}`) loadMessages(convId);
    };
    socket.on('data:change', onChange);
    return () => {
      openThreadRef.current = null;
      socket.off('data:change', onChange);
    };
  }, [hidden, open, active?.convId]); // eslint-disable-line react-hooks/exhaustive-deps

  useChatScroll({ me, convId: open ? active?.convId : null, messages, endRef });
  useEffect(() => { if (active?.convId && lastChat(me)?.convId !== active.convId) rememberChat(me, active.convId); }, [me, active?.convId]);

  const unreadTotal = useMemo(() => convs.reduce((s, c) => s + (c.unread || 0), 0), [convs]);

  const people = useMemo(
    () => Object.entries(mergedUsers)
      .map(([id, u]) => ({ ...u, id }))
      .filter((u) => u.id !== me && u.role !== 'pending' && !isInactive(u)),
    [mergedUsers, me],
  );

  const q = search.trim().toLowerCase();
  const nameOf = (c) => (c.isGroup ? (c.name || 'Group') : userLabel(mergedUsers[c.otherId]));
  const shownConvs = convs
    .filter((c) => c.lastMessage || c.isGroup)
    .filter((c) => !q || nameOf(c).toLowerCase().includes(q) || previewOf(c, me, mergedUsers).toLowerCase().includes(q));
  const shownPeople = people.filter((u) => !q || userLabel(u).toLowerCase().includes(q));

  const openConv = (c) => setActive(
    c.isGroup
      ? { type: 'group', id: c.groupId, convId: c.convId, name: c.name }
      : { type: 'dm', id: c.otherId, convId: c.convId, name: userLabel(mergedUsers[c.otherId]) },
  );
  const openDm = (u) => setActive({ type: 'dm', id: u.id, convId: dmId(me, u.id), name: userLabel(u) });

  // Opens on the conversation it was closed on, whether that was here or on
  // the full chat page.
  const reopened = useRef(false);
  useEffect(() => {
    if (!open || hidden) { reopened.current = false; return; }
    if (reopened.current || !convs.length) return;
    reopened.current = true;
    const saved = lastChat(me)?.convId;
    const hit = saved !== active?.convId && convs.find((c) => c.convId === saved);
    if (hit) openConv(hit);
  }, [open, hidden, me, convs]); // eslint-disable-line react-hooks/exhaustive-deps

  const openProfile = (userOrId) => {
    if (!userOrId) return;
    if (typeof userOrId === 'string') {
      const u = mergedUsers[userOrId];
      if (u) setProfileUser({ ...u, id: userOrId });
    } else {
      setProfileUser(userOrId);
    }
  };

  const expandFullScreen = () => {
    const convParam = active?.convId ? `?conv=${encodeURIComponent(active.convId)}` : '';
    setOpen(false);
    navigate(`/chat${convParam}`);
  };

  const startEdit = (m) => {
    setEditing(m);
    setText(m.text || '');
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const cancelEdit = () => {
    setEditing(null);
    setText('');
  };

  const attach = (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    stage(files);
  };

  const paste = (e) => {
    const files = editing ? [] : pastedFiles(e);
    if (!files.length) return;
    e.preventDefault();
    stage(files);
  };

  const stage = (files) => {
    if (!files.length) return;
    setPendingFiles((prev) => {
      const room = MAX_CHAT_BATCH - prev.length;
      if (room <= 0) {
        showToast(`Maximum ${MAX_CHAT_BATCH} files at a time`, 'error');
        return prev;
      }
      const added = files.slice(0, room).map((file) => {
        const isImg = String(file.type || '').startsWith('image/');
        return {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file,
          isImg,
          url: isImg ? URL.createObjectURL(file) : '',
        };
      });
      if (files.length > room) {
        showToast(`Added first ${room} files (max ${MAX_CHAT_BATCH} at once)`, 'info');
      }
      return [...prev, ...added];
    });
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  // Sent to the chat it was started in, even if another is opened meanwhile.
  const sendTo = async (thread, body) => {
    const saved = await chatApi.send({ to: thread.id, isGroup: thread.type === 'group', ...body });
    if (saved?.id && openThreadRef.current?.convId === thread.convId) {
      setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
    }
    loadConvs();
  };

  const sendCameraFile = async (file) => {
    if (!active) return;
    const r = await uploadApi.upload(file);
    const caption = text.trim();
    await sendTo(active, { text: caption || null, media: { url: r.url, type: r.type || file.type, name: file.name, size: file.size } });
    if (caption) setText('');
  };

  const sendVoice = async (blob, seconds) => {
    setSending(true);
    try {
      const file = new File([blob], `voice-${Date.now()}.webm`, { type: blob.type || 'audio/webm' });
      const r = await uploadApi.upload(file);
      await sendTo(active, { text: null, media: { url: r.url, type: r.type || file.type, name: file.name, size: file.size, voice: true, seconds } });
    } catch (e) {
      showToast(e?.response?.data?.error || 'Could not send message', 'error');
    } finally { setSending(false); }
  };

  const sendLocation = async (location) => {
    try { await sendTo(active, { location }); }
    catch (e) { showToast(e?.response?.data?.error || 'Could not send message', 'error'); throw e; }
  };

  const submit = async () => {
    const v = text.trim();
    if ((!v && !pendingFiles.length) || !active || sending) return;
    setSending(true);
    try {
      if (editing) {
        if (!v) return;
        const saved = await chatApi.editMessage(editing.id, v);
        setMessages((prev) => prev.map((m) => (m.id === editing.id ? { ...m, text: saved?.text ?? v, editedAt: saved?.editedAt || Date.now() } : m)));
        cancelEdit();
        loadConvs();
      } else if (pendingFiles.length > 0) {
        const batch = [...pendingFiles];
        const total = batch.length;
        const sentIds = new Set();
        try {
          for (let i = 0; i < total; i++) {
            const item = batch[i];
            setSendProgress(total > 1 ? `Sending ${i + 1}/${total}…` : 'Sending…');
            const r = await uploadApi.upload(item.file);
            const saved = await chatApi.send({
              to: active.id,
              isGroup: active.type === 'group',
              text: i === 0 && v ? v : null,
              media: { url: r.url, type: r.type || item.file.type, name: item.file.name, size: item.file.size },
            });
            if (saved?.id) setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
            sentIds.add(item.id);
          }
          clearPending();
          setText('');
          loadConvs();
        } catch (err) {
          if (sentIds.size > 0) {
            setPendingFiles((prev) => {
              prev.forEach((item) => { if (sentIds.has(item.id) && item.url) URL.revokeObjectURL(item.url); });
              return prev.filter((item) => !sentIds.has(item.id));
            });
            loadConvs();
          }
          throw err;
        }
      } else {
        const saved = await chatApi.send({ to: active.id, isGroup: active.type === 'group', text: v });
        if (saved?.id) setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
        setText('');
        loadConvs();
      }
    } catch (e) {
      showToast(e?.response?.data?.error || 'Could not send message', 'error');
    } finally {
      setSendProgress('');
      setSending(false);
    }
  };

  if (hidden) return null;

  const activeGroup = active?.type === 'group' ? groups.find((g) => g.id === active.id) : null;

  return (
    <>
      <div
        ref={drag.ref}
        className="no-print chat-ui"
        data-testid="chat-widget"
        style={{
          position: 'fixed',
          ...drag.style,
          zIndex: 900,
          width: open ? 340 : 270,
          maxWidth: 'calc(100vw - 24px)',
          borderRadius: drag.moved ? 10 : '10px 10px 0 0',
          overflow: 'hidden',
          boxShadow: '0 8px 30px rgba(0,0,0,0.22)',
          borderStyle: 'solid',
          borderColor: 'rgba(17,24,39,0.2)',
          borderTopWidth: 1,
          borderLeftWidth: 1,
          borderRightWidth: 1,
          borderBottomWidth: drag.moved ? 1 : 0,
          background: 'var(--surface)',
          display: 'flex',
          flexDirection: 'column',
          height: open ? 480 : 'auto',
          maxHeight: 'calc(100vh - 80px)',
        }}
      >
        {/* Dark header bar matching Freelancer-style side drawer */}
        <div
          onClick={() => { if (!open) setOpen(true); }}
          {...drag.header}
          onDoubleClick={(e) => { if (!e.target.closest('button')) drag.reset(); }}
          title={extra('dragHint')}
          data-testid="chat-widget-header"
          style={{
            touchAction: 'none',
            userSelect: 'none',
            background: 'var(--sidebar-bg)',
            color: '#fff',
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            cursor: open ? 'move' : 'pointer',
            flexShrink: 0,
          }}
        >
          {open && active ? (
            <>
              <button
                type="button"
                onClick={() => { forgetChat(me); setActive(null); cancelEdit(); }}
                aria-label="Back to chats"
                style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', padding: '2px 4px', fontSize: 15, lineHeight: 1 }}
              >
                ←
              </button>
              <ChatAvatar
                src={active.type === 'group' ? activeGroup?.photo : mergedUsers[active.id]?.avatar}
                name={active.name}
                isGroup={active.type === 'group'}
                size={24}
                onClick={() => { if (active.type === 'dm') openProfile(active.id); }}
              />
              <span
                style={{
                  flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 600,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  cursor: active.type === 'dm' ? 'pointer' : 'default',
                }}
                onClick={() => { if (active.type === 'dm') openProfile(active.id); }}
              >
                {active.name}
              </span>
            </>
          ) : (
            <div
              onClick={() => setOpen((v) => !v)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, cursor: 'pointer' }}
            >
              <span style={{ fontSize: 14, fontWeight: 600 }}>Messages</span>
              {unreadTotal > 0 && (
                <span style={{
                  background: 'var(--blue)', color: '#fff', fontSize: 10.5, fontWeight: 700,
                  borderRadius: 10, padding: '1px 7px', lineHeight: 1.4,
                }}>
                  {unreadTotal > 99 ? '99+' : unreadTotal}
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); expandFullScreen(); }}
            title="Open full screen chat"
            aria-label="Open full screen chat"
            data-testid="chat-widget-fullscreen"
            style={{ background: 'none', border: 'none', color: 'var(--sidebar-text)', cursor: 'pointer', padding: 4, display: 'inline-flex', alignItems: 'center' }}
          >
            <Icon name="Maximize2" size={14} />
          </button>
          <button type="button" data-testid="chat-widget-close" aria-label="Remove floating chat panel" title="Remove panel. Use the top Chat button to restore it." onClick={event => { event.stopPropagation(); dismissWidget(me); setDismissed(true); setOpen(false); }} style={{ background: 'none', border: 'none', color: 'var(--sidebar-text)', cursor: 'pointer', padding: 4, display: 'inline-flex' }}><Icon name="X" size={16} /></button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
            title={open ? 'Minimize chat' : 'Open chat'}
            aria-label={open ? 'Minimize chat' : 'Open chat'}
            style={{ background: 'none', border: 'none', color: 'var(--sidebar-text)', cursor: 'pointer', padding: 4, display: 'inline-flex', alignItems: 'center' }}
          >
            <Icon name={open ? 'ChevronDown' : 'ChevronUp'} size={16} />
          </button>
        </div>

        {/* Drawer Body */}
        {open && !active && (
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <div style={{ padding: '10px 12px 8px', borderBottom: '1px solid var(--border)' }}>
              <input
                className="input"
                placeholder="Search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ borderRadius: 20, padding: '6px 12px', fontSize: 13, margin: 0 }}
              />
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => setTab('chats')}
                  style={{
                    borderRadius: 16,
                    padding: '4px 12px',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: '1px solid var(--border)',
                    background: tab === 'chats' ? 'var(--surface2)' : 'transparent',
                    color: 'var(--text)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <span>Chats</span>
                  {unreadTotal > 0 && (
                    <span style={{ background: 'var(--blue)', color: '#fff', fontSize: 10, fontWeight: 700, borderRadius: 10, padding: '0 5px' }}>
                      {unreadTotal > 99 ? '99+' : unreadTotal}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('people')}
                  style={{
                    borderRadius: 16,
                    padding: '4px 12px',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: '1px solid var(--border)',
                    background: tab === 'people' ? 'var(--surface2)' : 'transparent',
                    color: 'var(--text)',
                  }}
                >
                  People
                </button>
              </div>
            </div>

            <div style={{ overflowY: 'auto', flex: 1 }}>
              {tab === 'chats' ? (
                shownConvs.length ? shownConvs.map((c) => {
                  const other = !c.isGroup ? mergedUsers[c.otherId] : null;
                  const grp = c.isGroup ? groups.find((g) => g.id === c.groupId) : null;
                  const nm = nameOf(c);
                  return (
                    <div
                      key={c.convId}
                      onClick={() => openConv(c)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '9px 12px',
                        borderBottom: '1px solid var(--border)',
                        cursor: 'pointer',
                      }}
                    >
                      <ChatAvatar
                        src={c.isGroup ? grp?.photo : other?.avatar}
                        name={nm}
                        isGroup={c.isGroup}
                        size={38}
                        onClick={!c.isGroup && c.otherId ? () => openProfile(c.otherId) : undefined}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                          <span style={{ fontSize: 13, fontWeight: c.unread > 0 ? 700 : 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {nm}
                          </span>
                          <span style={{ fontSize: 10.5, color: 'var(--text3)', flexShrink: 0 }}>{shortDate(c.lastAt)}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center', marginTop: 1 }}>
                          <span style={{ fontSize: 12, color: c.unread > 0 ? 'var(--text2)' : 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {previewOf(c, me, mergedUsers)}
                          </span>
                          {c.unread > 0 && (
                            <span style={{
                              background: 'var(--blue)', color: '#fff', fontSize: 10, fontWeight: 700,
                              minWidth: 18, textAlign: 'center', borderRadius: 9, padding: '1px 5px', flexShrink: 0,
                            }}>
                              {c.unread > 99 ? '99+' : c.unread}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }) : (
                  <div style={{ padding: 24, textAlign: 'center', color: 'var(--text3)', fontSize: 12.5 }}>
                    No conversations yet.
                  </div>
                )
              ) : (
                shownPeople.map((u) => (
                  <div
                    key={u.id}
                    onClick={() => openDm(u)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '9px 12px',
                      borderBottom: '1px solid var(--border)',
                      cursor: 'pointer',
                    }}
                  >
                    <ChatAvatar src={u.avatar} name={userLabel(u)} size={36} onClick={() => openProfile(u.id)} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {userLabel(u)}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text3)', textTransform: 'capitalize' }}>{u.customRole || u.role || ''}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Active thread view inside widget */}
        {open && active && (
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <div style={{ flex: 1, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {!messages.length && (
                <div style={{ margin: 'auto', color: 'var(--text3)', fontSize: 12.5 }}>No messages yet. Say hello!</div>
              )}
              {messages.map((m) => {
                const mine = m.from === me;
                const sender = mergedUsers[m.from];
                return (
                  <div
                    key={m.id}
                    data-message-id={m.id}
                    style={{
                      alignSelf: mine ? 'flex-end' : 'flex-start',
                      maxWidth: '86%',
                      display: 'flex',
                      flexDirection: mine ? 'row-reverse' : 'row',
                      alignItems: 'flex-end',
                      gap: 6,
                    }}
                  >
                    <ChatAvatar src={sender?.avatar} name={userLabel(sender)} size={22} onClick={() => openProfile(m.from)} />
                    <div style={{ minWidth: 0 }}>
                      {!m.deleted && m.media && isImageMedia(m.media) ? (
                        <div>
                          <a href={m.media.url} target="_blank" rel="noreferrer" data-type={m.media.type} data-name={m.media.name}>
                            <img
                              src={m.media.url}
                              alt={m.media.name || 'image'}
                              style={{
                                maxWidth: 200,
                                maxHeight: 200,
                                width: 'auto',
                                height: 'auto',
                                objectFit: 'contain',
                                borderRadius: 10,
                                display: 'block',
                              }}
                            />
                          </a>
                          <MediaActions media={m.media} onDownload={downloadMedia} onForward={() => setForwarding(m)} />
                          {m.text && (
                            <div style={{
                              marginTop: 4,
                              background: mine ? 'var(--blue, #C05621)' : 'var(--surface2)',
                              color: mine ? '#fff' : 'var(--text)',
                              padding: '5px 9px',
                              borderRadius: 10,
                              fontSize: 12.5,
                              lineHeight: 1.35,
                              wordBreak: 'break-word',
                              whiteSpace: 'pre-wrap',
                            }}>
                              <LinkedText text={m.text} />
                            </div>
                          )}
                        </div>
                      ) : (
                        <div style={{
                          background: m.deleted ? 'transparent' : (mine ? 'var(--blue, #C05621)' : 'var(--surface2)'),
                          border: m.deleted ? '1px dashed var(--border)' : 'none',
                          color: m.deleted ? 'var(--text3)' : (mine ? '#fff' : 'var(--text)'),
                          padding: '6px 10px',
                          borderRadius: 12,
                          fontSize: 12.5,
                          lineHeight: 1.35,
                          wordBreak: 'break-word',
                          whiteSpace: 'pre-wrap',
                          fontStyle: m.deleted ? 'italic' : 'normal',
                        }}>
                          {m.deleted ? 'This message was deleted' : m.location ? <LocationBubble location={m.location} mine={mine} /> : (
                            <>
                              {m.media && (m.media.voice ? <VoiceBubble media={m.media} mine={mine} />
                                : isVideoMedia(m.media) ? <VideoBubble media={m.media} onDownload={downloadMedia} onForward={() => setForwarding(m)} />
                                  : (
                                    <a href={m.media.url} target="_blank" rel="noreferrer" style={{ color: 'inherit', textDecoration: 'underline' }}>
                                      📎 {m.media.name || 'Attachment'}
                                    </a>
                                  ))}
                              {m.media && m.text ? <div><LinkedText text={m.text} /></div> : m.text ? <LinkedText text={m.text} /> : ((!m.media && m.doc ? `${m.doc.label || 'Document'} ${m.doc.number || ''}` : ''))}
                            </>
                          )}
                        </div>
                      )}
                      <div style={{ fontSize: 10, color: 'var(--text3)', marginTop: 2, display: 'flex', gap: 6, justifyContent: mine ? 'flex-end' : 'flex-start', alignItems: 'center' }}>
                        <span>{hhmm(m.timestamp)}{m.editedAt && !m.deleted ? ' · edited' : ''}</span>
                        {mine && !m.deleted && m.text && !m.location && (
                          <button
                            type="button"
                            onClick={() => startEdit(m)}
                            title="Edit message"
                            style={{ background: 'none', border: 'none', color: 'var(--blue)', fontSize: 10, cursor: 'pointer', padding: 0 }}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>

            {editing && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', background: 'var(--surface2)', borderTop: '1px solid var(--border)', fontSize: 11.5, color: 'var(--text2)' }}>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  ✏️ Editing: {String(editing.text || '').slice(0, 45)}
                </span>
                <button aria-label="Cancel edit" type="button" onClick={cancelEdit} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text2)', padding: 0 }}><Icon name="X" size={14} /></button>
              </div>
            )}

            {pendingFiles.length > 0 && !editing && (
              <div
                data-testid="chat-widget-attachment-preview"
                style={{
                  display: 'flex',
                  gap: 6,
                  padding: '6px 8px',
                  borderTop: '1px solid var(--border)',
                  background: 'var(--surface2)',
                  overflowX: 'auto',
                  alignItems: 'center',
                }}
              >
                {pendingFiles.map((item) => (
                  <div
                    key={item.id}
                    title={item.file.name}
                    style={{
                      position: 'relative',
                      flexShrink: 0,
                      width: item.isImg ? 48 : 'auto',
                      height: 48,
                      maxWidth: item.isImg ? 48 : 120,
                      borderRadius: 6,
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: item.isImg ? 0 : '0 8px',
                    }}
                  >
                    {item.isImg ? (
                      <img src={item.url} alt={item.file.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    ) : (
                      <span style={{ fontSize: 10.5, color: 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        📄 {item.file.name}
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${item.file.name}`}
                      onClick={() => removePending(item.id)}
                      disabled={sending}
                      style={{
                        position: 'absolute',
                        top: 1,
                        right: 1,
                        width: 15,
                        height: 15,
                        borderRadius: '50%',
                        border: 'none',
                        background: 'rgba(0,0,0,0.65)',
                        color: '#fff',
                        fontSize: 9,
                        cursor: 'pointer',
                        lineHeight: 1,
                        padding: 0,
                      }}
                    >
                      <Icon name="X" size={14} />
                    </button>
                  </div>
                ))}
                {pendingFiles.length < MAX_CHAT_BATCH && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ height: 48, flexShrink: 0, border: '1px dashed var(--border)', padding: '0 8px', fontSize: 11 }}
                    disabled={sending}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    + Add
                  </button>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: 4, padding: 8, borderTop: '1px solid var(--border)', alignItems: 'center' }}>
              {!editing && (
                <>
                  <label
                    className="btn btn-ghost btn-xs"
                    style={{ margin: 0, cursor: 'pointer', padding: '5px 6px' }}
                    title="Attach images or files (multiple allowed)"
                  >
                    📎
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      data-testid="chat-widget-file-input"
                      style={{ display: 'none' }}
                      onChange={attach}
                      disabled={sending}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    data-testid="chat-widget-camera-btn"
                    style={{ margin: 0, padding: '5px 6px' }}
                    title="Take photo with camera"
                    disabled={sending}
                    onClick={() => setCameraOpen(true)}
                  >
                    📷
                  </button>
                  <ShareLocation small disabled={sending} onSend={sendLocation} />
                  <VoiceRecorder key={active?.convId} disabled={sending} onError={(msg) => showToast(msg, 'error')} onDone={sendVoice} />
                </>
              )}
              <textarea
                ref={inputRef}
                className="input"
                data-testid="chat-widget-input"
                rows={1}
                onPaste={paste}
                placeholder={pendingFiles.length ? 'Add a caption…' : 'Type a message…'}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
                  if (e.key === 'Escape' && editing) { e.preventDefault(); cancelEdit(); }
                }}
                disabled={sending}
                style={{ flex: 1, resize: 'none', padding: '7px 10px', fontSize: 12.5, margin: 0 }}
              />
              <button
                type="button"
                className="btn btn-primary btn-xs"
                onClick={submit}
                disabled={sending || (!text.trim() && !pendingFiles.length)}
              >
                {sendProgress
                  ? sendProgress
                  : editing
                    ? 'Save'
                    : pendingFiles.length > 1
                      ? `Send (${pendingFiles.length})`
                      : 'Send'}
              </button>
            </div>
          </div>
        )}
      </div>

      {cameraOpen && (
        <CameraCaptureModal
          onCapture={sendCameraFile}
          onClose={() => setCameraOpen(false)}
        />
      )}

      {forwarding && (
        <ForwardModal message={forwarding} convs={convs} groups={groups} usersMap={mergedUsers} me={me}
          onClose={() => setForwarding(null)} onDone={() => { setForwarding(null); loadConvs(); }} />
      )}

      {profileUser && (
        <UserProfileModal
          user={profileUser}
          isSelf={profileUser.id === me}
          onClose={() => setProfileUser(null)}
          onMessage={(u) => {
            setProfileUser(null);
            setOpen(true);
            openDm(u);
          }}
        />
      )}
    </>
  );
}

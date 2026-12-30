import Icon, { IconLabel, plainIconLabel } from '../components/common/Icon';
/**
 * Internal Chat — staff messaging (1-to-1 + groups), real-time.
 *
 * The conversation list is what the SERVER says: each row carries the last
 * message and how many of them are unread, so the page never downloads a thread
 * to draw a row. People with no history yet are listed underneath, to start one.
 *
 * Chat paths are REST-only (not served by the onValue shim), so this subscribes
 * to the raw Socket.IO `data:change` events and re-fetches the path that moved.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ref, onValue, db, socket } from '../services/realtime';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { inr } from '../components/common/DashboardCharts';
import { chatApi, uploadApi, dailyTasksApi } from '../services/api';
import { useTaskScope } from '../hooks/useTaskScope';
import VoiceRecorder, { VoiceBubble } from '../components/common/VoiceRecorder';
import LinkedText from '../components/common/LinkedText';
import { LocationBubble, MediaActions, ShareLocation, VideoBubble, isVideoMedia } from '../components/common/ChatExtras';
import { useAuth } from '../context/AuthContext';
import { useT } from '../i18n/LanguageContext';
import { showToast } from '../components/common/toast';
import { ROUGH_M, currentFix, stampLines, stampPhoto, takenJustNow } from '../utils/photoStamp';
import { pastedFiles } from '../utils/pastedFiles';
import { chatsInUse, isInactive, membersInUse } from '../utils/chatPeople';
import { ringForNewChats } from '../utils/sounds';
import { forgetChat, lastChat, rememberChat, useChatScroll } from '../utils/lastChat';

/**
 * Save a chat attachment under the name it was sent with.
 *
 * Cloudinary stores a raw file — xlsx, docx, csv — under a generated id with
 * no extension, and serves it as
 *   Content-Disposition: attachment; filename="file_jkgpx9"
 * so following the link straight to the CDN saves a file Windows cannot
 * identify and Excel refuses to open, though the bytes are the spreadsheet.
 * The extension cannot be bolted on at the URL: the asset genuinely has no
 * format stored, and asking for one answers 404.
 *
 * The real name is already on the message, so fetch the bytes and save them
 * under it. A `download` attribute alone will not do — on a cross-origin href
 * the browser ignores the name and keeps the CDN's.
 */
export async function downloadMedia(media) {
  const url = media && media.url;
  if (!url) return false;
  let name = String((media && media.name) || '').trim() || 'attachment';
  let objectUrl = null;
  try {
    // Cloudinary answers Access-Control-Allow-Origin: *, so the blob is
    // readable here.
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    // A photo saved with no ending does not open.
    const kind = /^(?:image|video)\/([a-z0-9]+)/.exec(blob.type);
    if (kind && !/\.[a-z0-9]{2,5}$/i.test(name)) name += `.${{ jpeg: 'jpg', quicktime: 'mov' }[kind[1]] || kind[1]}`;
    objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  } catch (e) {
    // Offline, CORS refused, or the asset is gone. Opening the link still
    // gets the file, just under the CDN's own name — better than nothing,
    // and the person can rename it.
    window.open(url, '_blank', 'noopener,noreferrer');
    return false;
  } finally {
    // Revoking straight away can cancel the save while it is still being
    // written, so let the browser finish with it first.
    if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
  }
}

const S = {
  title:        { en: '💬 Chat', hi: '💬 चैट', hinglish: '💬 Chat', gu: '💬 ચેટ', mr: '💬 चॅट', mwr: '💬 चैट' },
  whatsappWeb: { en: 'Open WhatsApp Web', hi: 'WhatsApp Web खोलें', hinglish: 'Open WhatsApp Web', gu: 'WhatsApp Web ખોલો', mr: 'WhatsApp Web उघडा', mwr: 'WhatsApp Web खोलो' },
  search:       { en: '🔍 Search people or messages…', hi: '🔍 लोग या मैसेज खोजें…', hinglish: '🔍 Log ya message search karein…', gu: '🔍 લોકો કે સંદેશ શોધો…', mr: '🔍 लोक किंवा संदेश शोधा…', mwr: '🔍 लोग या मैसेज ढूंढो…' },
  chats:        { en: 'Chats', hi: 'चैट', hinglish: 'Chats', gu: 'ચેટ', mr: 'चॅट', mwr: 'चैट' },
  people:       { en: 'Start a new chat', hi: 'नई चैट शुरू करें', hinglish: 'Nayi chat shuru karein', gu: 'નવી ચેટ શરૂ કરો', mr: 'नवीन चॅट सुरू करा', mwr: 'नयी चैट चालू करो' },
  results:      { en: 'Messages', hi: 'मैसेज', hinglish: 'Messages', gu: 'સંદેશા', mr: 'संदेश', mwr: 'मैसेज' },
  newGroup:     { en: '+ New group', hi: '+ नया ग्रुप', hinglish: '+ Naya group', gu: '+ નવો ગ્રુપ', mr: '+ नवीन ग्रुप', mwr: '+ नयो ग्रुप' },
  selectChat:   { en: 'Select a conversation to start chatting', hi: 'चैट शुरू करने के लिए कोई बातचीत चुनें', hinglish: 'Chat shuru karne ke liye koi conversation chunein', gu: 'ચેટ શરૂ કરવા માટે વાતચીત પસંદ કરો', mr: 'चॅट सुरू करण्यासाठी संभाषण निवडा', mwr: 'चैट चालू करण खातर कोई बातचीत चुणो' },
  noMessages:   { en: 'No messages yet. Say hello! 👋', hi: 'अभी कोई मैसेज नहीं। नमस्ते कहें! 👋', hinglish: 'Abhi koi message nahi. Hello kahein! 👋', gu: 'હજુ કોઈ સંદેશ નથી. હેલો કહો! 👋', mr: 'अद्याप संदेश नाही. हॅलो म्हणा! 👋', mwr: 'अजे कोई मैसेज कोनी। नमस्ते कैवो! 👋' },
  typeMessage:  { en: 'Type a message…', hi: 'मैसेज लिखें…', hinglish: 'Message likhein…', gu: 'સંદેશ લખો…', mr: 'संदेश लिहा…', mwr: 'मैसेज लिखो…' },
  send:         { en: 'Send', hi: 'भेजें', hinglish: 'Send', gu: 'મોકલો', mr: 'पाठवा', mwr: 'भेजो' },
  members:      { en: 'Members', hi: 'सदस्य', hinglish: 'Members', gu: 'સભ્યો', mr: 'सदस्य', mwr: 'सदस्य' },
  groupName:    { en: 'Group name', hi: 'ग्रुप का नाम', hinglish: 'Group ka naam', gu: 'ગ્રુપનું નામ', mr: 'ग्रुपचे नाव', mwr: 'ग्रुप रो नाम' },
  create:       { en: 'Create', hi: 'बनाएं', hinglish: 'Banayein', gu: 'બનાવો', mr: 'तयार करा', mwr: 'बणावो' },
  cancel:       { en: 'Cancel', hi: 'रद्द करें', hinglish: 'Cancel', gu: 'રદ કરો', mr: 'रद्द करा', mwr: 'रद्द करो' },
  newGroupTitle:{ en: 'New group', hi: 'नया ग्रुप', hinglish: 'Naya group', gu: 'નવો ગ્રુપ', mr: 'नवीन ग्रुप', mwr: 'नयो ग्रुप' },
  pickMembers:  { en: 'Pick at least one member', hi: 'कम से कम एक सदस्य चुनें', hinglish: 'Kam se kam ek member chunein', gu: 'ઓછામાં ઓછા એક સભ્ય પસંદ કરો', mr: 'किमान एक सदस्य निवडा', mwr: 'कम सूं कम एक सदस्य चुणो' },
  nameRequired: { en: 'Group name required', hi: 'ग्रुप का नाम ज़रूरी है', hinglish: 'Group ka naam zaroori hai', gu: 'ગ્રુપનું નામ જરૂરી છે', mr: 'ग्रुपचे नाव आवश्यक', mwr: 'ग्रुप रो नाम जरूरी है' },
  groupCreated: { en: 'Group created', hi: 'ग्रुप बन गया', hinglish: 'Group ban gaya', gu: 'ગ્રુપ બન્યો', mr: 'ग्रुप तयार झाला', mwr: 'ग्रुप बण ग्यो' },
  failed:       { en: 'Failed', hi: 'नहीं हुआ', hinglish: 'Fail hua', gu: 'નિષ્ફળ', mr: 'अयशस्वी', mwr: 'कोनी हुयो' },
  reply:        { en: 'Reply', hi: 'जवाब', hinglish: 'Reply', gu: 'જવાબ', mr: 'उत्तर', mwr: 'जवाब' },
  edit:         { en: 'Edit', hi: 'बदलें', hinglish: 'Edit', gu: 'સંપાદિત', mr: 'बदला', mwr: 'बदलो' },
  save:         { en: 'Save', hi: 'सेव', hinglish: 'Save', gu: 'સાચવો', mr: 'जतन करा', mwr: 'सेव करो' },
  fullScreen:   { en: 'Full screen', hi: 'फुल स्क्रीन', hinglish: 'Full screen' },
  exitFullScreen: { en: 'Exit full screen', hi: 'फुल स्क्रीन बंद', hinglish: 'Exit full screen' },
  del:          { en: 'Delete', hi: 'हटाएँ', hinglish: 'Delete', gu: 'કાઢી નાખો', mr: 'हटवा', mwr: 'हटावो' },
  deleted:      { en: 'This message was deleted', hi: 'यह मैसेज हटा दिया गया', hinglish: 'Yeh message delete ho gaya', gu: 'આ સંદેશ કાઢી નાખ્યો', mr: 'हा संदेश हटवला', mwr: 'यो मैसेज हटा दियो' },
  edited:       { en: 'edited', hi: 'बदला गया', hinglish: 'edited', gu: 'સંપાદિત', mr: 'संपादित', mwr: 'बदल्यो' },
  delConfirm:   { en: 'Delete this message for everyone?', hi: 'यह मैसेज सबके लिए हटाएँ?', hinglish: 'Yeh message sab ke liye delete karein?', gu: 'આ સંદેશ બધા માટે કાઢી નાખો?', mr: 'हा संदेश सर्वांसाठी हटवायचा?', mwr: 'यो मैसेज सगळा खातर हटावां?' },
  today:        { en: 'Today', hi: 'आज', hinglish: 'Aaj', gu: 'આજે', mr: 'आज', mwr: 'आज' },
  yesterday:    { en: 'Yesterday', hi: 'कल', hinglish: 'Kal', gu: 'ગઈકાલે', mr: 'काल', mwr: 'काल' },
};

const dmId = (a, b) => [a, b].sort().join('_');
const userLabel = (u) => (u?.name || u?.phone || u?.email || u?.id || 'User');
const QUICK_REACTIONS = ['👍', '❤️', '😂', '🙏', '✅'];

const hhmm = (ts) => (ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
const dayKey = (ts) => new Date(ts || 0).toDateString();

function dayLabel(ts, t) {
  const d = dayKey(ts);
  if (d === new Date().toDateString()) return t('today');
  if (d === new Date(Date.now() - 86400000).toDateString()) return t('yesterday');
  return new Date(ts).toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
}

// What a row shows under the name: the last thing said, whoever said it.
function previewOf(conv, me, usersMap, t) {
  const m = conv.lastMessage;
  if (!m) return '';
  const who = m.from === me ? 'You: ' : (conv.isGroup ? `${userLabel(usersMap[m.from])}: ` : '');
  if (m.deleted) return `${who}${t('deleted')}`;
  if (m.text) return `${who}${m.text}`;
  return `${who}📎`;
}

/**
 * Reusable circular avatar for chat users and groups.
 * Shows the uploaded profile picture (`user.avatar` / `group.photo`) and falls
 * back to an initial letter or group icon if missing or broken.
 */
export function ChatAvatar({ src, name, isGroup = false, size = 38, onClick, title }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  const showImg = !!src && !failed;
  const label = String(name || '?').trim();
  const initial = isGroup ? '👥' : (label[0] || '?').toUpperCase();
  const clickable = typeof onClick === 'function';
  const style = {
    width: size,
    height: size,
    borderRadius: '50%',
    background: 'var(--blue, #C05621)',
    color: '#fff',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: isGroup ? Math.round(size * 0.44) : Math.round(size * 0.42),
    fontWeight: 600,
    flexShrink: 0,
    overflow: 'hidden',
    padding: 0,
    border: '1px solid rgba(0,0,0,0.06)',
    cursor: clickable ? 'pointer' : 'inherit',
  };
  const content = showImg ? (
    <img
      src={src}
      alt={label}
      onError={() => setFailed(true)}
      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
    />
  ) : initial;

  if (clickable) {
    return (
      <span
        role="button"
        tabIndex={0}
        data-testid="chat-avatar-btn"
        title={title || `View ${label}'s profile`}
        style={style}
        onClick={(e) => { e.stopPropagation(); onClick(e); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onClick(e);
          }
        }}
      >
        {content}
      </span>
    );
  }
  return <span style={style}>{content}</span>;
}

export function UserProfileModal({ user, isSelf, onClose, onMessage }) {
  if (!user) return null;
  const name = userLabel(user);
  const rows = [
    ['Role', user.role],
    ['Designation', user.customRole],
    ['Department', user.department],
    ['Employee ID', user.employeeId],
    ['Email', user.email],
    ['Phone', user.phone],
  ].filter(([, v]) => v != null && String(v).trim() !== '');

  return createPortal(
    <div
      data-testid="chat-profile-modal"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        background: 'rgba(0,0,0,.5)',
        zIndex: 1200,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 360,
          padding: 20,
          boxShadow: '0 20px 35px rgba(0,0,0,0.3)',
        }}
      >
        <div className="flex items-center justify-between" style={{ marginBottom: 14 }}>
          <b style={{ fontSize: 15 }}>User Profile</b>
          <button type="button" className="btn btn-ghost btn-xs" aria-label="Close" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginBottom: 16 }}>
          <ChatAvatar src={user.avatar} name={name} size={84} />
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 10, color: 'var(--text)' }}>{name}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
            {user.role && <span className="badge badge-blue" style={{ textTransform: 'capitalize' }}>{user.role}</span>}
            {user.active === false && <span className="badge badge-red">Inactive</span>}
          </div>
        </div>

        <div style={{ borderTop: '1px solid var(--border)' }}>
          {rows.map(([label, val]) => (
            <div
              key={label}
              style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}
            >
              <span style={{ color: 'var(--text3)' }}>{label}</span>
              <span style={{ color: 'var(--text)', fontWeight: 500, textAlign: 'right', wordBreak: 'break-word' }}>{val}</span>
            </div>
          ))}
        </div>

        <div className="flex gap-2" style={{ marginTop: 16 }}>
          {!isSelf && !isInactive(user) && onMessage && (
            <button type="button" className="btn btn-primary flex-1" onClick={() => onMessage(user)}>
              Message
            </button>
          )}
          <button type="button" className={`btn btn-ghost ${!isSelf && onMessage ? '' : 'flex-1'}`} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function ChatPage() {
  const { profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const t = useT(S);
  const me = profile?.id;
  const isMgr = !!(profile && (['superadmin', 'admin', 'owner', 'manager', 'hr', 'floor_manager'].includes(profile.role)
    || profile.permissions?.tasks?.manage));

  const [usersMap, setUsersMap] = useState({});
  const [allConvs, setConvs] = useState([]);          // server-computed rows
  const [groups, setGroups] = useState([]);
  const [active, setActive] = useState(null);      // { type, id, convId, name }
  const [messages, setMessages] = useState([]);
  const [search, setSearch] = useState('');
  const [hits, setHits] = useState([]);            // message search results
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null);
  const [forwarding, setForwarding] = useState(null);
  const [profileUser, setProfileUser] = useState(null);
  const [fullScreen, setFullScreen] = useState(false);
  // What is pinned in the conversation on screen, and whether the strip
  // is expanded. Collapsed by default: a pinned list that takes half the
  // window is a list people close and stop using.
  const [pins, setPins] = useState([]);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [makingTask, setMakingTask] = useState(null);
  const [mediaOpen, setMediaOpen] = useState(false);
  const endRef = useRef(null);
  const openThread = useRef(null);

  useEffect(() => {
    const u = onValue(ref(db, 'mpw/users'), (snap) => setUsersMap(snap.val() || {}));
    return () => u();
  }, []);

  const convs = useMemo(() => chatsInUse(allConvs, usersMap), [allConvs, usersMap]);
  // Somebody made inactive while their chat is open, or who was the last one open.
  const activeGone = active?.type === 'dm' && isInactive(usersMap[active.id]);
  useEffect(() => { if (activeGone) { forgetChat(me); setActive(null); } }, [activeGone, me]);

  // Ensure the signed-in user's own updated avatar reflects immediately even
  // before the realtime users list refreshes.
  const mergedUsers = useMemo(() => {
    if (!me || !profile) return usersMap;
    return { ...usersMap, [me]: { ...(usersMap[me] || {}), ...profile, id: me } };
  }, [usersMap, me, profile]);

  const openProfile = (userOrId) => {
    if (!userOrId) return;
    if (typeof userOrId === 'string') {
      const u = mergedUsers[userOrId];
      if (u) setProfileUser({ ...u, id: userOrId });
    } else {
      setProfileUser(userOrId);
    }
  };

  const loadConvs = () => chatApi.conversations().then((c) => { setConvs(Array.isArray(c) ? c : []); ringForNewChats(c, me); }).catch(() => {});
  const loadGroups = () => chatApi.groups().then((g) => setGroups(Array.isArray(g) ? g : [])).catch(() => {});

  useEffect(() => {
    const refreshConversations = () => { loadConvs(); loadGroups(); };
    refreshConversations();
    const onChange = (msg) => {
      const p = String(msg?.path || '');
      if (p.includes('chat/conversations') || p.includes('chat/messages')) loadConvs();
      if (p.includes('chat/groups')) { loadGroups(); loadConvs(); }
    };
    socket.on('data:change', onChange);
    socket.on('connect', refreshConversations);
    return () => {
      socket.off('data:change', onChange);
      socket.off('connect', refreshConversations);
    };
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps

  // Messages for the open conversation, and marking them read the moment they
  // are on screen — that is what turns the other person's ticks.
  const loadMessages = async (convId) => {
    const thread = openThread.current;
    if (thread?.convId !== convId) return;
    if (thread.loading) {
      // A change may arrive after the server took the in-flight snapshot.
      // Fetch again after it settles so the shared API cache cannot hide it.
      thread.reload = true;
      return;
    }
    thread.loading = true;
    try {
      do {
        thread.reload = false;
        try {
          const rows = await chatApi.messages(convId);
          if (openThread.current !== thread) return;
          setMessages(Array.isArray(rows) ? rows : []);
          if (!thread.reload) chatApi.markRead(convId).then(loadConvs).catch(() => {});
        } catch (error) {
          if (openThread.current !== thread) return;
          if ([401, 403, 404].includes(error.response?.status)) setMessages([]);
        }
      } while (thread.reload);
    } finally {
      thread.loading = false;
    }
  };

  // Pins are fetched separately rather than filtered out of the loaded
  // messages: a pin from three weeks ago is the one most worth having,
  // and it is long past the window the thread view loads.
  const loadPins = (convId) => {
    const thread = openThread.current;
    if (thread?.convId !== convId) return;
    return chatApi.pinned(convId)
      .then((p) => { if (openThread.current === thread) setPins(Array.isArray(p) ? p : []); })
      .catch(() => { if (openThread.current === thread) setPins([]); });
  };

  useEffect(() => {
    setMessages([]);
    setPins([]);
    setPinsOpen(false);
    if (!active) return undefined;
    const { convId } = active;
    openThread.current = { convId, loading: false, reload: false };
    const refreshThread = () => { loadMessages(convId); loadPins(convId); };
    refreshThread();
    const onChange = (msg) => {
      if (msg?.path === `mpw/chat/messages/${convId}`) loadMessages(convId);
    };
    socket.on('data:change', onChange);
    socket.on('connect', refreshThread);
    return () => {
      openThread.current = null;
      socket.off('data:change', onChange);
      socket.off('connect', refreshThread);
    };
  }, [active?.convId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Jump to the newest message. Guarded on the METHOD, not just the ref: not
  // every environment that renders this page implements scrollIntoView, and a
  // throw here takes the whole thread down with it.
  useChatScroll({ me, convId: active?.convId, messages, endRef });
  useEffect(() => { if (active?.convId && lastChat(me)?.convId !== active.convId) rememberChat(me, active.convId); }, [me, active?.convId]);

  // Searching past two characters also looks inside the messages themselves.
  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) { setHits([]); return undefined; }
    const id = setTimeout(() => {
      chatApi.search(q).then((r) => setHits(Array.isArray(r) ? r : [])).catch(() => setHits([]));
    }, 250);
    return () => clearTimeout(id);
  }, [search]);

  const people = useMemo(
    () => Object.entries(usersMap)
      .map(([id, u]) => ({ ...u, id }))
      .filter((u) => u.id !== me && u.role !== 'pending' && !isInactive(u)),
    [usersMap, me]
  );

  const q = search.trim().toLowerCase();
  const nameOf = (c) => (c.isGroup ? (c.name || 'Group') : userLabel(usersMap[c.otherId]));
  const shownConvs = convs
    .filter((c) => !q || nameOf(c).toLowerCase().includes(q))
    .filter((c) => c.lastMessage || c.isGroup);
  // People not already in a conversation — so the list isn't the same name twice.
  const talkedTo = new Set(convs.filter((c) => !c.isGroup).map((c) => c.otherId));
  const freshPeople = people
    .filter((u) => !talkedTo.has(u.id))
    .filter((u) => !q || userLabel(u).toLowerCase().includes(q));

  const openConv = (c) => setActive(c.isGroup
    ? { type: 'group', id: c.groupId, convId: c.convId, name: c.name }
    : { type: 'dm', id: c.otherId, convId: c.convId, name: userLabel(usersMap[c.otherId]) });
  const openDm = (u) => setActive({ type: 'dm', id: u.id, convId: dmId(me, u.id), name: userLabel(u) });
  const openGroup = (g) => setActive({ type: 'group', id: g.id, convId: g.id, name: g.name });

  // Auto-open a conversation passed via ?conv=<convId> (e.g. expanding from the
  // docked side chat widget into full-screen /chat).
  const initialConv = searchParams.get('conv');
  useEffect(() => {
    if (!initialConv || !convs.length) return;
    const hit = convs.find((c) => c.convId === initialConv);
    if (hit) {
      openConv(hit);
      const next = new URLSearchParams(searchParams);
      next.delete('conv');
      setSearchParams(next, { replace: true });
    }
  }, [initialConv, convs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Otherwise the chat opens on the conversation it was closed on. Only once,
  // and never over one the person has already chosen.
  const reopened = useRef(false);
  useEffect(() => {
    if (reopened.current || !me || !convs.length) return;
    reopened.current = true;
    if (active || initialConv) return;
    const hit = convs.find((c) => c.convId === lastChat(me)?.convId);
    if (hit) openConv(hit);
  }, [me, convs]); // eslint-disable-line react-hooks/exhaustive-deps

  const openHit = (m) => {
    const c = convs.find((x) => x.convId === m.convId);
    if (c) { openConv(c); setSearch(''); }
  };

  const send = async (text, media, mentions, location) => {
    if (!active) return;
    try {
      if (editing) {
        const saved = await chatApi.editMessage(editing.id, text);
        setEditing(null);
        if (saved && saved.id) {
          setMessages((prev) => prev.map((m) => (m.id === saved.id ? { ...m, text: saved.text ?? text, editedAt: saved.editedAt || Date.now() } : m)));
        }
        loadMessages(active.convId);
        loadConvs();
        return;
      }
      const saved = await chatApi.send({
        to: active.id, isGroup: active.type === 'group',
        text: text || null, media: media || null, location: location || undefined,
        replyTo: replyTo ? { id: replyTo.id } : undefined,
        mentions: Array.isArray(mentions) && mentions.length ? mentions : undefined,
      });
      setReplyTo(null);
      if (openThread.current?.convId === active.convId) {
        setMessages((m) => m.some((message) => message.id === saved.id) ? m : [...m, saved]);
      }
      loadConvs();
    } catch (e) {
      showToast(e.response?.data?.error || t('failed'), 'error');
    }
  };

  const react = async (m, emoji) => {
    try { await chatApi.react(m.id, emoji); loadMessages(active.convId); }
    catch (e) { showToast(e.response?.data?.error || t('failed'), 'error'); }
  };

  /*
   * Pin or unpin for everyone in the conversation.
   *
   * A pin is a property of the CONVERSATION, not of the person who
   * tapped it — the point of pinning the godown address is that
   * everybody can find it.
   */
  const pin = async (m) => {
    try {
      await chatApi.pin(m.id, !m.pinnedAt);
      loadMessages(active.convId);
      loadPins(active.convId);
    } catch (e) { showToast(e.response?.data?.error || t('failed'), 'error'); }
  };

  const remove = async (m) => {
    if (!window.confirm(t('delConfirm'))) return;
    try { await chatApi.deleteMessage(m.id); loadMessages(active.convId); loadConvs(); }
    catch (e) { showToast(e.response?.data?.error || t('failed'), 'error'); }
  };

  const unreadTotal = convs.reduce((s, c) => s + (c.unread || 0), 0);

  // Only an admin may pin in a group, so the button is not offered to
  // somebody it would only refuse. In a DM either person may.
  const activeGroup = active && active.type === 'group'
    ? groups.find((g) => g.id === active.id)
    : null;
  const groupMembers = activeGroup ? membersInUse(activeGroup.members, usersMap) : null;
  const shownHits = hits.filter((m) => convs.some((c) => c.convId === m.convId));
  const canPin = !active ? false : (active.type !== 'group'
    ? true
    : !!(activeGroup && [activeGroup.admin, ...(activeGroup.admins || [])].includes(me)));

  /*
   * Who can be named here.
   *
   * The group's own members, never the whole staff list — the server
   * drops a mention of somebody outside the group anyway, and offering
   * the name would promise a ping that never arrives. In a DM there is
   * nobody to name: the other person is already reading it.
   */
  const mentionables = useMemo(() => {
    if (!active || active.type !== 'group' || !activeGroup) return [];
    return membersInUse(activeGroup.members, usersMap)
      .filter((id) => id !== me)
      .map((id) => ({ ...(usersMap[id] || {}), id }));
  }, [active, activeGroup, usersMap, me]);

  return (
    <div className="chat-ui" style={fullScreen ? {
      position: 'fixed',
      inset: 0,
      zIndex: 950,
      background: 'var(--bg)',
      padding: 16,
      display: 'flex',
      flexDirection: 'column',
    } : undefined}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <h2 className="crm-page-title">
          <IconLabel label={t('title')} />
          {unreadTotal > 0 && (
            <span className="badge badge-red" data-testid="chat-unread-total" style={{ marginLeft: 8 }}>{unreadTotal}</span>
          )}
        </h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            data-testid="chat-fullscreen-toggle"
            onClick={() => setFullScreen((v) => !v)}
            title={fullScreen ? t('exitFullScreen') : t('fullScreen')}
          >
            <Icon name={fullScreen ? 'Minimize2' : 'Maximize2'} size={14} />
            {fullScreen ? t('exitFullScreen') : t('fullScreen')}
          </button>
          <a className="btn btn-ghost btn-sm" href="https://web.whatsapp.com/" target="_blank" rel="noopener noreferrer">
            {t('whatsappWeb')}
            <Icon name="ArrowUpRight" size={14} />
          </a>
        </div>
      </div>

      <div className="chat-wrap" style={{ display: 'flex', gap: 12, height: fullScreen ? 'calc(100vh - 76px)' : 'calc(100vh - 160px)', minHeight: 420, flex: fullScreen ? 1 : undefined }}>
        {/* ── Conversations ── */}
        <div className="card" style={{ width: 320, flexShrink: 0, padding: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }} data-chat-list>
          <div style={{ padding: 12, borderBottom: '1px solid var(--border)' }}>
            <input className="input" data-testid="chat-search" placeholder={plainIconLabel(t('search'))} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px 4px' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.05em' }}>{t('chats')}</span>
              <button className="btn btn-ghost btn-xs" onClick={() => setShowNewGroup(true)}>{t('newGroup')}</button>
            </div>
            {shownConvs.map((c) => {
              const other = !c.isGroup ? mergedUsers[c.otherId] : null;
              const grp = c.isGroup ? groups.find((g) => g.id === c.groupId) : null;
              return (
                <ConvRow
                  key={c.convId}
                  avatarSrc={c.isGroup ? grp?.photo : other?.avatar}
                  isGroup={c.isGroup}
                  name={nameOf(c)}
                  sub={previewOf(c, me, mergedUsers, t)}
                  time={c.lastAt ? hhmm(c.lastAt) : ''}
                  unread={c.unread}
                  active={active?.convId === c.convId}
                  onAvatarClick={!c.isGroup && c.otherId ? () => openProfile(c.otherId) : undefined}
                  onClick={() => openConv(c)}
                />
              );
            })}

            {shownHits.length > 0 && (
              <>
                <div style={{ padding: '10px 12px 4px', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase' }}>{t('results')}</div>
                {shownHits.map((m) => (
                  <button key={m.id} data-testid="chat-hit" onClick={() => openHit(m)}
                    style={{ width: '100%', textAlign: 'left', padding: '8px 12px', background: 'none', border: 'none', cursor: 'pointer', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ fontSize: 12, color: 'var(--text2)' }}>{userLabel(mergedUsers[m.from])} · {hhmm(m.timestamp)}</div>
                    <div style={{ fontSize: 13, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.text}</div>
                  </button>
                ))}
              </>
            )}

            {freshPeople.length > 0 && (
              <div style={{ padding: '10px 12px 4px', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.05em' }}>{t('people')}</div>
            )}
            {freshPeople.map((u) => (
              <ConvRow
                key={u.id}
                avatarSrc={mergedUsers[u.id]?.avatar || u.avatar}
                name={userLabel(u)}
                sub={u.role || ''}
                onAvatarClick={() => openProfile(u.id)}
                onClick={() => openDm(u)}
              />
            ))}
          </div>
        </div>

        {/* ── The open thread ── */}
        <div className="card" style={{ flex: 1, padding: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {!active ? (
            <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text3)', padding: 32 }}>{t('selectChat')}</div>
          ) : (
            <>
              <div style={{ padding: 12, borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
                <button className="btn btn-ghost btn-xs chat-back" onClick={() => { forgetChat(me); setActive(null); }} style={{ display: 'none' }}>←</button>
                <ChatAvatar
                  src={active.type === 'group' ? activeGroup?.photo : mergedUsers[active.id]?.avatar}
                  name={active.name}
                  isGroup={active.type === 'group'}
                  size={34}
                  onClick={() => {
                    if (active.type === 'group') setShowGroupSettings(true);
                    else openProfile(active.id);
                  }}
                />
                <div
                  style={{ fontWeight: 600, flex: 1, minWidth: 0, cursor: active.type === 'dm' ? 'pointer' : 'default' }}
                  onClick={() => { if (active.type === 'dm') openProfile(active.id); }}
                >
                  {active.name}
                </div>
                <button type="button" className="btn btn-ghost btn-xs" data-testid="media-toggle"
                  onClick={() => setMediaOpen((p) => !p)} title="Files in this chat"
                  style={{ border: '1px solid var(--border)' }}>📁</button>
                {active.type === 'group' && (
                  <button type="button" data-testid="group-settings-btn"
                    onClick={() => setShowGroupSettings(true)}
                    style={{ fontSize: 11, color: 'var(--text3)', background: 'none', border: 'none', cursor: 'pointer', padding: 0, textDecoration: 'underline' }}>
                    {(groupMembers || []).length} {t('members')}
                  </button>
                )}
              </div>

              {mediaOpen && (
                <MediaPanel
                  convId={active.convId}
                  usersMap={usersMap}
                  onClose={() => setMediaOpen(false)}
                />
              )}

              {/* Collapsed to one line by default. A pinned list that
                  takes half the window is a list people close and then
                  stop using — but the count has to be visible, or nobody
                  knows there is anything pinned at all. */}
              {pins.length > 0 && (
                <div data-testid="pinned-strip" style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface2)' }}>
                  <button type="button" data-testid="pinned-toggle"
                    onClick={() => setPinsOpen((o) => !o)}
                    style={{ width: '100%', textAlign: 'left', padding: '7px 12px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--text2)' }}>
                   <Icon name="Pin" />  {pins.length} pinned · {pinsOpen ? 'hide' : 'show'}
                  </button>
                  {pinsOpen && (
                    <div style={{ maxHeight: 150, overflowY: 'auto', padding: '0 12px 8px' }}>
                      {pins.map((p) => (
                        <div key={p.id} data-testid="pinned-item" style={{ fontSize: 12.5, padding: '5px 0', borderTop: '1px solid var(--border)' }}>
                          <div style={{ color: 'var(--text3)', fontSize: 11 }}>
                            {userLabel(usersMap[p.from])} · {hhmm(p.timestamp)}
                          </div>
                          <div>{p.text || '📎 attachment'}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div style={{ flex: 1, overflowY: 'auto', padding: '14px 14px 42px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {!messages.length && <div style={{ margin: 'auto', color: 'var(--text3)' }}>{t('noMessages')}</div>}
                {messages.map((m, i) => (
                  <div key={m.id} data-message-id={m.id}>
                    {dayKey(m.timestamp) !== dayKey(messages[i - 1]?.timestamp) && (
                      <div style={{ textAlign: 'center', margin: '10px 0 6px' }}>
                        <span style={{ fontSize: 10.5, color: 'var(--text3)', background: 'var(--surface2)', padding: '2px 10px', borderRadius: 10 }}>
                          {dayLabel(m.timestamp, t)}
                        </span>
                      </div>
                    )}
                    <Bubble
                      m={m}
                      mine={m.from === me}
                      isGroup={active.type === 'group'}
                      usersMap={mergedUsers}
                      me={me}
                      t={t}
                      onReply={() => setReplyTo(m)}
                      onReact={(e) => react(m, e)}
                      onEdit={() => setEditing(m)}
                      onDelete={() => remove(m)}
                      onForward={() => setForwarding(m)}
                      onPin={() => pin(m)}
                      onMakeTask={() => setMakingTask(m)}
                      onAvatarClick={() => openProfile(m.from)}
                      // So the second tick can mean "everyone", not "somebody".
                      members={groupMembers}
                      canPin={canPin}
                    />
                  </div>
                ))}
                <div ref={endRef} />
              </div>

              <Composer
                onSend={send}
                t={t}
                replyTo={replyTo}
                onCancelReply={() => setReplyTo(null)}
                editing={editing}
                onCancelEdit={() => setEditing(null)}
                usersMap={usersMap}
                mentionables={mentionables}
              />
            </>
          )}
        </div>
      </div>

      {showNewGroup && (
        <NewGroupModal
          people={people}
          onClose={() => setShowNewGroup(false)}
          onCreated={(g) => { setShowNewGroup(false); loadGroups(); loadConvs(); openGroup(g); }}
          t={t}
        />
      )}

      {makingTask && (
        <MakeTaskModal
          message={makingTask}
          people={people}
          usersMap={usersMap}
          me={me}
          isMgr={isMgr}
          onClose={() => setMakingTask(null)}
          onDone={() => setMakingTask(null)}
        />
      )}

      {showGroupSettings && activeGroup && (
        <GroupSettingsModal
          group={activeGroup}
          people={people}
          usersMap={usersMap}
          me={me}
          onClose={() => setShowGroupSettings(false)}
          onSaved={(left) => {
            setShowGroupSettings(false);
            loadGroups();
            loadConvs();
            // Leaving closes the thread too: staying in a conversation
            // you have just left would only show an empty screen on the
            // next refresh.
            if (left) { forgetChat(me); setActive(null); }
          }}
        />
      )}

      {forwarding && (
        <ForwardModal
          message={forwarding}
          convs={convs}
          groups={groups}
          usersMap={mergedUsers}
          me={me}
          onClose={() => setForwarding(null)}
          onDone={() => { setForwarding(null); loadConvs(); }}
        />
      )}

      {profileUser && (
        <UserProfileModal
          user={profileUser}
          isSelf={profileUser.id === me}
          onClose={() => setProfileUser(null)}
          onMessage={(u) => {
            setProfileUser(null);
            openDm(u);
          }}
        />
      )}
    </div>
  );
}

function ConvRow({ avatarSrc, isGroup, name, sub, time, unread, active, onClick, onAvatarClick }) {
  return (
    <button onClick={onClick} className="chat-conv-row" data-testid="conv-row" style={{
      width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10,
      padding: '10px 12px', background: active ? 'var(--surface2)' : 'none', border: 'none', cursor: 'pointer',
    }}>
      <ChatAvatar src={avatarSrc} name={name} isGroup={isGroup} size={38} onClick={onAvatarClick} />
      <span style={{ minWidth: 0, flex: 1 }}>
        <span style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
          <span style={{ fontSize: 14, fontWeight: unread > 0 ? 700 : 500, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
          {time ? <span style={{ fontSize: 10.5, color: 'var(--text3)', flexShrink: 0 }}>{time}</span> : null}
        </span>
        <span style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
          {sub ? (
            <span style={{ fontSize: 11.5, color: unread > 0 ? 'var(--text2)' : 'var(--text3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</span>
          ) : <span />}
          {/* Unread only ever shows when there IS something unread. */}
          {unread > 0 && (
            <span data-testid="conv-unread" style={{
              background: 'var(--green, #16A34A)', color: '#fff', fontSize: 10.5, fontWeight: 700,
              minWidth: 18, textAlign: 'center', borderRadius: 9, padding: '1px 5px', flexShrink: 0,
            }}>{unread > 99 ? '99+' : unread}</span>
          )}
        </span>
      </span>
    </button>
  );
}

/**
 * A shared quotation, bill or job card inside a message.
 *
 * The number, party and total are the snapshot the server took when it
 * was shared, so the line still reads correctly months later even if
 * the document has since been edited. Clicking opens the live document,
 * where the reader's own permissions apply — the card is a reference,
 * not a grant.
 */
export function DocCard({ doc, mine }) {
  const navigate = useNavigate();
  if (!doc) return null;
  const open = (e) => {
    e.stopPropagation();
    if (doc.route && doc.id) navigate(`${doc.route}?id=${encodeURIComponent(doc.id)}`);
  };
  return (
    <div
      data-testid="doc-card" role="button" tabIndex={0}
      onClick={open}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } }}
      title={`Open ${doc.label}${doc.number ? ` ${doc.number}` : ''}`}
      style={{
        display: 'block', cursor: 'pointer', textAlign: 'left',
        background: mine ? 'rgba(255,255,255,.15)' : 'var(--surface2)',
        border: `1px solid ${mine ? 'rgba(255,255,255,.3)' : 'var(--border)'}`,
        borderRadius: 9, padding: '8px 10px', minWidth: 190, maxWidth: 260,
      }}>
      <div style={{ fontSize: 11, opacity: .8, fontWeight: 700, letterSpacing: .2 }}>{doc.label}</div>
      {doc.number && (
        <div data-testid="doc-number" style={{ fontSize: 13.5, fontWeight: 700, marginTop: 1 }}>{doc.number}</div>
      )}
      {doc.party && <div style={{ fontSize: 12.5, marginTop: 1 }}>{doc.party}</div>}
      {/*
        * A job often carries no figure at all, so the amount is shown
        * only when there is one. Printing ₹0 on a job that simply has
        * no price recorded would be read as "free".
        */}
      {doc.amount !== null && doc.amount !== undefined && (
        <div data-testid="doc-amount" style={{ fontSize: 13, fontWeight: 700, marginTop: 3 }}>{inr(doc.amount)}</div>
      )}
      {doc.note && <div style={{ fontSize: 11.5, opacity: .85, marginTop: 2 }}>{doc.note}</div>}
      {doc.status && (
        <div style={{ fontSize: 11, opacity: .8, marginTop: 3, textTransform: 'capitalize' }}>{doc.status}</div>
      )}
    </div>
  );
}

function Bubble({ m, mine, isGroup, usersMap, me, t, members, onReply, onReact, onEdit, onDelete, onForward, onPin, onMakeTask, onAvatarClick, canPin }) {
  const [menu, setMenu] = useState(false);
  const isImg = m.media && typeof m.media === 'object' && String(m.media.type || '').startsWith('image');
  // A voice note is a kind of attachment, flagged rather than guessed
  // at from the mime type, which varies by browser.
  const isVoice = !!(m.media && typeof m.media === 'object' && m.media.voice);
  const sender = usersMap[m.from];
  const senderName = userLabel(sender);
  /*
   * In a DM, one other person can read it, so "somebody has read this"
   * is the whole answer. In a group of nine it is not: turning both
   * ticks blue the moment ONE person opens the thread tells the sender
   * their message landed with everybody when eight have not seen it.
   * So in a group the second tick means everyone has, and the count is
   * on the tooltip for the in-between case.
   */
  const readers = Object.keys(m.seenBy || {}).filter((uid) => uid !== m.from);
  const others = isGroup
    ? (Array.isArray(members) ? members.filter((u) => u !== m.from) : [])
    : [];
  const seen = isGroup
    ? (others.length > 0 && others.every((u) => readers.includes(u)))
    : readers.length > 0;
  const tickTitle = isGroup && others.length
    ? `Read by ${readers.filter((u) => others.includes(u)).length} of ${others.length}`
    : (seen ? 'Read' : 'Sent');
  const reactions = Object.entries(m.reactions || {});
  // In a group that runs all day, being named is the one thing you
  // cannot afford to scroll past, so a message naming you is marked.
  const namesMe = Array.isArray(m.mentions) && m.mentions.includes(me);

  return (
    <div
      style={{
        alignSelf: mine ? 'flex-end' : 'flex-start',
        maxWidth: '82%',
        display: 'flex',
        flexDirection: mine ? 'row-reverse' : 'row',
        alignItems: 'flex-end',
        gap: 6,
        position: 'relative',
      }}
      onMouseEnter={() => setMenu(true)}
      onMouseLeave={() => setMenu(false)}
      data-testid="chat-bubble"
    >
      <ChatAvatar
        src={sender?.avatar}
        name={senderName}
        size={26}
        onClick={onAvatarClick}
      />
      <div style={{ minWidth: 0, maxWidth: '100%', position: 'relative' }}>
        {isGroup && !mine && !m.deleted && (
          <div style={{ fontSize: 10, color: 'var(--text3)', margin: '0 0 2px 8px' }}>{senderName}</div>
        )}

      {/* Said out loud, so a forwarded line is never mistaken for the
          forwarder's own words. */}
      {m.forwarded && !m.deleted && (
        <div data-testid="forwarded-note" style={{ fontSize: 10, color: 'var(--text3)', margin: '0 0 2px 8px', fontStyle: 'italic' }}>
          ↪ Forwarded{m.forwardedFrom ? ` from ${userLabel(usersMap[m.forwardedFrom.from])}` : ''}
        </div>
      )}

      {m.pinnedAt && !m.deleted && (
        <div data-testid="pinned-note" style={{ fontSize: 10, color: 'var(--text3)', margin: '0 0 2px 8px' }}>📌 Pinned</div>
      )}

      <div style={{
        background: (m.deleted || isImg) ? 'transparent' : (mine ? 'var(--blue, #C05621)' : 'var(--surface2)'),
        border: m.deleted ? '1px dashed var(--border)' : 'none',
        color: m.deleted ? 'var(--text3)' : (mine ? '#fff' : 'var(--text)'),
        padding: isImg ? 0 : '8px 12px', borderRadius: 14,
        borderBottomRightRadius: mine ? 4 : 14, borderBottomLeftRadius: mine ? 14 : 4,
        outline: namesMe && !m.deleted ? '2px solid var(--amber, #f59e0b)' : 'none',
        fontStyle: m.deleted ? 'italic' : 'normal',
      }}>
        {/* The quoted line is a snapshot taken when the reply was sent, so it
            still reads correctly after the original is withdrawn. */}
        {m.replyTo && !m.deleted && (
          <div data-testid="reply-quote" style={{
            borderLeft: '3px solid rgba(255,255,255,.5)', paddingLeft: 6, marginBottom: 4,
            fontSize: 11.5, opacity: .85, maxHeight: 40, overflow: 'hidden',
          }}>
            <b>{userLabel(usersMap[m.replyTo.from])}</b>
            <div>{m.replyTo.text || t('deleted')}</div>
          </div>
        )}

        {m.deleted ? (
          <span data-testid="deleted-note">🚫 {t('deleted')}</span>
        ) : m.doc ? (
          <>
            <DocCard doc={m.doc} mine={mine} />
            {/* The sharer's own words sit under the card, not instead of it. */}
            {m.text && (
              <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 6 }}><LinkedText text={m.text} /></div>
            )}
          </>
        ) : m.location ? (
          <LocationBubble location={m.location} mine={mine} />
        ) : isVoice ? (
          <VoiceBubble media={m.media} mine={mine} />
        ) : isVideoMedia(m.media) ? (
          <>
            <VideoBubble media={m.media} onDownload={downloadMedia} onForward={onForward} />
            {m.text && <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 4 }}><LinkedText text={m.text} /></div>}
          </>
        ) : isImg ? (
          <div>
            <a href={m.media.url} target="_blank" rel="noreferrer" data-type={m.media.type} data-name={m.media.name}>
              <img src={m.media.url} alt={m.media.name || 'image'}
                style={{
                  maxWidth: 240, maxHeight: 280, width: 'auto', height: 'auto',
                  objectFit: 'contain', borderRadius: 12, display: 'block',
                }} />
            </a>
            <MediaActions media={m.media} onDownload={downloadMedia} onForward={onForward} />
            {m.text && (
              <div style={{
                marginTop: 4,
                padding: '6px 10px',
                borderRadius: 10,
                background: mine ? 'var(--blue, #C05621)' : 'var(--surface2)',
                color: mine ? '#fff' : 'var(--text)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                fontSize: 13,
              }}>
                <LinkedText text={m.text} />
              </div>
            )}
          </div>
        ) : m.media ? (
          <a
            href={m.media.url} rel="noreferrer" data-testid="media-link"
            download={m.media.name || undefined}
            onClick={(e) => { e.preventDefault(); downloadMedia(m.media); }}
            style={{ color: mine ? '#fff' : 'var(--blue)' }}
          >📎 {m.media.name || 'file'}</a>
        ) : (
          <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}><LinkedText text={m.text} /></span>
        )}
      </div>

      {reactions.length > 0 && (
        <div data-testid="reaction-row" style={{ margin: '-6px 6px 0', textAlign: mine ? 'right' : 'left' }}>
          <span style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '1px 6px', fontSize: 12 }}>
            {reactions.map(([, e]) => e).join(' ')} {reactions.length > 1 ? reactions.length : ''}
          </span>
        </div>
      )}

      <div style={{ fontSize: 9.5, color: 'var(--text3)', display: 'flex', alignItems: 'center', justifyContent: mine ? 'flex-end' : 'flex-start', gap: 6, margin: '2px 6px 0' }}>
        <span>
          {hhmm(m.timestamp)}
          {m.editedAt && !m.deleted ? ` · ${t('edited')}` : ''}
          {/* One tick sent, two when somebody has read it. */}
          {mine && !m.deleted ? (
            <span data-testid="tick" title={tickTitle}
              style={{ marginLeft: 4, color: seen ? 'var(--blue, #2563EB)' : 'var(--text3)' }}>
              {seen ? '✓✓' : '✓'}
            </span>
          ) : null}
        </span>
        {m.from === me && !m.deleted && m.text && !m.location && (
          <button
            type="button"
            data-testid="edit-btn"
            onClick={onEdit}
            title={t('edit')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--blue, #2563EB)', fontSize: 10, fontWeight: 600, padding: 0 }}
          >
            ✏️ {t('edit')}
          </button>
        )}
      </div>

      {menu && !m.deleted && (
        <div style={{
          position: 'absolute', top: 'calc(100% - 2px)', [mine ? 'right' : 'left']: 0, display: 'flex', gap: 2,
          background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: '2px 6px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.12)', zIndex: 10,
        }}>
          {QUICK_REACTIONS.map((e) => (
            <button key={e} data-testid="react-btn" onClick={() => onReact(e)} title={e}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, padding: '0 2px' }}>{e}</button>
          ))}
          <button className="btn btn-ghost btn-xs" data-testid="reply-btn" onClick={onReply}>↩</button>
          {/* Forwarding is offered on ANY message, not only your own:
              passing on what somebody else wrote is the normal case. */}
          {!m.deleted && onForward && (
            <button className="btn btn-ghost btn-xs" data-testid="forward-btn" onClick={onForward} title="Forward">↪</button>
          )}
          {/* In a group only an admin may pin, because a pin anyone can
              change is one nobody can rely on. */}
          {!m.deleted && onPin && canPin && (
            <button className="btn btn-ghost btn-xs" data-testid="pin-btn" onClick={onPin}
              title={m.pinnedAt ? 'Unpin' : 'Pin for everyone'}>
              {m.pinnedAt ? '📌̶' : '📌'}
            </button>
          )}
          {/* Work arrives in the group chat all day and then lives
              nowhere. Offered on anybody’s message, because the
              request almost always comes from somebody else. */}
          {!m.deleted && onMakeTask && (
            <button className="btn btn-ghost btn-xs" data-testid="make-task-btn" onClick={onMakeTask}
              title="Make a task out of this">📌</button>
          )}
          {m.from === me && <button className="btn btn-ghost btn-xs" data-testid="delete-btn" onClick={onDelete} title={t('del')}>🗑</button>}
        </div>
      )}
      </div>
    </div>
  );
}

const MAX_CHAT_BATCH = 10;

const GPS_TEXT = {
  add: { en: 'Add GPS location, date and time to the photo', hi: 'फोटो पर GPS लोकेशन, तारीख और समय जोड़ें', hinglish: 'Photo par GPS location, date aur time jodein', gu: 'ફોટા પર GPS લોકેશન, તારીખ અને સમય ઉમેરો', mr: 'फोटोवर GPS लोकेशन, तारीख आणि वेळ जोडा', mwr: 'फोटो माथे GPS लोकेशन, तारीख अर टेम जोड़ो' },
  finding: { en: 'Finding your location…', hi: 'लोकेशन ढूंढ रहे हैं…', hinglish: 'Location dhoondh rahe hain…', gu: 'લોકેશન શોધી રહ્યા છીએ…', mr: 'लोकेशन शोधत आहे…', mwr: 'लोकेशन ढूंढ रह्या हां…' },
  denied: { en: 'Location is blocked. Allow location for this website, then try again, or untick GPS to send without it.', hi: 'लोकेशन बंद है। इस वेबसाइट को लोकेशन की अनुमति दें और फिर कोशिश करें, या बिना लोकेशन भेजने के लिए GPS हटाएं।', hinglish: 'Location band hai. Is website ko location ki permission dein aur phir try karein, ya bina location bhejne ke liye GPS untick karein.', gu: 'લોકેશન બંધ છે. આ વેબસાઇટને લોકેશનની પરવાનગી આપી ફરી પ્રયાસ કરો, અથવા લોકેશન વગર મોકલવા GPS કાઢી નાખો.', mr: 'लोकेशन बंद आहे. या वेबसाइटला लोकेशनची परवानगी द्या आणि पुन्हा प्रयत्न करा, किंवा लोकेशनशिवाय पाठवण्यासाठी GPS काढा.', mwr: 'लोकेशन बंद है। इण वेबसाइट ने लोकेशन री इजाजत देवो अर फेर कोशिश करो, या बिना लोकेशन भेजण खातर GPS हटाओ।' },
  unavailable: { en: 'Could not find your location. Try again, or untick GPS to send without it.', hi: 'लोकेशन नहीं मिली। फिर कोशिश करें, या बिना लोकेशन भेजने के लिए GPS हटाएं।', hinglish: 'Location nahi mili. Phir try karein, ya bina location bhejne ke liye GPS untick karein.', gu: 'લોકેશન મળ્યું નહીં. ફરી પ્રયાસ કરો, અથવા લોકેશન વગર મોકલવા GPS કાઢી નાખો.', mr: 'लोकेशन मिळाले नाही. पुन्हा प्रयत्न करा, किंवा लोकेशनशिवाय पाठवण्यासाठी GPS काढा.', mwr: 'लोकेशन कोनी मिली। फेर कोशिश करो, या बिना लोकेशन भेजण खातर GPS हटाओ।' },
  oldPhoto: { en: 'This is an older photo, so your current location is not added to it.', hi: 'यह पुरानी फोटो है, इसलिए इस पर अभी की लोकेशन नहीं जोड़ी गई।', hinglish: 'Yeh purani photo hai, isliye is par abhi ki location nahi jodi gayi.', gu: 'આ જૂનો ફોટો છે, તેથી તેના પર હાલનું લોકેશન ઉમેર્યું નથી.', mr: 'हा जुना फोटो आहे, म्हणून यावर सध्याचे लोकेशन जोडलेले नाही.', mwr: 'आ पुराणी फोटो है, इण वास्ते इण माथे अबार री लोकेशन कोनी जोड़ी।' },
  retry: { en: 'Try again', hi: 'फिर कोशिश करें', hinglish: 'Phir try karein', gu: 'ફરી પ્રયાસ કરો', mr: 'पुन्हा प्रयत्न करा', mwr: 'फेर कोशिश करो' },
  rough: { en: 'This location is only approximate (±{m} m). Step outside or use a phone, then try again.', hi: 'यह लोकेशन सिर्फ़ अंदाज़न है (±{m} मी)। बाहर जाकर या फ़ोन से फिर कोशिश करें।', hinglish: 'Yeh location sirf andazan hai (±{m} m). Bahar jaakar ya phone se phir try karein.', gu: 'આ લોકેશન માત્ર અંદાજિત છે (±{m} મી). બહાર જઈને અથવા ફોનથી ફરી પ્રયાસ કરો.', mr: 'हे लोकेशन फक्त अंदाजे आहे (±{m} मी). बाहेर जाऊन किंवा फोनवरून पुन्हा प्रयत्न करा.', mwr: 'आ लोकेशन खाली अंदाजन है (±{m} मी)। बारै जा’र या फोन सूं फेर कोशिश करो।' },
};

/**
 * Live camera capture modal for Chat (works on desktop webcams & mobile).
 * Falls back cleanly to the native camera file picker (`capture="environment"`)
 * when `getUserMedia` is unavailable or permission is denied.
 */
export function CameraCaptureModal({ onCapture, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fallbackRef = useRef(null);
  const [facing, setFacing] = useState('environment');
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [capturedFile, setCapturedFile] = useState(null);
  const [sending, setSending] = useState(false);
  const gt = useT(GPS_TEXT);
  const [gps, setGps] = useState(true);
  const [gpsState, setGpsState] = useState('');   // '' | finding | denied | unavailable | oldPhoto
  const [stamped, setStamped] = useState(null);    // { file, url }
  const [attempt, setAttempt] = useState(0);
  const [roughBy, setRoughBy] = useState(0);
  const [gpsCheck, setGpsCheck] = useState(''), [gpsChecking, setGpsChecking] = useState(false);
  const checkGps = async () => {
    setGpsChecking(true); setGpsCheck('');
    try { const fix = await currentFix(); const lines = stampLines(Date.now(), fix); setGpsCheck(`GPS ready: ${lines[2]}. A fresh location is captured when the photo is stamped.`); }
    catch (failure) { setGpsCheck(failure?.message === 'denied' ? 'Location permission is blocked. Allow location access in browser/app settings, then retry.' : 'GPS unavailable. Check device location services and retry.'); }
    finally { setGpsChecking(false); }
  };

  // Decided once, when the photo arrives: a retry minutes later is still the same photo.
  const justTaken = useMemo(() => !!capturedFile && takenJustNow(capturedFile), [capturedFile]);

  /*
   * Stamp the photo as soon as there is one, so what is previewed is exactly
   * what will be sent. Send stays off until then: a photo the person believes
   * carries its location must not go out without it.
   */
  useEffect(() => {
    setStamped(null);
    setGpsState('');
    if (!capturedFile || !gps) return undefined;
    if (!justTaken) { setGpsState('oldPhoto'); return undefined; }
    let live = true;
    let url = '';
    setGpsState('finding');
    (async () => {
      try {
        const fix = await currentFix();
        const file = await stampPhoto(capturedFile, stampLines(capturedFile.lastModified, fix));
        if (!live) return;
        url = URL.createObjectURL(file);
        setStamped({ file, url });
        setGpsState(fix.coords.accuracy > ROUGH_M ? 'rough' : '');
        setRoughBy(Math.round(fix.coords.accuracy) || 0);
      } catch (e) {
        if (live) setGpsState(e?.message === 'denied' ? 'denied' : 'unavailable');
      }
    })();
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [capturedFile, justTaken, gps, attempt]);
  const waitingForGps = !!capturedFile && gps && !stamped && gpsState !== 'oldPhoto';

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      stopStream();
      setError('');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Live camera is not available in this browser.');
        return;
      }
      try {
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facing } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        if (!active) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        if (!active) return;
        setError(err?.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access or use the button below.'
          : 'Could not open the camera. You can still pick or capture a photo below.');
      }
    };
    if (!capturedFile) startCamera();
    return () => {
      active = false;
      stopStream();
    };
  }, [facing, capturedFile]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const snapPhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      stopStream();
      const file = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
      const url = URL.createObjectURL(blob);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(url);
      setCapturedFile(file);
    }, 'image/jpeg', 0.9);
  };

  const retake = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setCapturedFile(null);
  };

  const handleFallbackFile = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    stopStream();
    const url = URL.createObjectURL(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(url);
    setCapturedFile(file);
  };

  const sendPhoto = async () => {
    if (!capturedFile || sending || waitingForGps) return;
    setSending(true);
    try {
      await onCapture(stamped?.file || capturedFile);
      onClose();
    } catch (err) {
      showToast(err?.response?.data?.error || 'Could not send photo', 'error');
      setSending(false);
    }
  };

  return createPortal(
    <div
      data-testid="chat-camera-modal"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        background: 'rgba(0,0,0,.7)',
        zIndex: 1250,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => { if (!sending && e.target === e.currentTarget) onClose(); }}
    >
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 460, padding: 16, maxHeight: 'calc(100vh - 32px)', overflowY: 'auto' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
          <b style={{ fontSize: 15 }}>📷 Take Photo</b>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose} disabled={sending}><Icon name="X" size={14} /></button>
        </div>

        <input
          ref={fallbackRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={handleFallbackFile}
        />

        <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10, marginBottom: 10 }}><strong style={{ fontSize: 13 }}>Geo-tagging / GPS</strong>
        <label className="flex items-center gap-2" style={{ fontSize: 13, margin: '8px 0', cursor: 'pointer' }}>
          <input type="checkbox" checked={gps} disabled={sending} onChange={(e) => setGps(e.target.checked)} data-testid="camera-gps" />
          <Icon name="MapPin" className="crm-icon-inline" /> {gt('add')}
        </label>
        {gps && <><button className="btn btn-outline btn-xs" type="button" disabled={sending || gpsChecking} onClick={checkGps}>{gpsChecking ? 'Checking GPS…' : 'Check GPS location'}</button>{gpsCheck && <p role="status" style={{ fontSize: 12, margin: '8px 0 0' }}>{gpsCheck}</p>}<p style={{ fontSize: 11, margin: '8px 0 0', color: 'var(--text2)' }}>Coordinates, GPS accuracy, date and time are stamped onto newly captured photos. Camera and location permissions are required.</p></>}
        </div>
        {gpsState && (
          <div role="status" className="flex items-center gap-2" style={{ fontSize: 12.5, color: 'var(--text2)', marginBottom: 10 }}>
            <span className="flex-1">{gt(gpsState).replace('{m}', roughBy)}</span>
            {['denied', 'unavailable', 'rough'].includes(gpsState) && (
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setAttempt((n) => n + 1)}>{gt('retry')}</button>
            )}
          </div>
        )}

        {capturedFile ? (
          <div>
            <div style={{ background: '#000', borderRadius: 10, overflow: 'hidden', textAlign: 'center' }}>
              <img src={stamped?.url || previewUrl} alt="Captured preview" style={{ maxWidth: '100%', maxHeight: 360, objectFit: 'contain', display: 'block', margin: '0 auto' }} />
            </div>
            <div className="flex gap-2" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-ghost flex-1" onClick={retake} disabled={sending}>Retake</button>
              <button type="button" className="btn btn-primary flex-1" onClick={sendPhoto} disabled={sending || waitingForGps}>
                {sending ? 'Sending…' : 'Send Photo'}
              </button>
            </div>
          </div>
        ) : error ? (
          <div style={{ textAlign: 'center', padding: '18px 8px' }}>
            <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 12 }}>{error}</div>
            <div className="flex gap-2 justify-center">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => fallbackRef.current?.click()}>
                📷 Open Camera / Pick Photo
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
            </div>
          </div>
        ) : (
          <div>
            <div style={{ background: '#000', borderRadius: 10, overflow: 'hidden', position: 'relative' }}>
              <video ref={videoRef} autoPlay playsInline muted style={{ width: '100%', maxHeight: 360, objectFit: 'cover', display: 'block' }} />
            </div>
            <div className="flex gap-2" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
                title="Switch camera"
              >
                🔄 Flip
              </button>
              <button type="button" className="btn btn-primary flex-1" onClick={snapPhoto} data-testid="camera-capture-btn">
                📸 Capture
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => fallbackRef.current?.click()}>
                Upload
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function Composer({ onSend, t, replyTo, onCancelReply, editing, onCancelEdit, usersMap, mentionables }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingFiles, setPendingFiles] = useState([]); // [{ id, file, url, isImg }]
  const [sendProgress, setSendProgress] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  // Who has been named, by id. Held separately from the text because
  // the ids are what the server stores — see the send route for why it
  // refuses to parse "@ravi" itself when two people share a name.
  const [named, setNamed] = useState([]);
  const [picker, setPicker] = useState(false);

  // Editing loads the message into the box and focuses it; cancelling restores blank.
  useEffect(() => {
    setText(editing ? (editing.text || '') : '');
    if (editing) {
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clean up object URLs on unmount.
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

  const submit = async () => {
    const v = text.trim();
    if (!v && !pendingFiles.length) return;
    setBusy(true);
    try {
      // Only people still written into the line count. Naming somebody and
      // then deleting their name should not ping them.
      const stillThere = named.filter((u) => {
        const who = mentionables.find((p) => p.id === u);
        return who && v.includes(`@${userLabel(who)}`);
      });

      if (pendingFiles.length > 0 && !editing) {
        const total = pendingFiles.length;
        for (let i = 0; i < total; i++) {
          const item = pendingFiles[i];
          setSendProgress(total > 1 ? `Sending ${i + 1}/${total}…` : 'Sending…');
          const r = await uploadApi.upload(item.file);
          await onSend(
            i === 0 && v ? v : null,
            { url: r.url, type: r.type || item.file.type, name: item.file.name, size: item.file.size },
            i === 0 ? stillThere : undefined,
          );
        }
        clearPending();
      } else {
        await onSend(v, null, stillThere);
      }
      setText('');
      setNamed([]);
      setPicker(false);
    } catch (err) {
      showToast(err?.response?.data?.error || t('failed'), 'error');
    } finally {
      setSendProgress('');
      setBusy(false);
    }
  };

  const mention = (p) => {
    setText((x) => `${x}${x && !x.endsWith(' ') ? ' ' : ''}@${userLabel(p)} `);
    setNamed((n) => (n.includes(p.id) ? n : n.concat([p.id])));
    setPicker(false);
  };

  const sendVoice = async (blob, seconds) => {
    setBusy(true);
    try {
      /*
       * Deliberately no upload preset. The presets are image
       * transformations — handing an audio file the `photo` preset
       * would ask Cloudinary to resize something that has no width.
       */
      const file = new File([blob], `voice-${Date.now()}.webm`, { type: blob.type || 'audio/webm' });
      const r = await uploadApi.upload(file);
      await onSend(null, {
        url: r.url, type: r.type || file.type, name: file.name, size: file.size,
        voice: true, seconds,
      });
    } catch (err) {
      showToast(err.response?.data?.error || t('failed'), 'error');
    } finally { setBusy(false); }
  };

  const sendCameraFile = async (file) => {
    const r = await uploadApi.upload(file);
    await onSend(text.trim() || null, {
      url: r.url, type: r.type || file.type, name: file.name, size: file.size,
    });
    if (text.trim()) setText('');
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
      const added = files.slice(0, room).map((file) => ({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        isImg: String(file.type || '').startsWith('image/'),
        url: String(file.type || '').startsWith('image/') ? URL.createObjectURL(file) : '',
      }));
      if (files.length > room) {
        showToast(`Added first ${room} files (max ${MAX_CHAT_BATCH} at once)`, 'info');
      }
      return [...prev, ...added];
    });
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  return (
    <div style={{ borderTop: '1px solid var(--border)' }}>
      {/* Offered only where there is somebody to name: in a DM the other
          person is already reading it, so an @ there is just noise. */}
      {picker && mentionables.length > 0 && (
        <div data-testid="mention-picker" style={{ maxHeight: 160, overflowY: 'auto', borderBottom: '1px solid var(--border)', background: 'var(--surface2)' }}>
          {mentionables.map((p) => (
            <button key={p.id} type="button" data-testid="mention-option" onClick={() => mention(p)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', padding: '7px 12px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13 }}>
              <ChatAvatar src={p.avatar} name={userLabel(p)} size={22} />
              <span>@{userLabel(p)}</span>
            </button>
          ))}
        </div>
      )}

      {(replyTo || editing) && (
        <div data-testid="composer-banner" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', background: 'var(--surface2)' }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {editing ? (
              <>✏️ {t('edit')}: <span>{String(editing.text || '').slice(0, 60)}</span></>
            ) : (
              <>↩ {t('reply')} · <b>{userLabel(usersMap[replyTo.from])}</b>: {String(replyTo.text || '📎').slice(0, 60)}</>
            )}
          </div>
          <button aria-label="Cancel edit" className="btn btn-ghost btn-xs" onClick={editing ? onCancelEdit : onCancelReply}><Icon name="X" size={14} /></button>
        </div>
      )}

      {/* Staged multiple images / files preview strip */}
      {pendingFiles.length > 0 && (
        <div
          data-testid="chat-attachment-preview"
          style={{
            display: 'flex',
            gap: 8,
            padding: '8px 10px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--surface2)',
            overflowX: 'auto',
            alignItems: 'center',
          }}
        >
          {pendingFiles.map((item) => (
            <div
              key={item.id}
              style={{
                position: 'relative',
                flexShrink: 0,
                width: item.isImg ? 64 : 'auto',
                height: 64,
                maxWidth: item.isImg ? 64 : 150,
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: item.isImg ? 0 : '0 10px',
              }}
              title={item.file.name}
            >
              {item.isImg ? (
                <img src={item.url} alt={item.file.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              ) : (
                <span style={{ fontSize: 11.5, color: 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  📄 {item.file.name}
                </span>
              )}
              <button
                type="button"
                aria-label={`Remove ${item.file.name}`}
                onClick={() => removePending(item.id)}
                disabled={busy}
                style={{
                  position: 'absolute',
                  top: 2,
                  right: 2,
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'rgba(0,0,0,0.65)',
                  color: '#fff',
                  fontSize: 10,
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
              style={{ height: 64, flexShrink: 0, border: '1px dashed var(--border)', padding: '0 12px' }}
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              + Add
            </button>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, padding: 10, alignItems: 'center' }}>
        <label className="btn btn-ghost btn-sm" style={{ margin: 0, cursor: 'pointer' }} title="Attach images or files (multiple allowed)">
          📎
          <input
            ref={fileInputRef}
            type="file"
            multiple
            data-testid="chat-file-input"
            style={{ display: 'none' }}
            onChange={attach}
            disabled={busy || !!editing}
          />
        </label>
        {!editing && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            data-testid="chat-camera-btn"
            style={{ margin: 0 }}
            title="Take photo with camera"
            disabled={busy}
            onClick={() => setCameraOpen(true)}
          >
            📷
          </button>
        )}
        {!editing && <ShareLocation disabled={busy} onSend={(place) => onSend(null, null, undefined, place)} />}
        {mentionables.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" data-testid="mention-btn"
            onClick={() => setPicker((p) => !p)} title="Mention someone" disabled={busy}>@</button>
        )}
        {/* Half the shop types slowly in English and not at all in
            Hindi, so a fifteen-second note is the difference between an
            instruction being given and being skipped. Hidden entirely
            where the browser cannot record — see VoiceRecorder. */}
        <VoiceRecorder
          disabled={busy}
          onError={(msg) => showToast(msg, 'error')}
          onDone={sendVoice}
        />
        <textarea
          ref={inputRef}
          className="input"
          data-testid="chat-input"
          rows={Math.min(5, Math.max(1, text.split('\n').length))}
          style={{ flex: 1, resize: 'none', lineHeight: 1.4, paddingTop: 8, paddingBottom: 8, overflowY: 'auto' }}
          placeholder={pendingFiles.length ? 'Add a caption (optional)…' : `${t('typeMessage')} (Shift+Enter for new line)`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={paste}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
            if (e.key === 'Escape' && editing) { e.preventDefault(); onCancelEdit(); }
          }}
          disabled={busy}
        />
        <button
          className="btn btn-primary btn-sm"
          data-testid="chat-send"
          onClick={submit}
          disabled={busy || (!text.trim() && !pendingFiles.length)}
        >
          {sendProgress
            ? sendProgress
            : editing
              ? t('save')
              : pendingFiles.length > 1
                ? `${t('send')} (${pendingFiles.length})`
                : t('send')}
        </button>
      </div>

      {cameraOpen && (
        <CameraCaptureModal
          onCapture={sendCameraFile}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}

/**
 * Pick where a message is going.
 *
 * Deliberately multi-select: the usual reason to forward a customer's
 * artwork is that three people need it, and sending it three times over
 * is where somebody gets missed.
 */
export function ForwardModal({ message, convs, groups, usersMap, me, onClose, onDone }) {
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);

  // Groups you are in, plus people you already have a conversation with —
  // the places you can actually send to, rather than the whole staff list.
  const targets = useMemo(() => {
    const out = [];
    groups.forEach((g) => out.push({ key: `g:${g.id}`, to: g.id, isGroup: true, label: `👥 ${g.name || 'Group'}` }));
    convs.filter((c) => !c.isGroup && c.otherId && c.otherId !== me)
      .forEach((c) => out.push({ key: `d:${c.otherId}`, to: c.otherId, isGroup: false, label: userLabel(usersMap[c.otherId]) }));
    // The message's own conversation is left in: forwarding back into the
    // same thread is a real thing people do to re-surface something.
    return out;
  }, [convs, groups, usersMap, me]);

  const toggle = (key) => setPicked((p) => (p.includes(key) ? p.filter((x) => x !== key) : p.concat([key])));

  const send = async () => {
    if (!picked.length) return;
    setBusy(true);
    try {
      const chosen = targets.filter((x) => picked.includes(x.key)).map((x) => ({ to: x.to, isGroup: x.isGroup }));
      const r = await chatApi.forward(message.id, chosen);
      // The server reports what it refused rather than failing the lot, so
      // say so instead of claiming everything went.
      if (r && r.refused && r.refused.length) {
        showToast(`Sent to ${r.forwarded}; ${r.refused.length} could not be reached`, 'error');
      } else {
        showToast(`Forwarded to ${(r && r.forwarded) || chosen.length}`, 'success');
      }
      onDone();
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not forward', 'error');
    } finally { setBusy(false); }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 420, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}><Icon name="CornerUpRight" className="crm-icon-inline" /> Forward to…</h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 10, maxHeight: 48, overflow: 'hidden' }}>
          {message.text || '📎 attachment'}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 12 }}>
          {targets.map((x) => (
            <label key={x.key} data-testid="forward-target" className="flex items-center"
              style={{ gap: 8, padding: '6px 4px', cursor: 'pointer' }}>
              <input type="checkbox" checked={picked.includes(x.key)} onChange={() => toggle(x.key)} />
              <span style={{ fontSize: 13 }}>{x.label}</span>
            </label>
          ))}
          {targets.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text2)' }}>Nowhere to forward to yet.</div>
          ) : null}
        </div>

        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" data-testid="forward-send"
            disabled={busy || !picked.length} onClick={send}>
            {busy ? 'Sending…' : `Forward${picked.length ? ` (${picked.length})` : ''}`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Group settings: name, photo, members, admins, and the way out.
 *
 * None of this had a screen before. The endpoints to rename a group, change
 * its members and leave it all existed, so a group created with the wrong
 * name or the wrong people stayed that way — and the only admin was
 * whoever happened to create it, which locks a group the moment that
 * person is on leave.
 */
/**
 * Turning a chat line into a task.
 *
 * The task keeps a link back to the message, so whoever does it can read
 * the conversation around the request rather than the one line somebody
 * copied out.
 */
function MakeTaskModal({ message, people, usersMap, me, isMgr, onClose, onDone }) {
  const raw = String(message.text || '').trim();
  const firstLine = raw.split('\n')[0].trim();
  const [title, setTitle] = useState(
    firstLine.length > 90 ? `${firstLine.slice(0, 87)}…` : (firstLine || 'Task from chat'),
  );
  const [who, setWho] = useState(me);
  const maySee = useTaskScope(isMgr);
  const [when, setWhen] = useState(() => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10));
  const [time, setTime] = useState('19:00');
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!title.trim()) { showToast('Give the task a name', 'error'); return; }
    setBusy(true);
    try {
      await dailyTasksApi.fromMessage({
        messageId: message.id,
        assignedTo: who,
        title: title.trim(),
        date: when,
        deadlineTime: time,
        priority: urgent ? 'urgent' : 'normal',
      });
      showToast('Task made', 'success');
      onDone();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Could not make the task', 'error');
    } finally { setBusy(false); }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '48px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 440 }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}><Icon name="Pin" className="crm-icon-inline" /> Make this a task</h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>

        <div style={{ padding: '8px 10px', background: 'var(--surface2)', borderRadius: 8, marginBottom: 12, fontSize: 12 }}>
          <b>{userLabel(usersMap[message.from])}</b>
          <div style={{ color: 'var(--text2)', whiteSpace: 'pre-wrap', maxHeight: 90, overflowY: 'auto' }}>
            {raw || (message.media ? `📎 ${message.media.name || 'attachment'}` : '')}
          </div>
        </div>

        <div className="form-group">
          <label>Task</label>
          <input className="input" data-testid="mt-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 2 }}>
            The whole message is kept as the instructions, so nothing is lost here.
          </div>
        </div>

        <div className="form-group">
          <label>For</label>
          {/* Assigning to somebody else is a manager's call, so everyone
              else gets their own name and no dropdown to be refused at. */}
          {isMgr ? (
            <select className="input" data-testid="mt-who" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value={me}>Myself</option>
              {people.filter((p) => p.id !== me && maySee(p.id)).map((p) => (
                <option key={p.id} value={p.id}>{userLabel(p)}</option>
              ))}
            </select>
          ) : (
            <input className="input" data-testid="mt-who" value="Myself" disabled />
          )}
        </div>

        <div className="flex" style={{ gap: 8 }}>
          <div className="form-group" style={{ flex: 1 }}>
            <label>Day</label>
            <input type="date" className="input" data-testid="mt-date" value={when} onChange={(e) => setWhen(e.target.value)} />
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label>By</label>
            <input type="time" className="input" data-testid="mt-time" value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
        </div>

        <label className="flex items-center" style={{ gap: 6, fontSize: 13, marginBottom: 12, cursor: 'pointer' }}>
          <input type="checkbox" data-testid="mt-urgent" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
          Urgent
        </label>

        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" data-testid="mt-save" disabled={busy} onClick={save}>
            {busy ? 'Making…' : 'Make the task'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * The files in a conversation.
 *
 * What people look for in a shop chat is as often a FILE as a sentence —
 * "the artwork Asha sent", "woh rate list". Those messages have no text,
 * so the old text-only search could never find them however well you
 * remembered them.
 */
function MediaPanel({ convId, onClose, usersMap }) {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    let alive = true;
    // An empty q is allowed here — this is "show me the files", not a
    // search, so it must not be held to the two-character floor.
    chatApi.search(q.trim(), { kind: 'media', convId })
      .then((r) => { if (alive) setRows(Array.isArray(r) ? r : []); })
      .catch(() => { if (alive) setRows([]); });
    return () => { alive = false; };
  }, [q, convId]);

  return (
    <div data-testid="media-panel" style={{
      borderBottom: '1px solid var(--border)', background: 'var(--surface2)',
      maxHeight: 260, overflowY: 'auto', padding: '8px 10px',
    }}>
      <div className="flex items-center" style={{ gap: 8, marginBottom: 6 }}>
        <input
          className="input" data-testid="media-search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Search files in this chat…" style={{ flex: 1, height: 30, fontSize: 12 }}
        />
        <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
      </div>
      {rows === null ? (
        <div style={{ fontSize: 12, color: 'var(--text3)' }}>Loading…</div>
      ) : rows.length === 0 ? (
        <div data-testid="media-empty" style={{ fontSize: 12, color: 'var(--text3)' }}>
          {q.trim() ? 'No file here by that name.' : 'No files in this chat yet.'}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 4 }}>
          {rows.map((r) => {
            const md = r.media || {};
            const img = String(md.type || '').startsWith('image');
            return (
              <a
                key={r.id} href={md.url} rel="noreferrer" data-testid="media-item"
                // An image opens for viewing; anything else is saved, and has
                // to carry its own name to be openable afterwards.
                {...(img ? { target: '_blank', 'data-type': md.type, 'data-name': md.name } : {
                  download: md.name || undefined,
                  onClick: (e) => { e.preventDefault(); downloadMedia(md); },
                })}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '5px 6px',
                  background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8,
                  textDecoration: 'none', color: 'var(--text)', fontSize: 12,
                }}
              >
                <span style={{ width: 28, height: 28, borderRadius: 6, overflow: 'hidden', flexShrink: 0, background: 'var(--surface2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {img ? <img src={md.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : md.voice ? '🎤' : '📎'}
                </span>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {md.voice ? `Voice note${md.seconds ? ` · ${md.seconds}s` : ''}` : (md.name || 'file')}
                </span>
                <span style={{ fontSize: 10.5, color: 'var(--text3)', flexShrink: 0 }}>
                  {userLabel(usersMap[r.from])}
                </span>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}

function GroupSettingsModal({ group, people, usersMap, me, onClose, onSaved }) {
  const [name, setName] = useState(group.name || '');
  const [photo, setPhoto] = useState(group.photo || '');
  // An announcement group: everyone reads, only admins post.
  const [adminsOnly, setAdminsOnly] = useState(!!group.adminsOnly);
  const [members, setMembers] = useState(group.members || []);
  const [busy, setBusy] = useState(false);

  const owner = group.admin;
  const admins = useMemo(
    () => Array.from(new Set([owner, ...(group.admins || [])].filter(Boolean))),
    [owner, group.admins],
  );
  const iAmAdmin = admins.includes(me);

  const label = (id) => userLabel(usersMap[id] || { id });
  // Inactive members are not shown, but saving must not quietly drop them.
  const shownMembers = membersInUse(members, usersMap);

  const toggleMember = (id) => {
    if (id === owner) return;          // the owner is not removable here
    setMembers((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.concat([id])));
  };

  const pickPhoto = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true);
    try {
      // Through the same shrinking preset the rest of the app uses, so a
      // camera original does not become the group's avatar at full size.
      const r = await uploadApi.upload(f, 'photo');
      setPhoto(r.url);
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not upload', 'error');
    } finally { setBusy(false); }
  };

  const save = async () => {
    if (!name.trim()) { showToast('A group needs a name', 'error'); return; }
    setBusy(true);
    try {
      await chatApi.updateGroup(group.id, {
        name: name.trim(),
        photo: photo || null,
        adminsOnly,
        members,
      });
      showToast('Group updated', 'success');
      onSaved();
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not save', 'error');
    } finally { setBusy(false); }
  };

  const admin = async (uid, body, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    try {
      await chatApi.groupAdmins(group.id, { uid, ...body });
      onSaved();
    } catch (err) {
      showToast(err.response?.data?.error || 'Could not change admins', 'error');
    } finally { setBusy(false); }
  };

  const leave = async () => {
    if (!window.confirm(`Leave ${group.name || 'this group'}?`)) return;
    setBusy(true);
    try {
      await chatApi.leaveGroup(group.id);
      onSaved(true);
    } catch (err) {
      // The server refuses if you are the owner, which is the right answer
      // — a group left ownerless cannot be administered by anybody.
      showToast(err.response?.data?.error || 'Could not leave', 'error');
    } finally { setBusy(false); }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card" onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 460, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}><Icon name="Users" className="crm-icon-inline" /> Group settings</h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>

        <div className="flex items-center" style={{ gap: 12, marginBottom: 12 }}>
          <div style={{
            width: 56, height: 56, borderRadius: '50%', overflow: 'hidden', flexShrink: 0,
            background: 'var(--surface2)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 20, color: 'var(--text3)',
          }}>
            {photo
              ? <img src={photo} alt="" data-testid="group-photo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : '👥'}
          </div>
          {iAmAdmin ? (
            <div className="flex" style={{ gap: 6, flexWrap: 'wrap' }}>
              <label className="btn btn-xs btn-ghost" style={{ border: '1px solid var(--border)', cursor: 'pointer' }}>
                {photo ? 'Change photo' : 'Add photo'}
                <input type="file" accept="image/*" data-testid="group-photo-input"
                  style={{ display: 'none' }} onChange={pickPhoto} disabled={busy} />
              </label>
              {photo ? (
                <button type="button" className="btn btn-xs btn-ghost" data-testid="group-photo-clear"
                  style={{ border: '1px solid var(--border)' }} onClick={() => setPhoto('')}>Remove</button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="form-group">
          <label>Group name</label>
          <input className="input" data-testid="group-name" value={name} disabled={!iAmAdmin}
            onChange={(e) => setName(e.target.value)} />
        </div>

        {/* Restricts posting, never reading: every member still sees the
            group, which is what separates this from removing them. */}
        <label className="flex items-center"
          style={{ gap: 8, fontSize: 13.5, margin: '2px 0 12px', cursor: iAmAdmin ? 'pointer' : 'default' }}>
          <input type="checkbox" data-testid="group-admins-only"
            checked={adminsOnly} disabled={!iAmAdmin}
            onChange={(e) => setAdminsOnly(e.target.checked)} />
          <span>
            Only admins can send messages
            <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text2)' }}>
              Everyone still reads the group
            </span>
          </span>
        </label>

        <div className="form-group">
          <label>Members ({shownMembers.length})</label>
          <div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
            {shownMembers.map((id) => (
              <div key={id} data-testid="group-member" className="flex items-center justify-between"
                style={{ gap: 8, padding: '7px 10px', borderBottom: '1px solid var(--border)' }}>
                <span style={{ fontSize: 13, minWidth: 0 }}>
                  {label(id)}
                  {id === owner ? <span className="badge badge-amber" style={{ marginLeft: 6 }}>Owner</span> : null}
                  {id !== owner && admins.includes(id)
                    ? <span className="badge badge-blue" data-testid="group-admin-badge" style={{ marginLeft: 6 }}>Admin</span>
                    : null}
                </span>
                {iAmAdmin ? (
                  <span className="flex" style={{ gap: 4, flexWrap: 'wrap' }}>
                    {id !== owner && !admins.includes(id) ? (
                      <button type="button" className="btn btn-xs btn-ghost" data-testid="group-promote"
                        style={{ border: '1px solid var(--border)' }} disabled={busy}
                        onClick={() => admin(id, {})}>Make admin</button>
                    ) : null}
                    {id !== owner && admins.includes(id) ? (
                      <button type="button" className="btn btn-xs btn-ghost" data-testid="group-demote"
                        style={{ border: '1px solid var(--border)' }} disabled={busy}
                        onClick={() => admin(id, { remove: true })}>Remove admin</button>
                    ) : null}
                    {id !== owner && me === owner ? (
                      <button type="button" className="btn btn-xs btn-ghost" data-testid="group-transfer"
                        style={{ border: '1px solid var(--border)' }} disabled={busy}
                        onClick={() => admin(id, { transfer: true },
                          `Hand ${label(id)} ownership of this group? You stay an admin.`)}>
                        Hand over
                      </button>
                    ) : null}
                    {id !== owner ? (
                      <button type="button" className="btn btn-xs btn-ghost" data-testid="group-remove-member"
                        style={{ border: '1px solid var(--border)', color: 'var(--red)' }}
                        onClick={() => toggleMember(id)}>Remove</button>
                    ) : null}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        {iAmAdmin ? (
          <div className="form-group">
            <label>Add someone</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {people.filter((p) => !members.includes(p.id)).map((p) => (
                <button type="button" key={p.id} className="btn btn-xs btn-ghost" data-testid="group-add-member"
                  style={{ border: '1px solid var(--border)' }} onClick={() => toggleMember(p.id)}>
                  + {userLabel(p)}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex" style={{ gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost" data-testid="group-leave" disabled={busy}
            style={{ border: '1px solid var(--border)', color: 'var(--red)' }} onClick={leave}>
            Leave group
          </button>
          <span className="flex" style={{ gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
            {iAmAdmin ? (
              <button type="button" className="btn btn-primary" data-testid="group-save" disabled={busy} onClick={save}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            ) : null}
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function NewGroupModal({ people, onClose, onCreated, t }) {
  const [name, setName] = useState('');
  const [members, setMembers] = useState([]);
  const [busy, setBusy] = useState(false);

  const toggle = (id) => setMembers((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  const create = async () => {
    if (!name.trim()) return showToast(t('nameRequired'), 'error');
    if (!members.length) return showToast(t('pickMembers'), 'error');
    setBusy(true);
    try {
      const g = await chatApi.createGroup({ name: name.trim(), members });
      showToast(t('groupCreated'), 'success');
      onCreated(g);
    } catch (e) {
      showToast(e.response?.data?.error || t('failed'), 'error');
    } finally { setBusy(false); }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 420, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', padding: 18, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.35)' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('newGroupTitle')}</h3>
          <button aria-label="Close"
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={onClose}
            style={{ fontSize: 16, lineHeight: 1, padding: '4px 8px' }}
          >
            <Icon name="X" size={14} />
          </button>
        </div>
        <div className="form-group">
          <label>{t('groupName')}</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <div style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, marginBottom: 10 }}>
          {people.map((u) => (
            <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid var(--border)' }}>
              <input type="checkbox" checked={members.includes(u.id)} onChange={() => toggle(u.id)} />
              <span style={{ fontSize: 13 }}>{userLabel(u)}</span>
              <span style={{ fontSize: 11, color: 'var(--text3)', marginLeft: 'auto' }}>{u.role || ''}</span>
            </label>
          ))}
        </div>
        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost btn-sm" onClick={onClose} disabled={busy}>{t('cancel')}</button>
          <button className="btn btn-primary btn-sm" onClick={create} disabled={busy}>{t('create')}</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Realtime data shim — Socket.IO + REST, replacing the Firebase client SDK.
 *
 * Keeps the SAME `ref()` / `onValue()` API the pages already use, so porting a
 * page is a one-line import change:
 *
 *     // before
 *     import { ref, onValue } from 'firebase/database';
 *     import { db } from '../services/firebase';
 *     // after
 *     import { ref, onValue, db } from '../services/realtime';
 *
 * onValue() loads the current value over the authenticated REST API, then
 * re-loads whenever the server emits a `data:change` for an overlapping path.
 * When a whole collection is being watched and the change names the record
 * (`data:change` carries { id }, or the path ends in it), only that record is
 * fetched and patched in: one small request instead of re-downloading the
 * collection (for jobs, every job ever created).
 * The callback receives a Firebase-like snapshot: { val(), exists() }.
 *
 * NOTE: this shim only serves the generic /api/db/<collection> collections.
 * Chat (mpw/chat/*) is REST-only — use chatApi (services/api.js), NOT ref()/onValue().
 */
import { io } from 'socket.io-client';
import api from './api';

// Default: same origin (Vite proxies /socket.io to the backend in dev).
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;

export const socket = io(SOCKET_URL, {
  // Don't connect immediately on import — authSocket() connects after login so
  // unauthenticated pages (Login, Signup, Pay link) don't open a socket at all.
  autoConnect: false,
  transports: ['websocket', 'polling'],
});

/*
 * A screen reloads on `connect`, for changes made while it was cut off. The
 * very first connection comes a moment after the page opens, when the screen
 * has only just asked: it is left alone then, or everything loads twice. The
 * server sends the changes of the last seconds to whoever connects.
 */
const JUST_ASKED_MS = 5000;
const connectListeners = new Map(); // fn → when it was added
let connectedBefore = false;
const addListener = socket.on.bind(socket);
const dropListener = socket.off.bind(socket);
socket.on = (event, fn) => {
  if (event === 'connect') connectListeners.set(fn, Date.now()); else addListener(event, fn);
  return socket;
};
socket.off = (event, fn) => {
  if (event === 'connect') connectListeners.delete(fn); else dropListener(event, fn);
  return socket;
};
addListener('connect', () => {
  const first = !connectedBefore;
  connectedBefore = true;
  for (const [fn, added] of [...connectListeners]) if (!first || Date.now() - added > JUST_ASKED_MS) fn();
});

/*
 * Lists seen a moment ago, shown at once on the next visit while the server is
 * asked again. One is kept only while the live connection has reported every
 * change to it, so nothing shown this way is known to be old.
 */
const KEEP_MOST = 8;
const keptLists = new Map(); // url → data
const changeCount = new Map(); // collection → changes heard so far
let timesLost = 0;             // …and times the connection was lost
const heardSoFar = (collection) => `${timesLost}/${changeCount.get(collection) || 0}`;
const collectionOf = (path) => String(path || '').replace(/^mpw\//, '').split('/')[0];
const forget = (collection) => { for (const url of keptLists.keys()) if (!collection || url.split(/[/?]/)[2] === collection) keptLists.delete(url); };
function keepList(url, data) {
  keptLists.delete(url); keptLists.set(url, data);
  if (keptLists.size > KEEP_MOST) keptLists.delete(keptLists.keys().next().value);
}
addListener('data:change', (msg) => {
  const collection = collectionOf(msg && msg.path);
  changeCount.set(collection, (changeCount.get(collection) || 0) + 1);
  forget(collection);
});
addListener('disconnect', () => { timesLost += 1; forget(); });

// Marker object so existing `ref(db, path)` calls still read naturally.
export const db = { __backend: 'mongo-rest' };

export function ref(_db, path) {
  // Supports both ref(db, 'mpw/x') and ref('mpw/x')
  const p = typeof _db === 'string' ? _db : path;
  return { path: String(p) };
}

function parsePath(path) {
  const clean = String(path).replace(/^\/+|\/+$/g, '').replace(/^mpw\//, '');
  const parts = clean.split('/');
  return { collection: parts[0], id: parts[1] || null, clean };
}

// More changed records than this in one burst → reload the collection instead.
const MAX_PATCH = 15;

/**
 * @param {object} refObj  ref(db, 'mpw/<collection>')
 * @param {function} cb    called with a Firebase-like snapshot
 * @param {object} [opts]
 * @param {string[]} [opts.fields]  only these fields of each record.
 *   A list screen draws a number, a party, a date and a total; the line
 *   items are read only when a document is opened. On a real tenant the
 *   invoices collection is 1.15 MB of JSON and 88% of it is items the list
 *   never looks at — fetched again on every visit to every accounting
 *   screen. Naming the fields makes that ~140 KB. The single-record patch
 *   fetch asks for the same fields, so a changed row comes back in the same
 *   shape as the rest and a list never ends up part slim, part fat.
 *   Anything that opens or edits a document must load it by id itself.
 * @param {boolean} [opts.signal]  only say that something changed: nothing is
 *   downloaded, and `cb` is not called until it does.
 */
export function onValue(refObj, cb, opts = {}) {
  const path = refObj && refObj.path ? refObj.path : String(refObj);
  const { collection, id, clean } = parsePath(path);
  const fieldsQ = Array.isArray(opts.fields) && opts.fields.length
    ? `?fields=${encodeURIComponent(opts.fields.join(','))}`
    : '';
  const listUrl = `/db/${collection}` + fieldsQ;
  let current = null;
  let active = true;
  let seq = 0;          // guards against out-of-order responses
  let pendingTimer = null;

  let fullInFlight = false;  // a full load has been sent and not yet applied

  // Hand over what we hold, and keep it for the next visit if it is a list and
  // nothing in it changed while it was on its way.
  function deliver(changesBefore) {
    if (!id && current && socket.connected && changesBefore === heardSoFar(collection)) keepList(listUrl, current);
    cb({ val: () => current, exists: () => current != null });
  }

  async function doLoad() {
    if (opts.signal) { cb({ val: () => null, exists: () => false }); return; }
    const mySeq = ++seq;
    const changesBefore = heardSoFar(collection);
    fullInFlight = true;
    let data = null;
    try {
      const url = (id ? `/db/${collection}/${id}` : `/db/${collection}`) + fieldsQ;
      const res = await api.get(url);
      data = res.data;
    } catch (e) {
      // not found / unauthorized → null, like Firebase. No answer at all →
      // what is already on screen stays there.
      data = e && !e.response && current ? current : null;
    }
    // Ignore a stale response if a newer load was issued meanwhile.
    if (!active || mySeq !== seq) return;
    fullInFlight = false;
    current = data;
    deliver(changesBefore);
  }

  // Coalesce bursts of change events into a single fetch. Changes that name a
  // record collect their ids; any change that doesn't forces a full reload.
  let pendingIds = new Set();
  let needFull = false;
  function scheduleLoad(changedId) {
    if (changedId && !id) pendingIds.add(changedId);
    else needFull = true;
    if (pendingTimer) return;
    pendingTimer = setTimeout(flush, 60);
  }

  async function flush() {
    pendingTimer = null;
    const ids = [...pendingIds];
    const full = needFull;
    pendingIds = new Set();
    needFull = false;
    // A full reload is cheaper than many single fetches, and needed when we
    // have nothing yet to patch.
    // A full load already on its way was sent before these changes and may not
    // include them; one sent now will.
    if (full || fullInFlight || !ids.length || ids.length > MAX_PATCH || !current || typeof current !== 'object') {
      doLoad();
      return;
    }
    // Not a new seq: a full load issued while this patch is in flight was sent
    // after the change, so it already has it and this patch is dropped.
    const mySeq = seq;
    const changesBefore = heardSoFar(collection);
    const results = await Promise.all(ids.map(async (rid) => {
      try {
        const res = await api.get(`/db/${collection}/${encodeURIComponent(rid)}` + fieldsQ);
        return [rid, res.data];
      } catch (e) {
        // 404 = deleted; anything else = unknown, so fall back to a reload.
        return [rid, e && e.response && e.response.status === 404 ? null : undefined];
      }
    }));
    if (!active || mySeq !== seq) return;
    if (results.some(([, d]) => d === undefined)) { doLoad(); return; }
    const next = { ...current };
    for (const [rid, d] of results) {
      if (d == null) delete next[rid]; else next[rid] = d;
    }
    current = next;
    deliver(changesBefore);
  }

  if (!opts.signal) {
    const kept = !id && socket.connected ? keptLists.get(listUrl) : null;
    // After this call returns, as an answer from the server would be.
    if (kept) queueMicrotask(() => { if (active && !current) { current = kept; cb({ val: () => current, exists: () => true }); } });
    doLoad(); // initial value, immediately
  }

  const onChange = (msg) => {
    const cp = String((msg && msg.path) || '').replace(/^mpw\//, '');
    if (
      cp === clean ||
      cp === collection ||
      cp.startsWith(clean + '/') ||
      clean.startsWith(cp + '/')
    ) {
      // The changed record: sent as `id`, or the path's second segment.
      const parts = cp.split('/');
      const changedId = (msg && msg.id) || (parts[0] === collection && parts.length === 2 ? parts[1] : null);
      scheduleLoad(changedId ? String(changedId) : null);
    }
  };
  socket.on('data:change', onChange);

  // Re-sync on reconnect — changes emitted while disconnected are otherwise lost.
  const onReconnect = () => { if (active) doLoad(); };
  socket.on('connect', onReconnect);

  // Unsubscribe (matches the function Firebase's onValue returns).
  return () => {
    active = false;
    if (pendingTimer) clearTimeout(pendingTimer);
    socket.off('data:change', onChange);
    socket.off('connect', onReconnect);
  };
}

// Socket.IO sends these credentials in the handshake on every connection,
// including automatic reconnects after a network change.
export function authSocket(token) {
  if (socket.auth?.token !== token) forget();
  if (!token) {
    socket.disconnect();
    socket.auth = {};
    return;
  }
  if (socket.auth?.token !== token) {
    socket.disconnect();
    socket.auth = { token };
  }
  if (!socket.active) socket.connect();
}

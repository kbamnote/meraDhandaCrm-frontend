/**
 * The chat this person had open, and where in it they were reading, so it opens
 * there again. Shared by the chat page and the floating chat, and kept per
 * person on this device: only two ids, never what anybody wrote.
 */
import { useEffect, useRef } from 'react';

const key = (me) => `meradhanda:last-chat:${me || 'guest'}`;

export function lastChat(me) {
  try {
    const saved = JSON.parse(localStorage.getItem(key(me)));
    return saved && typeof saved.convId === 'string' ? saved : null;
  } catch { return null; }
}
export function rememberChat(me, convId, at = null) {
  try { localStorage.setItem(key(me), JSON.stringify({ convId, at })); } catch { /* it opens on the list instead */ }
}
export function forgetChat(me) {
  try { localStorage.removeItem(key(me)); } catch { /* nothing kept, nothing to forget */ }
}

const NEAR_END = 80;
const scrollerOf = (el) => {
  for (let box = el?.parentElement; box; box = box.parentElement) {
    if (/auto|scroll/.test(window.getComputedStyle(box).overflowY)) return box;
  }
  return null;
};
const topMessage = (box) => {
  const top = box.getBoundingClientRect().top;
  const row = [...box.querySelectorAll('[data-message-id]')].find((el) => el.getBoundingClientRect().bottom > top + 4);
  return row ? row.dataset.messageId : null;
};

/**
 * Opens a conversation where it was left, and otherwise at the newest message.
 * After that it follows new messages only while the reader is at the end, or
 * has just written one: being pulled away from an old message is worse than
 * having to scroll down.
 */
export function useChatScroll({ me, convId, messages, endRef }) {
  const seen = useRef({ ready: false, near: true, last: null });
  useEffect(() => { seen.current = { ready: false, near: true, last: null }; }, [convId]);

  const loaded = messages.length > 0;
  useEffect(() => {
    const box = convId && loaded ? scrollerOf(endRef.current) : null;
    if (!box) return undefined;
    let timer = null;
    const save = () => {
      timer = null;
      if (seen.current.ready) rememberChat(me, convId, seen.current.near ? null : topMessage(box));
    };
    const onScroll = () => {
      seen.current.near = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_END;
      if (!timer) timer = setTimeout(save, 150);
    };
    box.addEventListener('scroll', onScroll, { passive: true });
    return () => { clearTimeout(timer); box.removeEventListener('scroll', onScroll); };
  }, [me, convId, loaded, endRef]);

  useEffect(() => {
    // Not every place that draws this page can scroll, and a throw here would
    // take the whole conversation down with it.
    const end = endRef.current;
    if (!convId || !messages.length || typeof end?.scrollIntoView !== 'function') return;
    const newest = messages[messages.length - 1];
    const state = seen.current;
    if (!state.ready) {
      state.ready = true;
      const saved = lastChat(me);
      const at = saved?.convId === convId ? saved.at : null;
      const row = at && [...(scrollerOf(end)?.querySelectorAll('[data-message-id]') || [])].find((el) => el.dataset.messageId === at);
      state.near = !row;
      (row || end).scrollIntoView({ block: row ? 'start' : 'end' });
    } else if (state.near || (newest.id !== state.last && newest.from === me)) {
      end.scrollIntoView({ behavior: 'smooth' });
    }
    state.last = newest.id;
  }, [me, convId, messages, endRef]);
}

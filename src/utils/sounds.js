/**
 * The sounds for a job pop-up and a new chat message.
 *
 * Made in the browser, so there are no audio files to load. The choice belongs
 * to the computer rather than the account: a shared counter wants it loud, the
 * same person's desk may not.
 */
export const TONES = ['ring', 'bell', 'chime', 'pop', 'none'];
const DEFAULTS = { popup: 'ring', chat: 'pop' };

// [frequency, start, length] in Hz and seconds.
const ringOnce = (at) => [0, 0.1, 0.2, 0.3].flatMap((d, i) => [[i % 2 ? 1175 : 880, at + d, 0.12]]);
const NOTES = {
  ring: { wave: 'triangle', notes: [...ringOnce(0), ...ringOnce(0.75), ...ringOnce(1.5)] },
  bell: { wave: 'sine', notes: [[1047, 0, 1.1], [2093, 0, 0.5], [784, 0.45, 1.3], [1568, 0.45, 0.5]] },
  chime: { wave: 'sine', notes: [[659, 0, 0.5], [784, 0.16, 0.5], [1047, 0.32, 0.8]] },
  pop: { wave: 'sine', notes: [[740, 0, 0.14], [1109, 0.11, 0.24]] },
};
const VOLUME = 0.35;

const keyOf = (kind) => `md_sound_${kind}`;
export function toneFor(kind) {
  try { const v = localStorage.getItem(keyOf(kind)); if (TONES.includes(v)) return v; } catch { /* blocked storage */ }
  return DEFAULTS[kind];
}
export function setTone(kind, tone) {
  try { localStorage.setItem(keyOf(kind), tone); } catch { /* it still plays, the choice is not kept */ }
}

let ctx = null;
let playing = [];
function audio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!ctx && Ctx) ctx = new Ctx();
  return ctx;
}

// Browsers keep a page silent until it is clicked or typed in once, so the first
// touch gets the sound ready for whatever arrives later.
function unlock() {
  try { const a = audio(); if (a && a.state !== 'running') a.resume()?.catch?.(() => {}); } catch { /* no audio here */ }
}
if (typeof window !== 'undefined') ['pointerdown', 'keydown'].forEach((e) => window.addEventListener(e, unlock, { once: true, capture: true }));

export function stopSound() {
  playing.forEach((o) => { try { o.stop(); } catch { /* already over */ } });
  playing = [];
}

export async function playTone(tone) {
  const sound = NOTES[tone];
  if (!sound) return false;
  try {
    const a = audio();
    if (!a) return false;
    if (a.state !== 'running') {
      // Still locked: stay silent, rather than ringing late at the next click.
      await Promise.race([a.resume(), new Promise((r) => setTimeout(r, 300))]);
      if (a.state !== 'running') return false;
    }
    const now = a.currentTime + 0.02;
    playing.push(...sound.notes.map(([freq, at, length]) => {
      const osc = a.createOscillator(); const gain = a.createGain();
      osc.type = sound.wave; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + at);
      gain.gain.exponentialRampToValueAtTime(VOLUME, now + at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + length);
      osc.connect(gain); gain.connect(a.destination);
      osc.onended = () => { playing = playing.filter((o) => o !== osc); };
      osc.start(now + at); osc.stop(now + at + length + 0.02);
      return osc;
    }));
    return true;
  } catch { return false; }
}

// How long another tab may take to notice the same thing. Not for ever: a job
// still late tomorrow should be heard again.
const SAME_MS = 2 * 60000;

/** `id` names what arrived, so two open tabs do not both ring for it. */
export function playSound(kind, id) {
  const tone = toneFor(kind);
  if (tone === 'none') return;
  if (id) {
    try {
      const [last, at] = JSON.parse(localStorage.getItem(`${keyOf(kind)}_last`) || '[]');
      if (last === String(id) && Date.now() - at < SAME_MS) return;
      localStorage.setItem(`${keyOf(kind)}_last`, JSON.stringify([String(id), Date.now()]));
    } catch { /* blocked storage: it may ring in both */ }
  }
  playTone(tone);
}

// The newest message known in each conversation, per person signed in.
let known = null; let knownFor = null;

/** Give it each conversation list as it loads; it rings for somebody else's new message. */
export function ringForNewChats(conversations, me) {
  if (!me || !Array.isArray(conversations)) return;
  const first = knownFor !== me;
  if (first) { known = new Map(); knownFor = me; }
  let newest = null;
  conversations.forEach(({ convId, lastMessage: m }) => {
    if (!m) return;
    const at = Number(m.timestamp) || 0;
    // An older time means the newest one was deleted, which is not a message.
    if (at <= (known.get(convId) || 0)) return;
    known.set(convId, at);
    if (!first && m.from !== me && !m.deleted && at > (newest?.at || 0)) newest = { at, id: m.id };
  });
  if (newest) playSound('chat', newest.id || newest.at);
}

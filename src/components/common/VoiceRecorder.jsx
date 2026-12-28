/**
 * A voice note.
 *
 * Half the shop types slowly in English and not at all in Hindi, so a
 * fifteen-second voice note is the difference between an instruction
 * being given and being skipped.
 *
 * Two things this guards that are easy to get wrong:
 *
 *  - The microphone track is stopped on every exit path, including
 *    cancel and unmount. A MediaStream left running keeps the browser's
 *    recording indicator lit, which to the person using it looks like
 *    the app is listening to them.
 *  - It is not offered where it cannot work. getUserMedia needs a
 *    secure context, and the shop reaches this over plain http on the
 *    LAN, where the API is simply absent — so the control is hidden
 *    rather than shown and then failing on tap.
 */
import Icon from './Icon';
import { useEffect, useRef, useState, useCallback } from 'react';

export const canRecord = () => !!(
  typeof navigator !== 'undefined'
  && navigator.mediaDevices
  && typeof navigator.mediaDevices.getUserMedia === 'function'
  && typeof window !== 'undefined'
  && typeof window.MediaRecorder === 'function'
);

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// Past a couple of minutes it is a phone call, not a note, and nobody
// listens to the whole thing anyway.
const MAX_SECONDS = 120;

export default function VoiceRecorder({ onDone, onError, disabled }) {
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const rec = useRef(null);
  const stream = useRef(null);
  const chunks = useRef([]);
  const timer = useRef(null);
  const keep = useRef(true);

  const release = useCallback(() => {
    if (timer.current) { clearInterval(timer.current); timer.current = null; }
    if (stream.current) {
      // Every track, or the indicator stays lit.
      stream.current.getTracks().forEach((tr) => tr.stop());
      stream.current = null;
    }
    rec.current = null;
    setRecording(false);
    setSecs(0);
  }, []);

  // Unmounting mid-recording must not leave the microphone open, and must not
  // send: opening another chat is not pressing Send.
  useEffect(() => () => { keep.current = false; release(); }, [release]);

  const start = async () => {
    if (!canRecord()) return;
    keep.current = true;
    chunks.current = [];
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = st;
      const mr = new window.MediaRecorder(st);
      rec.current = mr;
      mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.current.push(e.data); };
      mr.onstop = () => {
        const seconds = secsRef.current;
        const blob = new Blob(chunks.current, { type: chunks.current[0]?.type || 'audio/webm' });
        release();
        // A tap that starts and stops in the same instant is a misfire,
        // not a note — sending it would put a 0-second bubble in the
        // thread that nobody can play.
        if (keep.current && blob.size > 0 && seconds >= 1) {
          onDone(blob, seconds);
        }
      };
      mr.start();
      setRecording(true);
      setSecs(0);
      timer.current = setInterval(() => {
        setSecs((p) => {
          const next = p + 1;
          if (next >= MAX_SECONDS && rec.current && rec.current.state === 'recording') {
            rec.current.stop();
          }
          return next;
        });
      }, 1000);
    } catch (e) {
      release();
      // Denying the microphone is a choice, not a fault, so it is said
      // plainly rather than as an error.
      if (onError) {
        onError(e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
          ? 'Microphone permission was not given'
          : 'Could not start recording');
      }
    }
  };

  // The timer's value at the moment stop fires, without making `onstop`
  // depend on a state value it closed over at mount.
  const secsRef = useRef(0);
  useEffect(() => { secsRef.current = secs; }, [secs]);

  const stop = (keepIt) => {
    keep.current = keepIt;
    if (rec.current && rec.current.state === 'recording') rec.current.stop();
    else release();
  };

  if (!canRecord()) return null;

  if (!recording) {
    return (
      <button
        type="button" className="btn btn-ghost btn-sm" data-testid="voice-start"
        onClick={start} disabled={disabled} title="Record a voice note"
      >
        🎤
      </button>
    );
  }

  return (
    <span className="flex items-center" data-testid="voice-recording" style={{ gap: 6 }}>
      <span style={{
        width: 8, height: 8, borderRadius: '50%', background: 'var(--red)', flexShrink: 0,
      }} />
      <span style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums', minWidth: 34 }}>{mmss(secs)}</span>
      <button aria-label="Cancel" type="button" className="btn btn-ghost btn-xs" data-testid="voice-cancel"
        onClick={() => stop(false)} title="Throw it away"><Icon name="X" size={14} /></button>
      <button type="button" className="btn btn-primary btn-xs" data-testid="voice-send"
        onClick={() => stop(true)} title="Send">Send</button>
    </span>
  );
}

/** Plays a voice note, with its length shown before it has loaded. */
export function VoiceBubble({ media, mine }) {
  const secs = Number(media.seconds) || 0;
  return (
    <span className="flex items-center" data-testid="voice-bubble" style={{ gap: 8 }}>
      <audio
        controls preload="none" src={media.url}
        style={{ height: 32, maxWidth: 190 }}
      />
      {secs ? (
        <span style={{ fontSize: 11, opacity: .75, color: mine ? '#fff' : 'var(--text3)' }}>
          {mmss(secs)}
        </span>
      ) : null}
    </span>
  );
}

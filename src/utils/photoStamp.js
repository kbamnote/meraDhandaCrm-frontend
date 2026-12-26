/**
 * Writing the place and time onto a photo taken in chat.
 *
 * The stamp is drawn into the picture itself, the same as the phone app does,
 * so it is still there after the photo is forwarded or downloaded and the
 * server needs no new fields.
 */
const TIME = {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true,
};
const photoTime = (ms) => `${new Date(ms).toLocaleString('en-IN', TIME)} IST`;

/** A photo older than this was not taken just now, so "here" is not its place. */
const FRESH_MS = 2 * 60000;

/**
 * Whether a file was taken just now. The camera button also opens a plain file
 * picker on a computer, and stamping today's location on last month's photo
 * would be a false record.
 */
export function takenJustNow(file, now = Date.now()) {
  return Number.isFinite(file?.lastModified) && Math.abs(now - file.lastModified) <= FRESH_MS;
}

/** Close enough to stop looking, and too far out to call a place. In metres. */
const EXACT_M = 20;
export const ROUGH_M = 100;
const LOOK_MS = 12000;
const GIVE_UP_MS = 25000;

/**
 * Where this device is at this moment. `maximumAge: 0` because a remembered
 * position belongs to wherever the person was before.
 *
 * The first answer a phone gives is a guess from nearby towers, often hundreds
 * of metres out; the GPS itself takes some seconds more. So it keeps listening
 * and hands back the closest answer: at once when that is within EXACT_M, else
 * the best one there was after `look` ms.
 * Rejects with 'denied' or 'unavailable'.
 */
export function currentFix({ look = LOOK_MS, giveUp = GIVE_UP_MS } = {}) {
  return new Promise((resolve, reject) => {
    const geo = navigator.geolocation;
    if (!geo) return reject(new Error('unavailable'));
    const options = { enableHighAccuracy: true, timeout: giveUp, maximumAge: 0 };
    const why = (e) => new Error(e?.code === 1 ? 'denied' : 'unavailable');
    if (typeof geo.watchPosition !== 'function') {
      geo.getCurrentPosition(resolve, (e) => reject(why(e)), options);
      return undefined;
    }
    let best = null;
    let watch = null;
    let over = false;
    const timers = [];
    const finish = (settle) => {
      if (over) return;
      over = true;
      timers.forEach(clearTimeout);
      if (watch !== null) geo.clearWatch(watch);
      settle();
    };
    const metres = (fix) => (Number.isFinite(fix.coords?.accuracy) ? fix.coords.accuracy : Infinity);
    let lookedLongEnough = false;
    timers.push(setTimeout(() => { lookedLongEnough = true; if (best) finish(() => resolve(best)); }, look));
    timers.push(setTimeout(() => finish(() => reject(new Error('unavailable'))), giveUp));
    watch = geo.watchPosition((fix) => {
      if (!best || metres(fix) <= metres(best)) best = fix;
      if (lookedLongEnough || metres(best) <= EXACT_M) finish(() => resolve(best));
    }, (e) => {
      // A dropped signal is not the end while there is still time to look.
      if (e?.code === 1) finish(() => reject(why(e)));
      else if (e?.code !== 3 && !best) finish(() => reject(why(e)));
    }, options);
    if (over) geo.clearWatch(watch);
    return undefined;
  });
}

export function stampLines(takenAt, fix) {
  const { latitude, longitude, accuracy } = fix?.coords || {};
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) throw new Error('unavailable');
  return [
    'MeraDhanda · Camera photo',
    photoTime(takenAt),
    `${latitude.toFixed(6)}, ${longitude.toFixed(6)}${Number.isFinite(accuracy) ? ` · ±${Math.round(accuracy)} m` : ''}${accuracy > ROUGH_M ? ' (approximate)' : ''}`,
    // The position can arrive after the shutter, so it carries its own time.
    `GPS: ${photoTime(fix.timestamp)}`,
  ];
}

/** Draws the lines along the bottom of the photo and returns a new JPEG. */
export async function stampPhoto(file, lines) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(img.naturalWidth, 1600);
    canvas.height = Math.round((canvas.width * img.naturalHeight) / img.naturalWidth);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const font = Math.max(14, Math.round(canvas.width / 38));
    const lineHeight = Math.round(font * 1.45);
    const footer = lineHeight * lines.length + font;
    ctx.fillStyle = 'rgba(0,0,0,.78)';
    ctx.fillRect(0, canvas.height - footer, canvas.width, footer);
    ctx.font = `${font}px sans-serif`;
    ctx.fillStyle = '#fff';
    lines.forEach((line, i) => {
      ctx.fillText(line, font / 2, canvas.height - footer + lineHeight * (i + 1), canvas.width - font);
    });
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) throw new Error('stamp');
    return new File([blob], 'geographical-photo.jpg', { type: 'image/jpeg' });
  } finally { URL.revokeObjectURL(url); }
}

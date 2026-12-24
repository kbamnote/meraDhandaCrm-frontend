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

/**
 * Where this device is at this moment. `maximumAge: 0` because a remembered
 * position belongs to wherever the person was before.
 * Rejects with 'denied' or 'unavailable'.
 */
export function currentFix() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('unavailable'));
    navigator.geolocation.getCurrentPosition(
      resolve,
      (e) => reject(new Error(e?.code === 1 ? 'denied' : 'unavailable')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

export function stampLines(takenAt, fix) {
  const { latitude, longitude, accuracy } = fix?.coords || {};
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) throw new Error('unavailable');
  return [
    'MeraDhanda · Camera photo',
    photoTime(takenAt),
    `${latitude.toFixed(6)}, ${longitude.toFixed(6)}${Number.isFinite(accuracy) ? ` · ±${Math.round(accuracy)} m` : ''}`,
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

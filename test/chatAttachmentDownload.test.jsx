/**
 * Saving a file someone sent in Chat.
 *
 * Two bank statements arrived in the Accounts group as .xlsx and the person
 * they were sent to could not open either. The files were not lost: Cloudinary
 * had them and served them with HTTP 200. It served them as
 *
 *   Content-Disposition: attachment; filename="file_jkgpx9"
 *
 * because an upload_stream carries no filename, so `use_filename` had nothing
 * to work from and Cloudinary named the asset itself. On an image that never
 * showed — the format is detected and the URL ends `.jpg` — but a raw file has
 * no format in its URL, so it saved with no extension at all and Excel refused
 * what Windows could not identify.
 *
 * The extension cannot be added at the URL; the asset has no format stored and
 * asking for `file_jkgpx9.xlsx` answers 404. The real name is on the message,
 * so the bytes are fetched and saved under it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }), onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

const { downloadMedia } = await import('../src/pages/ChatPage.jsx');

const CLOUD = 'https://res.cloudinary.com/dpawkimbc/raw/upload/v1797471029/meradhanda/t1/file_jkgpx9';

let clicked;
let opened;

beforeEach(() => {
  clicked = [];
  opened = [];
  global.URL.createObjectURL = vi.fn(() => 'blob:fake');
  global.URL.revokeObjectURL = vi.fn();
  window.open = vi.fn((...a) => { opened.push(a); });
  // Catch the anchor at the moment it is clicked, since it removes itself.
  const realClick = HTMLAnchorElement.prototype.click;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function spy() {
    clicked.push({ href: this.getAttribute('href'), download: this.getAttribute('download') });
  });
  return () => { HTMLAnchorElement.prototype.click = realClick; };
});
afterEach(() => { vi.restoreAllMocks(); });

describe('saving a chat attachment', () => {
  it('saves it under the name it was sent with, not the CDN’s', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x']) }));

    const ok = await downloadMedia({ url: CLOUD, name: 'IDFCFIRSTBankstatement_78418408406.xlsx' });

    expect(ok).toBe(true);
    expect(clicked).toHaveLength(1);
    // The whole point: the extension survives.
    expect(clicked[0].download).toBe('IDFCFIRSTBankstatement_78418408406.xlsx');
    // And it saves the bytes we fetched, not the cross-origin href — a
    // `download` name is ignored by the browser on a cross-origin link.
    expect(clicked[0].href).toBe('blob:fake');
    expect(global.fetch).toHaveBeenCalledWith(CLOUD);
  });

  it('falls back to opening the link when the file cannot be read', async () => {
    global.fetch = vi.fn(async () => { throw new Error('network down'); });

    const ok = await downloadMedia({ url: CLOUD, name: 'statement.xlsx' });

    // Still gets the file, just under the CDN's own name — better than a
    // click that does nothing at all.
    expect(ok).toBe(false);
    expect(opened[0][0]).toBe(CLOUD);
    expect(clicked).toHaveLength(0);
  });

  it('treats a refused fetch the same way', async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 403 }));
    expect(await downloadMedia({ url: CLOUD, name: 'a.xlsx' })).toBe(false);
    expect(opened[0][0]).toBe(CLOUD);
  });

  it('names an unnamed file rather than saving an empty name', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x']) }));
    await downloadMedia({ url: CLOUD, name: null });
    expect(clicked[0].download).toBe('attachment');
  });

  it('does nothing without a url', async () => {
    global.fetch = vi.fn();
    expect(await downloadMedia({ name: 'x.xlsx' })).toBe(false);
    expect(await downloadMedia(null)).toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

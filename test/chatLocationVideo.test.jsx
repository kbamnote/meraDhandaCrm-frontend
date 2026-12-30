/** Sharing a place, playing a video and recording a voice note, in both chat windows. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const NOW = Date.parse('2026-12-24T10:00:00Z');
const USERS = { u1: { name: 'Test Owner', role: 'owner' }, u2: { name: 'Asha Kale', role: 'designer' } };
const { sent, state } = vi.hoisted(() => ({ sent: [], state: { messages: [] } }));

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }), authSocket: () => {},
  onValue: (r, cb) => { cb({ val: () => (String(r.path).endsWith('users') ? USERS : {}) }); return () => {}; },
}));
vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    chatApi: {
      ...actual.chatApi,
      conversations: vi.fn(async () => [{ convId: 'u1_u2', isGroup: false, otherId: 'u2', unread: 0, lastAt: 1, lastMessage: { id: 'm0', from: 'u2', text: 'Hello' } }]),
      messages: vi.fn(async () => state.messages), groups: vi.fn(async () => []), markRead: vi.fn(async () => ({})),
      pinned: vi.fn(async () => []), mentions: vi.fn(async () => []),
      send: vi.fn(async (b) => { sent.push(b); return { id: `n${sent.length}`, ...b, from: 'u1', timestamp: NOW, seenBy: {}, reactions: {} }; }),
    },
    uploadApi: { ...actual.uploadApi, upload: vi.fn(async (f) => ({ url: 'https://x/v.webm', type: f.type })) },
  };
});
const { default: ChatPage } = await import('../src/pages/ChatPage.jsx');
const { default: ChatWidget } = await import('../src/components/layout/ChatWidget.jsx');
const { chatApi } = await import('../src/services/api.js');

const message = (over) => ({ id: 'm1', convId: 'u1_u2', from: 'u1', text: null, timestamp: NOW, seenBy: {}, reactions: {}, ...over });
const openPage = async () => {
  renderScreen(ChatPage);
  fireEvent.click((await screen.findByText('Hello')).closest('[data-testid="conv-row"]'));
  await screen.findByTestId('chat-location-btn');
};
const openWidget = async () => {
  renderScreen(ChatWidget);
  if (!screen.queryByText('Asha Kale')) fireEvent.click(screen.getByTestId('chat-widget-header'));
  fireEvent.click(await screen.findByText('Asha Kale'));
  await screen.findByTestId('chat-location-btn');
};
let locate;
beforeEach(() => {
  sent.length = 0; state.messages = [];
  locate = vi.fn((ok) => ok({ coords: { latitude: 21.1458, longitude: 79.0882, accuracy: 12.4 }, timestamp: NOW }));
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: (...a) => locate(...a) } });
});
afterEach(() => { delete navigator.geolocation; delete navigator.mediaDevices; delete window.MediaRecorder; });

describe.each([['full page', openPage], ['small window', openWidget]])('%s', (_name, open) => {
  it('sends the place only after it is found and confirmed', async () => {
    await open();
    fireEvent.click(screen.getByTestId('chat-location-btn'));
    await waitFor(() => expect(screen.getByTestId('location-send').disabled).toBe(false));
    expect(sent).toHaveLength(0);
    fireEvent.click(screen.getByTestId('location-send'));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].location).toEqual({ lat: 21.1458, lng: 79.0882, accuracy: 12 });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await screen.findByTestId('location-bubble')).href).toBe('https://www.google.com/maps?q=21.1458,79.0882');
  });

  it('sends nothing when location is refused', async () => {
    locate = vi.fn((_ok, no) => no({ code: 1 }));
    await open();
    fireEvent.click(screen.getByTestId('chat-location-btn'));
    await screen.findByText(/Location (is blocked|band hai)/);
    expect(screen.queryByTestId('location-send')).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('plays a video in place, with its caption, and offers the file when it cannot', async () => {
    state.messages = [message({ text: 'New machine', media: { url: 'https://x/a.mp4', type: 'video/mp4', name: 'a.mp4' } })];
    await open();
    const video = await screen.findByTestId('video-bubble');
    expect(video.getAttribute('src')).toBe('https://x/a.mp4');
    screen.getByText('New machine');
    fireEvent.error(video);
    expect(screen.queryByTestId('video-bubble')).toBeNull();
    screen.getByTestId('media-download');
  });

  it.each([['photo', 'image/jpeg'], ['video', 'video/mp4']])('downloads and forwards a %s, whoever sent it', async (kind, type) => {
    state.messages = [message({ from: 'u2', media: { url: `https://x/${kind}`, type, name: kind } })];
    const forward = vi.spyOn(chatApi, 'forward').mockResolvedValue({ forwarded: 1, refused: [] });
    let saved;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function save() { saved = this.download; });
    URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => ({ type }) })));
    try {
      await open();
      fireEvent.click(await screen.findByTestId('media-download'));
      await waitFor(() => expect(saved).toBe(kind === 'photo' ? 'photo.jpg' : 'video.mp4'));
      fireEvent.click(screen.getByTestId('media-forward'));
      fireEvent.click((await screen.findByTestId('forward-target')).querySelector('input'));
      fireEvent.click(screen.getByTestId('forward-send'));
      await waitFor(() => expect(forward).toHaveBeenCalledWith('m1', [{ to: 'u2', isGroup: false }]));
      await waitFor(() => expect(screen.queryByTestId('forward-send')).toBeNull());
    } finally { click.mockRestore(); forward.mockRestore(); vi.unstubAllGlobals(); }
  });

  it('will not let the words of a shared place be edited', async () => {
    state.messages = [message({ text: '📍 Location', location: { lat: 1, lng: 2, accuracy: null } })];
    await open();
    await screen.findByTestId('location-bubble');
    expect(screen.queryByTestId('edit-btn')).toBeNull();
    expect(screen.queryByTitle('Edit message')).toBeNull();
  });
});

describe('voice note in the small window', () => {
  let recorder;
  beforeEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: () => recorder.stop() }] })) } });
    window.MediaRecorder = function MR() {
      recorder = this; this.state = 'inactive';
      this.start = () => { this.state = 'recording'; };
      this.stop = () => { if (this.state !== 'recording') return; this.state = 'inactive'; this.ondataavailable({ data: new Blob(['a'], { type: 'audio/webm' }) }); this.onstop(); };
    };
  });
  const record = async () => {
    await openWidget();
    fireEvent.click(screen.getByTestId('voice-start'));
    await screen.findByTestId('voice-recording');
    await waitFor(() => expect(screen.getByTestId('voice-recording').textContent).toContain('0:01'), { timeout: 3000 });
  };

  it('is sent as a voice note', async () => {
    await record();
    fireEvent.click(screen.getByTestId('voice-send'));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ to: 'u2', media: { voice: true, seconds: 1 } });
    await screen.findByTestId('voice-bubble');
  });

  it('is thrown away, not sent, when the window is closed', async () => {
    await record();
    cleanup();
    await new Promise((r) => { setTimeout(r, 50); });
    expect(sent).toHaveLength(0);
  });
});

describe('pasting a photo', () => {
  const paste = (types, files, box = 'chat-input') => fireEvent.paste(screen.getByTestId(box), { clipboardData: { types, files, getData: () => '' } });
  const shot = () => new File(['x'], 'image.png', { type: 'image/png' });
  beforeEach(() => { URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn(); });

  it.each([['full page', openPage, 'chat'], ['small window', openWidget, 'chat-widget']])('shows it first and sends it on Send (%s)', async (_name, open, box) => {
    await open();
    paste(['Files'], [shot()], `${box}-input`);
    expect(await screen.findByTestId(`${box}-attachment-preview`)).toBeTruthy();
    expect(sent).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^(Send|Bhejein|Bhejo)$/ }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].media.name).toMatch(/^Pasted-photo-[\d-]+\.png$/);
  });

  it('leaves copied text and Excel cells as text', async () => {
    await openPage();
    paste(['text/plain'], []);
    paste(['text/plain', 'text/html', 'Files'], [shot()]);
    expect(screen.queryByTestId('chat-attachment-preview')).toBeNull();
  });
});

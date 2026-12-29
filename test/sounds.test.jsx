import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let started; let stopped; let state; let rows; const on = {};
class FakeAudio {
  constructor() { this.currentTime = 0; this.destination = {}; }
  get state() { return state; }
  resume() { return Promise.resolve(); }
  createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  createOscillator() { return { frequency: {}, connect() {}, start: () => { started += 1; }, stop: (t) => { if (t === undefined) stopped += 1; } }; }
}
vi.mock('../src/services/api.js', () => ({ meApi: { notifications: async () => rows, readNotification: async () => ({}) }, ordersApi: { overdue: async () => ({ rows: [] }) } }));
vi.mock('../src/services/realtime.js', () => ({ socket: { on: (e, f) => { on[e] = f; }, off: () => {} } }));

let sounds; let SoundSettings; let JobAlertPopup;
const settle = () => act(async () => { await Promise.resolve(); });
beforeEach(async () => {
  localStorage.clear(); started = 0; stopped = 0; state = 'running'; rows = [];
  vi.resetModules(); vi.stubGlobal('AudioContext', FakeAudio); window.AudioContext = FakeAudio;
  sounds = await import('../src/utils/sounds.js');
  SoundSettings = (await import('../src/components/common/SoundSettings.jsx')).default;
  JobAlertPopup = (await import('../src/components/common/JobAlertPopup.jsx')).default;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const conv = (convId, from, timestamp, extra = {}) => ({ convId, lastMessage: { id: `${convId}-${timestamp}`, from, timestamp, ...extra } });
const heard = async (list, me = 'me') => { const n = started; sounds.ringForNewChats(list, me); await settle(); return started > n; };

it('rings for somebody else\'s new chat message only', async () => {
  expect(await heard([conv('a', 'asha', 10), conv('b', 'ravi', 20)])).toBe(false); // what was there on opening
  expect(await heard([conv('a', 'asha', 10), conv('b', 'ravi', 20)])).toBe(false); // nothing new
  expect(await heard([conv('a', 'asha', 30), conv('b', 'ravi', 20)])).toBe(true);
  expect(await heard([conv('a', 'me', 40), conv('b', 'ravi', 20)])).toBe(false); // my own
  expect(await heard([conv('a', 'asha', 35), conv('b', 'ravi', 20)])).toBe(false); // the newest was deleted
  expect(await heard([conv('a', 'me', 40), conv('c', 'neha', 50)])).toBe(true); // a first message from somebody
  expect(await heard([conv('a', 'asha', 90)], 'other')).toBe(false); // another person signs in
});

it('two tabs ring once for the same thing, and a day later it rings again', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(1e12);
  sounds.playSound('popup', 'job1'); await settle(); const once = started;
  sounds.playSound('popup', 'job1'); await settle(); expect(started).toBe(once);
  now.mockReturnValue(1e12 + 864e5); sounds.playSound('popup', 'job1'); await settle(); expect(started).toBeGreaterThan(once);
  now.mockRestore();
});

it('stays silent, without an error, while the browser blocks sound', async () => {
  state = 'suspended'; expect(await sounds.playTone('ring')).toBe(false); expect(started).toBe(0);
});

it('the chosen ringtone is played, kept, and can be turned off', async () => {
  render(<SoundSettings />);
  const chat = screen.getByLabelText('Chat message'); const popup = screen.getByLabelText('Job pop-up');
  expect([popup.value, chat.value]).toEqual(['ring', 'pop']);
  fireEvent.change(chat, { target: { value: 'bell' } }); await settle();
  expect(started).toBeGreaterThan(0); expect(sounds.toneFor('chat')).toBe('bell');
  fireEvent.change(popup, { target: { value: 'none' } }); await settle(); const n = started;
  sounds.playSound('popup', 'x'); await settle(); expect(started).toBe(n);
  expect(screen.getByLabelText('Sunein: Job pop-up').disabled).toBe(true);
});

it('a job pop-up rings, and stops ringing when dismissed', async () => {
  await act(async () => { render(<MemoryRouter><JobAlertPopup /></MemoryRouter>); });
  rows = [{ id: 'n1', type: 'job', title: 'Job ready for QC', forUser: 'me', link: '/qc', read: false }];
  await act(async () => { on['data:change']({ path: 'mpw/tenantNotifications' }); });
  await waitFor(() => expect(started).toBe(12));
  fireEvent.click(screen.getByText('Dismiss')); expect(stopped).toBe(12);
});

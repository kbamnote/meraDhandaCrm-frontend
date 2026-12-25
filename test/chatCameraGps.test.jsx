/** A camera photo in chat carries where and when it was taken, or says it does not. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor, fireEvent, act } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const { stamp } = vi.hoisted(() => ({ stamp: { calls: [] } }));
vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; }, authSocket: () => {},
}));
// jsdom has no canvas; the words on the photo and when it is stamped are what matter here.
vi.mock('../src/utils/photoStamp.js', async () => {
  const actual = await vi.importActual('../src/utils/photoStamp.js');
  return { ...actual, stampPhoto: vi.fn(async (_f, lines) => { stamp.calls.push(lines); return new File(['s'], 'geographical-photo.jpg', { type: 'image/jpeg' }); }) };
});
const { CameraCaptureModal } = await import('../src/pages/ChatPage.jsx');

const fix = { coords: { latitude: 21.1458, longitude: 79.0882, accuracy: 12 }, timestamp: Date.now() };
let locate;
const open = (onCapture = vi.fn(async () => {})) => { renderScreen(CameraCaptureModal, { props: { onCapture, onClose: () => {} } }); return onCapture; };
const choose = async (age = 0) => {
  const file = new File(['p'], 'photo.jpg', { type: 'image/jpeg', lastModified: Date.now() - age });
  await act(async () => { fireEvent.change(document.querySelector('input[type=file]'), { target: { files: [file] } }); });
  return file;
};
const send = () => screen.getByText('Send Photo');

describe('GPS on a chat camera photo', () => {
  beforeEach(() => {
    stamp.calls.length = 0;
    URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
    locate = vi.fn((ok) => ok(fix));
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: (...a) => locate(...a) } });
  });
  afterEach(() => { delete navigator.geolocation; });

  it('sends the stamped copy, with the coordinates on it', async () => {
    const onCapture = open();
    await choose();
    await waitFor(() => expect(send().disabled).toBe(false));
    fireEvent.click(send());
    await waitFor(() => expect(onCapture).toHaveBeenCalled());
    expect(onCapture.mock.calls[0][0].name).toBe('geographical-photo.jpg');
    expect(stamp.calls[0].join('\n')).toContain('21.145800, 79.088200 · ±12 m');
  });

  it('will not send while location is refused, until GPS is unticked', async () => {
    locate = vi.fn((_ok, no) => no({ code: 1 }));
    const onCapture = open();
    const file = await choose();
    await screen.findByText(/Location (is blocked|band hai)/);
    expect(send().disabled).toBe(true);
    fireEvent.click(screen.getByTestId('camera-gps'));
    await waitFor(() => expect(send().disabled).toBe(false));
    fireEvent.click(send());
    await waitFor(() => expect(onCapture).toHaveBeenCalledWith(file));
  });

  it('never puts today\'s place on an old photo', async () => {
    const onCapture = open();
    const file = await choose(86400000);
    await screen.findByText(/older photo|purani photo/);
    expect(locate).not.toHaveBeenCalled();
    fireEvent.click(send());
    await waitFor(() => expect(onCapture).toHaveBeenCalledWith(file));
  });
  it('offers an explicit geotagging panel and a GPS permission check', async () => {
    open();
    expect(screen.getByText('Geo-tagging / GPS')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Check GPS location' }));
    expect(await screen.findByText(/GPS ready: 21.145800/)).toBeTruthy();
    expect(locate).toHaveBeenCalled();
  });
});

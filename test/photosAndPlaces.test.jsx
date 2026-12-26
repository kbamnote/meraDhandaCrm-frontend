/** Photos open over the page, places are the closest reading, chats reopen where they were left. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { LanguageProvider } from '../src/i18n/LanguageContext';
import PhotoViewer, { PersonPhoto, ZoomPhoto, isPhotoUrl } from '../src/components/common/PhotoViewer';
import { currentFix, stampLines } from '../src/utils/photoStamp';
import { forgetChat, lastChat, rememberChat, useChatScroll } from '../src/utils/lastChat';

const page = (children) => render(<LanguageProvider>{children}<PhotoViewer /></LanguageProvider>);

describe('photos', () => {
  it('tells a photo from a document, a map and a website', () => {
    expect(isPhotoUrl('https://x.com/a/selfie.JPG?v=2')).toBe(true);
    expect(isPhotoUrl('https://res.cloudinary.com/c/image/upload/v1/abc')).toBe(true);
    expect(isPhotoUrl('https://x.com/file', 'image/png')).toBe(true);
    expect(isPhotoUrl('https://res.cloudinary.com/c/image/upload/v1/bill.pdf')).toBe(false);
    expect(isPhotoUrl('https://www.google.com/maps?q=21,79')).toBe(false);
    expect(isPhotoUrl('javascript:alert(1)', 'image/png')).toBe(false);
  });

  it('opens a photo link on the page and closes with Escape', () => {
    page(<a href="https://x.com/proof.png" target="_blank" rel="noreferrer">Proof</a>);
    const went = fireEvent.click(screen.getByText('Proof'));
    expect(went).toBe(false); // the browser was told not to open a tab
    expect(screen.getByRole('dialog').querySelector('img').src).toBe('https://x.com/proof.png');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leaves a PDF link and a Ctrl+click alone', () => {
    page(<><a href="https://x.com/bill.pdf" target="_blank" rel="noreferrer">Bill</a><a href="https://x.com/p.png" target="_blank" rel="noreferrer">Pic</a></>);
    fireEvent.click(screen.getByText('Bill'));
    fireEvent.click(screen.getByText('Pic'), { ctrlKey: true });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a family photo can be clicked, and a missing face becomes a letter', () => {
    page(<><ZoomPhoto src="https://x.com/family.jpg" alt="Family photograph" /><PersonPhoto src="https://x.com/gone.jpg" name="Ravi" zoom /></>);
    fireEvent.click(screen.getByRole('button', { name: /Family photograph/ }));
    expect(screen.getByTestId('photo-viewer')).toBeTruthy();
    fireEvent.error(screen.getByAltText('Ravi'));
    expect(screen.getByText('R')).toBeTruthy();
  });
});

describe('location', () => {
  let send; let fail; let cleared;
  const at = (accuracy) => ({ coords: { latitude: 21.1, longitude: 79.1, accuracy }, timestamp: Date.now() });
  beforeEach(() => {
    vi.useFakeTimers(); cleared = 0;
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
      watchPosition: (ok, bad) => { send = ok; fail = bad; return 1; }, clearWatch: () => { cleared += 1; },
    } });
  });
  afterEach(() => { delete navigator.geolocation; vi.useRealTimers(); });

  it('waits past the first rough guess for the exact place', async () => {
    const got = currentFix();
    send(at(900)); send(at(60)); send(at(8));
    expect((await got).coords.accuracy).toBe(8);
    expect(cleared).toBe(1);
  });

  it('gives the best it had when nothing exact comes', async () => {
    const got = currentFix();
    send(at(400)); send(at(45)); send(at(300)); fail({ code: 2 });
    await vi.advanceTimersByTimeAsync(12000);
    expect((await got).coords.accuracy).toBe(45);
  });

  it('says so when location is blocked, or never found', async () => {
    const blocked = expect(currentFix()).rejects.toThrow('denied');
    fail({ code: 1 }); await blocked;
    const never = expect(currentFix()).rejects.toThrow('unavailable');
    await vi.advanceTimersByTimeAsync(25000); await never;
  });

  it('marks a rough place on the photo itself', () => {
    expect(stampLines(Date.now(), at(450))[2]).toContain('±450 m (approximate)');
    expect(stampLines(Date.now(), at(9))[2]).not.toContain('approximate');
  });
});

describe('where a chat was left', () => {
  const messages = [1, 2, 3].map((n) => ({ id: `m${n}`, from: 'bob' }));
  function Thread({ me, convId, rows }) {
    const endRef = useRef(null);
    useChatScroll({ me, convId, messages: rows, endRef });
    return <div style={{ overflowY: 'auto' }}>{rows.map((m) => <p key={m.id} data-message-id={m.id}>{m.id}</p>)}<div data-testid="end" ref={endRef} /></div>;
  }
  let went;
  beforeEach(() => { localStorage.clear(); went = []; Element.prototype.scrollIntoView = function () { went.push(this.dataset.messageId || 'end'); }; });
  afterEach(() => { delete Element.prototype.scrollIntoView; });

  it('is kept for each person apart, and forgotten on Back', () => {
    rememberChat('alice', 'c1', 'm2');
    expect(lastChat('alice')).toEqual({ convId: 'c1', at: 'm2' });
    expect(lastChat('bob')).toBeNull();
    forgetChat('alice');
    expect(lastChat('alice')).toBeNull();
  });

  it('opens at the message being read, and does not jump away for a new one', () => {
    rememberChat('alice', 'c1', 'm2');
    const view = render(<Thread me="alice" convId="c1" rows={messages} />);
    expect(went).toEqual(['m2']);
    view.rerender(<Thread me="alice" convId="c1" rows={[...messages, { id: 'm4', from: 'bob' }]} />);
    expect(went).toEqual(['m2']);
    view.rerender(<Thread me="alice" convId="c1" rows={[...messages, { id: 'm5', from: 'alice' }]} />);
    expect(went).toEqual(['m2', 'end']);
  });

  it('otherwise opens at the newest message', () => {
    render(<Thread me="alice" convId="c2" rows={messages} />);
    expect(went).toEqual(['end']);
  });
});

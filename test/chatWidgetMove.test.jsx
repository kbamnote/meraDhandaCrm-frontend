/** The chat window can be dragged, remembers its place, and stays on screen. */
import { it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, act } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';
import { restoreWidget } from '../src/utils/chatWidgetVisibility';

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; }, authSocket: () => {},
}));
const { default: ChatWidget } = await import('../src/components/layout/ChatWidget.jsx');

const at = (el) => [parseFloat(el.style.right), parseFloat(el.style.bottom)];
const drag = (from, to) => {
  // jsdom has no PointerEvent, and drops the coordinates from fireEvent.pointerDown.
  const at = (type, [clientX, clientY]) => new MouseEvent(type, { bubbles: true, clientX, clientY });
  fireEvent(screen.getByTestId('chat-widget-header'), at('pointerdown', from));
  fireEvent(window, at('pointermove', to));
  fireEvent(window, at('pointerup', to));
};
beforeEach(() => {
  localStorage.clear();
  window.innerWidth = 1200; window.innerHeight = 800;
  // jsdom has no layout: read the box back from its own style.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function box() {
    const [r, b] = [parseFloat(this.style.right) || 0, parseFloat(this.style.bottom) || 0];
    const w = 340; const hgt = 480;
    return { width: w, height: hgt, right: 1200 - r, bottom: 800 - b, left: 1200 - r - w, top: 800 - b - hgt };
  });
});

it('moves with the header, is remembered, and goes back on a double-click', () => {
  const { unmount } = renderScreen(ChatWidget);
  expect(at(screen.getByTestId('chat-widget'))).toEqual([20, 0]);
  drag([900, 400], [700, 300]);
  expect(at(screen.getByTestId('chat-widget'))).toEqual([220, 100]);
  unmount();
  renderScreen(ChatWidget);
  expect(at(screen.getByTestId('chat-widget'))).toEqual([220, 100]);
  fireEvent.doubleClick(screen.getByTestId('chat-widget-header'));
  expect(at(screen.getByTestId('chat-widget'))).toEqual([20, 0]);
});

it('cannot be dragged off the screen, and a small shake is still a click', () => {
  renderScreen(ChatWidget);
  drag([900, 400], [-4000, -4000]);
  expect(at(screen.getByTestId('chat-widget'))).toEqual([860, 320]);
  localStorage.clear();
  drag([900, 400], [902, 401]);
  expect(localStorage.length).toBe(0);
});

it('removes the floating panel without deleting chat and restores it from the Chat shortcut', () => {
  const { unmount } = renderScreen(ChatWidget);
  fireEvent.click(screen.getByTestId('chat-widget-close'));
  expect(screen.queryByTestId('chat-widget')).toBeNull();
  unmount(); renderScreen(ChatWidget);
  expect(screen.queryByTestId('chat-widget')).toBeNull();
  act(() => restoreWidget('u1'));
  expect(screen.getByTestId('chat-widget')).toBeTruthy();
});

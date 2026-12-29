/** Somebody marked inactive appears nowhere in chat, and nothing of theirs is deleted. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';

const ME = OWNER.profile.id;
const people = (gone) => ({
  [ME]: { name: 'Owner', role: 'owner' },
  here: { name: 'Asha Kale', role: 'staff', active: true },
  gone: { name: 'Left Person', role: 'staff', active: gone },
  gone2: { name: 'Never Messaged', role: 'staff', active: gone },
});
let users; let saved; let hits;

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, path) => ({ path }),
  onValue: (r, cb) => { cb({ val: () => (r.path.endsWith('users') ? users : {}) }); return () => {}; },
  authSocket: () => {},
}));
vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  const last = (from, text) => ({ id: `${from}-last`, from, text, timestamp: 1 });
  return {
    ...actual,
    chatApi: {
      ...actual.chatApi,
      conversations: vi.fn(async () => [
        { convId: 'c-gone', isGroup: false, otherId: 'gone', unread: 4, lastAt: 3, lastMessage: last('gone', 'Bye all') },
        { convId: 'c-here', isGroup: false, otherId: 'here', unread: 1, lastAt: 2, lastMessage: last('here', 'Hello') },
        { convId: 'g1', isGroup: true, groupId: 'g1', name: 'Production', unread: 0, lastAt: 1, lastMessage: last('gone', 'Old group line') },
      ]),
      groups: vi.fn(async () => [{ id: 'g1', name: 'Production', admin: ME, members: [ME, 'here', 'gone'] }]),
      messages: vi.fn(async () => []), pinned: vi.fn(async () => []), markRead: vi.fn(async () => ({})),
      search: vi.fn(async () => hits),
      updateGroup: vi.fn(async (_id, body) => { saved = body; return {}; }),
    },
  };
});
const { default: ChatPage } = await import('../src/pages/ChatPage.jsx');
const { default: ChatWidget } = await import('../src/components/layout/ChatWidget.jsx');
const { chatApi } = await import('../src/services/api.js');

beforeEach(() => { localStorage.clear(); localStorage.setItem('md_lang', 'en'); users = people(false); saved = null; hits = []; chatApi.messages.mockClear(); });
const text = () => document.body.textContent;

describe('the chat page', () => {
  it('leaves them out of chats, new chats and the unread count', async () => {
    renderScreen(ChatPage, { auth: OWNER });
    await screen.findByText('Asha Kale');
    expect(text()).not.toMatch(/Never Messaged|Bye all/);
    // What they wrote in a group stays, with their name on it.
    expect(text()).toMatch(/Left Person: Old group line/);
    expect(screen.queryByText('Left Person')).toBeNull();
    expect(screen.getByTestId('chat-unread-total').textContent).toBe('1');
  });

  it('brings them back when they are active again', async () => {
    users = people(true);
    renderScreen(ChatPage, { auth: OWNER });
    expect(await screen.findByText('Left Person')).toBeTruthy();
    expect(screen.getByText('Never Messaged')).toBeTruthy();
    expect(screen.getByTestId('chat-unread-total').textContent).toBe('5');
  });

  it('does not reopen on their chat', async () => {
    localStorage.setItem(`meradhanda:last-chat:${ME}`, JSON.stringify({ convId: 'c-gone', at: null }));
    renderScreen(ChatPage, { auth: OWNER });
    await screen.findByText('Asha Kale');
    expect(chatApi.messages).not.toHaveBeenCalled();
  });

  it('leaves their messages out of a search, but not a colleague\'s', async () => {
    hits = [{ id: 'h1', convId: 'c-gone', from: 'gone', text: 'secret rate', timestamp: 1 }, { id: 'h2', convId: 'c-here', from: 'here', text: 'new rate', timestamp: 1 }];
    renderScreen(ChatPage, { auth: OWNER });
    await screen.findByText('Asha Kale');
    fireEvent.change(screen.getByTestId('chat-search'), { target: { value: 'rate' } });
    await screen.findByText('new rate');
    expect(screen.queryByText('secret rate')).toBeNull();
  });

  it('hides them in a new group and in a group\'s members, without dropping them on save', async () => {
    renderScreen(ChatPage, { auth: OWNER });
    fireEvent.click(await screen.findByText(/New group/i));
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    fireEvent.click(screen.getByLabelText('Close'));
    fireEvent.click(screen.getByText('Production'));
    const settings = await screen.findByTestId('group-settings-btn');
    expect(settings.textContent).toMatch(/^2 /);
    fireEvent.click(settings);
    const rows = await screen.findAllByTestId('group-member');
    expect(rows).toHaveLength(2);
    expect(rows.some((r) => within(r).queryByText(/Left Person/))).toBe(false);
    expect(screen.queryAllByTestId('group-add-member')).toHaveLength(0);
    fireEvent.click(screen.getByTestId('group-save'));
    await waitFor(() => expect(saved?.members).toEqual([ME, 'here', 'gone']));
  });
});

it('leaves them out of the small chat window too', async () => {
  renderScreen(ChatWidget, { auth: OWNER });
  const box = screen.getByTestId('chat-widget');
  await waitFor(() => expect(box.textContent).toContain('1'));
  if (!screen.queryByText('Asha Kale')) fireEvent.click(screen.getByTestId('chat-widget-header'));
  await screen.findByText('Asha Kale');
  expect(screen.queryByText('Left Person')).toBeNull();
  fireEvent.click(screen.getAllByRole('button').find((b) => /people/i.test(b.textContent)));
  expect(screen.getByText('Asha Kale')).toBeTruthy();
  expect(text()).not.toMatch(/Never Messaged/);
});

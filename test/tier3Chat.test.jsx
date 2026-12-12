/**
 * Tier 3's chat work: group ticks, voice notes, finding a file, and
 * turning a message into a task.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen.jsx';

const ME = 'u1';
const NOW = Date.parse('2026-09-30T10:00:00Z');

const USERS = {
  u1: { name: 'Test Owner', role: 'owner' },
  u2: { name: 'Asha Kale', role: 'designer' },
  u3: { name: 'Bilal Khan', role: 'production' },
};

const { calls, state } = vi.hoisted(() => ({
  calls: { sent: [], search: [], fromMessage: [], upload: [] },
  state: { messages: [], groups: [], conversations: [], media: [] },
}));

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_d, p) => ({ path: p }),
  onValue: (r, cb) => { cb({ val: () => (String(r.path).endsWith('users') ? USERS : {}) }); return () => {}; },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    chatApi: {
      conversations: vi.fn(async () => state.conversations),
      messages: vi.fn(async () => state.messages),
      groups: vi.fn(async () => state.groups),
      markRead: vi.fn(async () => ({})),
      send: vi.fn(async (b) => { calls.sent.push(b); return { id: 'new', ...b, from: ME, timestamp: NOW, seenBy: {} }; }),
      react: vi.fn(async () => ({})),
      editMessage: vi.fn(async () => ({})),
      deleteMessage: vi.fn(async () => ({})),
      search: vi.fn(async (q, p) => { calls.search.push({ q, p }); return p && p.kind === 'media' ? state.media : []; }),
      createGroup: vi.fn(async (b) => ({ id: 'g2', ...b })),
      pinned: vi.fn(async () => []),
      pin: vi.fn(async () => ({})),
      forward: vi.fn(async () => ({ forwarded: 1, refused: [] })),
      mentions: vi.fn(async () => []),
      updateGroup: vi.fn(async (id, b) => ({ id, ...b })),
      groupAdmins: vi.fn(async () => ({})),
      leaveGroup: vi.fn(async () => ({})),
    },
    dailyTasksApi: {
      ...actual.dailyTasksApi,
      fromMessage: vi.fn(async (b) => { calls.fromMessage.push(b); return { id: 't1' }; }),
    },
    uploadApi: {
      ...actual.uploadApi,
      upload: vi.fn(async (f, preset) => {
        calls.upload.push({ name: f.name, type: f.type, preset });
        return { url: 'https://x/v.webm', type: f.type };
      }),
    },
  };
});

const { default: ChatPage } = await import('../src/pages/ChatPage.jsx');

const DM = { id: 'm1', convId: 'u1_u2', from: 'u2', text: 'Design is ready', timestamp: NOW, seenBy: {}, reactions: {} };

beforeEach(() => {
  Object.keys(calls).forEach((k) => { calls[k] = []; });
  state.messages = [DM];
  state.media = [];
  state.groups = [{ id: 'g1', name: 'Production', members: ['u1', 'u2', 'u3'], admin: 'u1', admins: [] }];
  state.conversations = [
    { convId: 'u1_u2', isGroup: false, otherId: 'u2', unread: 0, lastAt: NOW, lastMessage: DM },
    { convId: 'g1', isGroup: true, groupId: 'g1', name: 'Production', members: ['u1', 'u2', 'u3'], unread: 0, lastAt: NOW - 1, lastMessage: DM },
  ];
});

const row = (name) => screen.getAllByTestId('conv-row').find((r) => r.textContent.includes(name));
const open = async (name, auth = OWNER) => {
  renderScreen(ChatPage, { auth });
  await waitFor(() => expect(row(name)).toBeTruthy());
  fireEvent.click(row(name));
  return waitFor(() => expect(screen.getAllByTestId('chat-bubble').length).toBeGreaterThan(0));
};
const hover = () => fireEvent.mouseEnter(screen.getAllByTestId('chat-bubble')[0]);
const mine = (over) => ({ ...DM, id: 'mm', from: ME, text: 'Board ready kar do', ...over });

describe('delivery ticks', () => {
  it('shows one tick when nobody has read it', async () => {
    state.messages = [mine({ seenBy: {} })];
    await open('Asha Kale');
    expect(screen.getByTestId('tick').textContent.trim()).toBe('✓');
  });

  it('turns two ticks in a DM as soon as the other person reads it', async () => {
    state.messages = [mine({ seenBy: { u2: NOW } })];
    await open('Asha Kale');
    expect(screen.getByTestId('tick').textContent.trim()).toBe('✓✓');
  });

  it('does NOT turn two ticks in a group when only one of three has read it', async () => {
    /*
     * The old rule turned both ticks blue the moment ONE person opened
     * the thread, telling the sender their message had landed with
     * everybody when it had not.
     */
    state.messages = [mine({ convId: 'g1', seenBy: { u2: NOW } })];
    await open('Production');
    const tick = screen.getByTestId('tick');
    expect(tick.textContent.trim()).toBe('✓');
    expect(tick.getAttribute('title')).toBe('Read by 1 of 2');
  });

  it('turns two ticks in a group once everyone has read it', async () => {
    state.messages = [mine({ convId: 'g1', seenBy: { u2: NOW, u3: NOW } })];
    await open('Production');
    expect(screen.getByTestId('tick').textContent.trim()).toBe('✓✓');
  });

  it('does not count the sender towards the group', async () => {
    // Your own seenBy entry must not make a message look read by others.
    state.messages = [mine({ convId: 'g1', seenBy: { [ME]: NOW } })];
    await open('Production');
    expect(screen.getByTestId('tick').textContent.trim()).toBe('✓');
  });
});

describe('voice notes', () => {
  it('offers the microphone when the browser can record', async () => {
    const origMd = navigator.mediaDevices;
    const origMr = window.MediaRecorder;
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn() }, configurable: true });
    window.MediaRecorder = function MR() {};
    try {
      await open('Asha Kale');
      expect(screen.getByTestId('voice-start')).toBeTruthy();
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', { value: origMd, configurable: true });
      window.MediaRecorder = origMr;
    }
  });

  it('hides the microphone entirely where recording is impossible', async () => {
    // The shop reaches this over plain http on the LAN, where
    // getUserMedia is simply absent. A control that fails on tap is
    // worse than one that is not there.
    const origMd = navigator.mediaDevices;
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
    try {
      await open('Asha Kale');
      expect(screen.queryByTestId('voice-start')).toBeNull();
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', { value: origMd, configurable: true });
    }
  });

  it('plays a received voice note instead of showing it as a file link', async () => {
    state.messages = [{ ...DM, text: null, media: { url: 'https://x/v.webm', type: 'audio/webm', voice: true, seconds: 14 } }];
    await open('Asha Kale');
    const b = screen.getByTestId('voice-bubble');
    expect(b.querySelector('audio')).toBeTruthy();
    expect(b.textContent).toContain('0:14');
  });
});

describe('finding a file', () => {
  it('lists the files in this conversation, with no words typed', async () => {
    state.media = [{ id: 'x1', from: 'u2', media: { url: 'https://x/a.pdf', type: 'application/pdf', name: 'rate-list.pdf' } }];
    await open('Asha Kale');
    fireEvent.click(screen.getByTestId('media-toggle'));
    await waitFor(() => expect(screen.getByTestId('media-item')).toBeTruthy());
    expect(screen.getByTestId('media-item').textContent).toContain('rate-list.pdf');
    // The empty query is the point: this is "show me the files", so it
    // must not be held to the search box's two-character floor.
    expect(calls.search.some((c) => c.q === '' && c.p.kind === 'media')).toBe(true);
  });

  it('scopes the file list to the open conversation', async () => {
    await open('Asha Kale');
    fireEvent.click(screen.getByTestId('media-toggle'));
    await waitFor(() => expect(calls.search.length).toBeGreaterThan(0));
    expect(calls.search[0].p.convId).toBe('u1_u2');
  });

  it('says so plainly when there is nothing', async () => {
    await open('Asha Kale');
    fireEvent.click(screen.getByTestId('media-toggle'));
    await waitFor(() => expect(screen.getByTestId('media-empty')).toBeTruthy());
  });

  it('shows a voice note in the file list as a voice note', async () => {
    state.media = [{ id: 'x2', from: 'u3', media: { url: 'https://x/v.webm', type: 'audio/webm', voice: true, seconds: 9 } }];
    await open('Asha Kale');
    fireEvent.click(screen.getByTestId('media-toggle'));
    await waitFor(() => expect(screen.getByTestId('media-item')).toBeTruthy());
    expect(screen.getByTestId('media-item').textContent).toContain('Voice note');
  });
});

describe('a chat message becoming a task', () => {
  it('is offered on somebody else\u2019s message', async () => {
    // The request almost always comes from somebody else, so this is not
    // limited to your own messages the way edit and delete are.
    await open('Asha Kale');
    hover();
    expect(screen.getByTestId('make-task-btn')).toBeTruthy();
  });

  it('pre-fills the task from the message and sends its id', async () => {
    await open('Asha Kale');
    hover();
    fireEvent.click(screen.getByTestId('make-task-btn'));
    await waitFor(() => expect(screen.getByTestId('mt-title')).toBeTruthy());
    expect(screen.getByTestId('mt-title').value).toBe('Design is ready');
    fireEvent.click(screen.getByTestId('mt-save'));
    await waitFor(() => expect(calls.fromMessage.length).toBe(1));
    // The server reads the message itself, so the id is what matters —
    // text sent from the browser could claim to be any message.
    expect(calls.fromMessage[0].messageId).toBe('m1');
  });

  it('shortens a long first line but keeps the message whole', async () => {
    const long = 'Jayaswal Neco ka acrylic board with LED backlight and vinyl lettering ready karke aaj shaam tak dispatch karna hai zaroori';
    state.messages = [{ ...DM, text: `${long}\nsecond line` }];
    await open('Asha Kale');
    hover();
    fireEvent.click(screen.getByTestId('make-task-btn'));
    await waitFor(() => expect(screen.getByTestId('mt-title')).toBeTruthy());
    const v = screen.getByTestId('mt-title').value;
    expect(v.length).toBeLessThanOrEqual(90);
    expect(v.endsWith('…')).toBe(true);
  });

  it('lets a manager assign it to somebody else', async () => {
    await open('Asha Kale');
    hover();
    fireEvent.click(screen.getByTestId('make-task-btn'));
    await waitFor(() => expect(screen.getByTestId('mt-who')).toBeTruthy());
    fireEvent.change(screen.getByTestId('mt-who'), { target: { value: 'u3' } });
    fireEvent.click(screen.getByTestId('mt-save'));
    await waitFor(() => expect(calls.fromMessage.length).toBe(1));
    expect(calls.fromMessage[0].assignedTo).toBe('u3');
  });

  it('gives a non-manager no one to assign to but themselves', async () => {
    // The server refuses it, so offering the dropdown would only be a
    // button that fails.
    await open('Asha Kale', STAFF);
    hover();
    fireEvent.click(screen.getByTestId('make-task-btn'));
    await waitFor(() => expect(screen.getByTestId('mt-who')).toBeTruthy());
    const who = screen.getByTestId('mt-who');
    expect(who.tagName).toBe('INPUT');
    expect(who.disabled).toBe(true);
  });

  it('will not make a task with no name', async () => {
    await open('Asha Kale');
    hover();
    fireEvent.click(screen.getByTestId('make-task-btn'));
    await waitFor(() => expect(screen.getByTestId('mt-title')).toBeTruthy());
    fireEvent.change(screen.getByTestId('mt-title'), { target: { value: '  ' } });
    fireEvent.click(screen.getByTestId('mt-save'));
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.fromMessage).toEqual([]);
  });

  it('works on an attachment-only message', async () => {
    // A photo of the job with no words is a common way a request arrives.
    state.messages = [{ ...DM, text: null, media: { url: 'https://x/a.png', type: 'image/png', name: 'board.png' } }];
    await open('Asha Kale');
    hover();
    fireEvent.click(screen.getByTestId('make-task-btn'));
    await waitFor(() => expect(screen.getByTestId('mt-title')).toBeTruthy());
    expect(screen.getByTestId('mt-title').value).toBe('Task from chat');
  });
});

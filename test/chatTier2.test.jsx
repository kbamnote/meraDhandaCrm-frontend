/**
 * The chat gaps: forwarding, pinning, mentions, the group photo and admin
 * rights.
 *
 * Each exists because of something a shop group does all day. Artwork gets
 * passed to three people at once. The godown address needs to be findable
 * in a thread six weeks long. Being named is the one line you cannot
 * afford to scroll past. And a group whose only admin is on leave cannot
 * be administered at all.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';

const ME = 'u1';
const NOW = Date.parse('2026-09-30T10:00:00Z');

const USERS = {
  u1: { name: 'Test Owner', role: 'owner' },
  u2: { name: 'Asha Kale', role: 'designer' },
  u3: { name: 'Bilal Khan', role: 'production' },
};

const { calls, state } = vi.hoisted(() => ({
  calls: { forward: [], pin: [], pinned: [], updateGroup: [], groupAdmins: [], leave: [], sent: [] },
  state: { pins: [], groups: [], messages: [], conversations: [] },
}));

vi.mock('../src/services/realtime.js', () => ({
  db: { __backend: 'test' },
  socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (refObj, cb) => {
    cb({ val: () => (String(refObj.path).endsWith('users') ? USERS : {}) });
    return () => {};
  },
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
      markRead: vi.fn(async () => ({ read: 0 })),
      send: vi.fn(async (b) => { calls.sent.push(b); return { id: 'new', ...b, from: ME, timestamp: NOW, seenBy: {} }; }),
      react: vi.fn(async () => ({})),
      editMessage: vi.fn(async () => ({})),
      deleteMessage: vi.fn(async () => ({})),
      search: vi.fn(async () => []),
      createGroup: vi.fn(async (b) => ({ id: 'g2', ...b })),
      pinned: vi.fn(async (c) => { calls.pinned.push(c); return state.pins; }),
      pin: vi.fn(async (id, pinned) => { calls.pin.push({ id, pinned }); return {}; }),
      forward: vi.fn(async (id, targets) => { calls.forward.push({ id, targets }); return { forwarded: targets.length, refused: [] }; }),
      mentions: vi.fn(async () => []),
      updateGroup: vi.fn(async (id, b) => { calls.updateGroup.push({ id, b }); return { id, ...b }; }),
      groupAdmins: vi.fn(async (id, b) => { calls.groupAdmins.push({ id, b }); return { id }; }),
      leaveGroup: vi.fn(async (id) => { calls.leave.push(id); return { id, left: true }; }),
    },
    uploadApi: { ...actual.uploadApi, upload: vi.fn(async () => ({ url: 'https://x/group.png' })) },
  };
});

const { default: ChatPage } = await import('../src/pages/ChatPage.jsx');

const DM_MSG = { id: 'm1', convId: 'u1_u2', from: 'u2', text: 'Design is ready', timestamp: NOW, seenBy: {}, reactions: {} };

beforeEach(() => {
  Object.keys(calls).forEach((k) => { calls[k] = []; });
  state.pins = [];
  state.messages = [DM_MSG];
  state.groups = [{ id: 'g1', name: 'Production', members: ['u1', 'u2', 'u3'], admin: 'u1', admins: [] }];
  state.conversations = [
    { convId: 'u1_u2', isGroup: false, otherId: 'u2', unread: 0, lastAt: NOW, lastMessage: DM_MSG },
    { convId: 'g1', isGroup: true, groupId: 'g1', name: 'Production', members: ['u1', 'u2', 'u3'], unread: 0, lastAt: NOW - 1000, lastMessage: DM_MSG },
  ];
});

const row = (name) => screen.getAllByTestId('conv-row').find((r) => r.textContent.includes(name));
const openChat = async (name) => {
  renderScreen(ChatPage, { auth: OWNER });
  await waitFor(() => expect(row(name)).toBeTruthy());
  fireEvent.click(row(name));
  return waitFor(() => expect(screen.getAllByTestId('chat-bubble').length).toBeGreaterThan(0));
};
const hoverBubble = () => fireEvent.mouseEnter(screen.getAllByTestId('chat-bubble')[0]);

describe('forwarding', () => {
  it('is offered on a message somebody else wrote', async () => {
    // Passing on what another person wrote is the normal case, so this is
    // not limited to your own messages the way edit and delete are.
    await openChat('Asha Kale');
    hoverBubble();
    expect(screen.getByTestId('forward-btn')).toBeTruthy();
  });

  it('sends to every conversation ticked, in one call', async () => {
    // The usual reason to forward artwork is that three people need it;
    // sending it three times over is where somebody gets missed.
    await openChat('Asha Kale');
    hoverBubble();
    fireEvent.click(screen.getByTestId('forward-btn'));
    await waitFor(() => expect(screen.getAllByTestId('forward-target').length).toBeGreaterThan(0));
    const targets = screen.getAllByTestId('forward-target');
    targets.forEach((t) => fireEvent.click(within(t).getByRole('checkbox')));
    fireEvent.click(screen.getByTestId('forward-send'));
    await waitFor(() => expect(calls.forward.length).toBe(1));
    expect(calls.forward[0].id).toBe('m1');
    expect(calls.forward[0].targets.length).toBe(targets.length);
  });

  it('cannot be sent with nothing picked', async () => {
    await openChat('Asha Kale');
    hoverBubble();
    fireEvent.click(screen.getByTestId('forward-btn'));
    await waitFor(() => expect(screen.getByTestId('forward-send')).toBeTruthy());
    expect(screen.getByTestId('forward-send').disabled).toBe(true);
  });

  it('marks a forwarded message, and says who wrote it', async () => {
    // A forwarded line read as the forwarder's own words is how a rumour
    // starts in a shop group.
    state.messages = [{ ...DM_MSG, forwarded: true, forwardedFrom: { id: 'x', from: 'u3' } }];
    await openChat('Asha Kale');
    expect(screen.getByTestId('forwarded-note').textContent).toContain('Bilal Khan');
  });
});

describe('pinning', () => {
  it('loads what is pinned when a conversation opens', async () => {
    // Fetched separately from the thread: a pin from three weeks ago is
    // the one most worth having, and it is past the loaded window.
    await openChat('Asha Kale');
    expect(calls.pinned).toContain('u1_u2');
  });

  it('shows nothing when nothing is pinned', async () => {
    await openChat('Asha Kale');
    expect(screen.queryByTestId('pinned-strip')).toBeNull();
  });

  it('shows a collapsed count, which opens', async () => {
    // A pinned list that takes half the window is one people close and
    // then stop using.
    state.pins = [{ id: 'p1', from: 'u2', text: 'Godown: Plot 14, MIDC', timestamp: NOW, pinnedAt: NOW }];
    await openChat('Asha Kale');
    await waitFor(() => expect(screen.getByTestId('pinned-strip')).toBeTruthy());
    expect(screen.queryByTestId('pinned-item')).toBeNull();
    fireEvent.click(screen.getByTestId('pinned-toggle'));
    expect(screen.getByTestId('pinned-item').textContent).toContain('Plot 14');
  });

  it('pins from the message itself in a DM', async () => {
    await openChat('Asha Kale');
    hoverBubble();
    fireEvent.click(screen.getByTestId('pin-btn'));
    await waitFor(() => expect(calls.pin.length).toBe(1));
    expect(calls.pin[0]).toEqual({ id: 'm1', pinned: true });
  });

  it('is offered to a group admin', async () => {
    await openChat('Production');
    hoverBubble();
    expect(screen.getByTestId('pin-btn')).toBeTruthy();
  });

  it('is NOT offered to an ordinary group member', async () => {
    // A pin anyone can change is one nobody can rely on — and offering a
    // button the server will refuse is worse than not offering it.
    state.groups = [{ id: 'g1', name: 'Production', members: ['u1', 'u2', 'u3'], admin: 'u2', admins: [] }];
    await openChat('Production');
    hoverBubble();
    expect(screen.queryByTestId('pin-btn')).toBeNull();
  });

  it('is offered to somebody who was promoted', async () => {
    state.groups = [{ id: 'g1', name: 'Production', members: ['u1', 'u2', 'u3'], admin: 'u2', admins: [ME] }];
    await openChat('Production');
    hoverBubble();
    expect(screen.getByTestId('pin-btn')).toBeTruthy();
  });
});

describe('mentions', () => {
  it('are offered in a group, not in a DM', async () => {
    // In a DM the other person is already reading it, so an @ is noise.
    await openChat('Asha Kale');
    expect(screen.queryByTestId('mention-btn')).toBeNull();

    await openChat('Production');
    await waitFor(() => expect(screen.getByTestId('mention-btn')).toBeTruthy());
  });

  it('offers the group\u2019s own members, never the whole staff list', async () => {
    // The server drops a mention of somebody outside the group, so
    // offering the name would promise a ping that never arrives.
    state.groups = [{ id: 'g1', name: 'Production', members: ['u1', 'u2'], admin: 'u1', admins: [] }];
    await openChat('Production');
    fireEvent.click(screen.getByTestId('mention-btn'));
    await waitFor(() => expect(screen.getAllByTestId('mention-option').length).toBe(1));
    expect(screen.getByTestId('mention-option').textContent).toContain('Asha Kale');
  });

  it('sends the ids, not just the typed text', async () => {
    // Two people called Ravi would make server-side parsing guesswork.
    await openChat('Production');
    fireEvent.click(screen.getByTestId('mention-btn'));
    await waitFor(() => expect(screen.getAllByTestId('mention-option').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByTestId('mention-option')[0]);
    fireEvent.change(screen.getByTestId('chat-input'), {
      target: { value: `${screen.getByTestId('chat-input').value}please check` },
    });
    fireEvent.click(screen.getByTestId('chat-send'));
    await waitFor(() => expect(calls.sent.length).toBe(1));
    expect(calls.sent[0].mentions).toEqual(['u2']);
  });

  it('does not ping somebody whose name was deleted again', async () => {
    await openChat('Production');
    fireEvent.click(screen.getByTestId('mention-btn'));
    await waitFor(() => expect(screen.getAllByTestId('mention-option').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByTestId('mention-option')[0]);
    // They changed their mind and retyped the line without the name.
    fireEvent.change(screen.getByTestId('chat-input'), { target: { value: 'never mind' } });
    fireEvent.click(screen.getByTestId('chat-send'));
    await waitFor(() => expect(calls.sent.length).toBe(1));
    expect(calls.sent[0].mentions).toBeUndefined();
  });

  it('marks a message that named me', async () => {
    state.messages = [{ ...DM_MSG, mentions: [ME] }];
    await openChat('Asha Kale');
    const bubble = screen.getAllByTestId('chat-bubble')[0];
    expect(bubble.innerHTML).toContain('outline');
  });
});

describe('group settings', () => {
  const openSettings = async () => {
    await openChat('Production');
    fireEvent.click(screen.getByTestId('group-settings-btn'));
    return waitFor(() => expect(screen.getByTestId('group-name')).toBeTruthy());
  };

  it('opens from the member count in the header', async () => {
    await openSettings();
    expect(screen.getByTestId('group-name').value).toBe('Production');
  });

  it('saves a new name, photo and member list together', async () => {
    await openSettings();
    fireEvent.change(screen.getByTestId('group-name'), { target: { value: 'Production Floor' } });
    fireEvent.click(screen.getByTestId('group-save'));
    await waitFor(() => expect(calls.updateGroup.length).toBe(1));
    expect(calls.updateGroup[0].b.name).toBe('Production Floor');
    expect(calls.updateGroup[0].b.members).toContain('u2');
  });

  it('will not save an empty name', async () => {
    await openSettings();
    fireEvent.change(screen.getByTestId('group-name'), { target: { value: '  ' } });
    fireEvent.click(screen.getByTestId('group-save'));
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.updateGroup).toEqual([]);
  });

  it('promotes a member to admin', async () => {
    // One admin is a problem the moment that person is on leave.
    await openSettings();
    fireEvent.click(screen.getAllByTestId('group-promote')[0]);
    await waitFor(() => expect(calls.groupAdmins.length).toBe(1));
    expect(calls.groupAdmins[0].b).toEqual({ uid: 'u2' });
  });

  it('demotes an admin who is not the owner', async () => {
    state.groups = [{ id: 'g1', name: 'Production', members: ['u1', 'u2', 'u3'], admin: 'u1', admins: ['u2'] }];
    await openSettings();
    expect(screen.getAllByTestId('group-admin-badge').length).toBe(1);
    fireEvent.click(screen.getByTestId('group-demote'));
    await waitFor(() => expect(calls.groupAdmins.length).toBe(1));
    expect(calls.groupAdmins[0].b).toEqual({ uid: 'u2', remove: true });
  });

  it('never offers to demote or remove the owner', async () => {
    // A group left ownerless cannot be administered by anybody.
    await openSettings();
    const ownerRow = screen.getAllByTestId('group-member').find((r) => r.textContent.includes('Owner'));
    expect(ownerRow).toBeTruthy();
    expect(within(ownerRow).queryByTestId('group-demote')).toBeNull();
    expect(within(ownerRow).queryByTestId('group-remove-member')).toBeNull();
  });

  it('hands the group over, after asking', async () => {
    await openSettings();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getAllByTestId('group-transfer')[0]);
    await waitFor(() => expect(calls.groupAdmins.length).toBe(1));
    expect(calls.groupAdmins[0].b).toEqual({ uid: 'u2', transfer: true });
  });

  it('does not hand it over if the question is declined', async () => {
    await openSettings();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getAllByTestId('group-transfer')[0]);
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.groupAdmins).toEqual([]);
  });

  it('uploads a group photo through the shrinking preset', async () => {
    await openSettings();
    const input = screen.getByTestId('group-photo-input');
    fireEvent.change(input, { target: { files: [new File(['x'], 'g.png', { type: 'image/png' })] } });
    await waitFor(() => expect(screen.getByTestId('group-photo')).toBeTruthy());
    fireEvent.click(screen.getByTestId('group-save'));
    await waitFor(() => expect(calls.updateGroup.length).toBe(1));
    expect(calls.updateGroup[0].b.photo).toBe('https://x/group.png');
  });

  it('clears the photo with an explicit null, not by omission', async () => {
    state.groups = [{ id: 'g1', name: 'Production', members: ['u1', 'u2'], admin: 'u1', admins: [], photo: 'https://x/old.png' }];
    await openSettings();
    fireEvent.click(screen.getByTestId('group-photo-clear'));
    fireEvent.click(screen.getByTestId('group-save'));
    await waitFor(() => expect(calls.updateGroup.length).toBe(1));
    expect(calls.updateGroup[0].b.photo).toBeNull();
  });

  it('shows an ordinary member the group but no controls', async () => {
    state.groups = [{ id: 'g1', name: 'Production', members: ['u1', 'u2', 'u3'], admin: 'u2', admins: [] }];
    await openSettings();
    expect(screen.getByTestId('group-name').disabled).toBe(true);
    expect(screen.queryByTestId('group-save')).toBeNull();
    expect(screen.queryByTestId('group-promote')).toBeNull();
    // They can still show themselves out.
    expect(screen.getByTestId('group-leave')).toBeTruthy();
  });

  it('leaves the group, and closes the thread', async () => {
    state.groups = [{ id: 'g1', name: 'Production', members: ['u1', 'u2', 'u3'], admin: 'u2', admins: [] }];
    await openSettings();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByTestId('group-leave'));
    await waitFor(() => expect(calls.leave).toEqual(['g1']));
  });
});

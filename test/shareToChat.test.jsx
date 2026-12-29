/**
 * Sending a quotation, bill or job card into a chat, and how the card
 * reads once it is there.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const shares = [];
let failFor = null;

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (_r, cb) => {
    cb({ val: () => ({ u2: { name: 'Ravi' }, u3: { name: 'Sana' }, u4: { name: 'Left Person', active: false } }) });
    return () => {};
  },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    chatApi: {
      ...actual.chatApi,
      conversations: vi.fn(async () => ([
        { convId: 'd1', isGroup: false, otherId: 'u2' },
        { convId: 'd2', isGroup: false, otherId: 'u3' },
        { convId: 'd4', isGroup: false, otherId: 'u4' },
      ])),
      groups: vi.fn(async () => ([{ id: 'g1', name: 'Production' }])),
      shareDoc: vi.fn(async (body) => {
        if (failFor && body.to === failFor) throw new Error('nope');
        shares.push(body);
        return { id: 'm1', doc: { kind: body.kind, id: body.id } };
      }),
    },
  };
});

const { default: ShareToChat } = await import('../src/components/common/ShareToChat.jsx');

beforeEach(() => { shares.length = 0; failFor = null; });

const open = async (props = {}) => {
  renderScreen(ShareToChat, { props: { kind: 'quotation', id: 'q1', title: 'QT-26-27-012 — Royal Wedding', ...props } });
  fireEvent.click(screen.getByTestId('share-to-chat'));
  await waitFor(() => expect(screen.getByTestId('share-chat-modal')).toBeTruthy());
};

describe('choosing where to send it', () => {
  it('offers the groups you are in and the people you talk to', async () => {
    await open();
    await waitFor(() => expect(screen.getAllByTestId('share-target').length).toBe(3));
    const text = screen.getAllByTestId('share-target').map((n) => n.textContent).join('|');
    expect(text).toMatch(/Production/);
    expect(text).toMatch(/Ravi/);
    expect(text).toMatch(/Sana/);
    expect(text).not.toMatch(/Left Person/);
  });

  it('says what is being shared, so you cannot send the wrong bill', async () => {
    await open();
    expect(screen.getByTestId('share-what').textContent).toMatch(/QT-26-27-012/);
  });

  it('will not send until something is picked', async () => {
    await open();
    await waitFor(() => expect(screen.getAllByTestId('share-target').length).toBe(3));
    expect(screen.getByTestId('share-send').disabled).toBe(true);
  });
});

describe('what goes to the server', () => {
  it('sends only the kind and the id, never a card', async () => {
    await open();
    await waitFor(() => expect(screen.getAllByTestId('share-target').length).toBe(3));
    fireEvent.click(within(screen.getAllByTestId('share-target')[0]).getByRole('checkbox'));
    fireEvent.click(screen.getByTestId('share-send'));
    await waitFor(() => expect(shares.length).toBe(1));
    expect(shares[0].kind).toBe('quotation');
    expect(shares[0].id).toBe('q1');
    // The card is the server's to build; anything resembling one here
    // would be a number the document never said.
    expect(shares[0].doc).toBeUndefined();
    expect(shares[0].number).toBeUndefined();
    expect(shares[0].amount).toBeUndefined();
  });

  it('sends one message per conversation picked', async () => {
    await open();
    await waitFor(() => expect(screen.getAllByTestId('share-target').length).toBe(3));
    const rows = screen.getAllByTestId('share-target');
    fireEvent.click(within(rows[0]).getByRole('checkbox'));
    fireEvent.click(within(rows[1]).getByRole('checkbox'));
    fireEvent.click(screen.getByTestId('share-send'));
    await waitFor(() => expect(shares.length).toBe(2));
    expect(shares[0].isGroup).toBe(true);
    expect(shares[1].isGroup).toBe(false);
  });

  it('carries the note when one is typed', async () => {
    await open();
    await waitFor(() => expect(screen.getAllByTestId('share-target').length).toBe(3));
    fireEvent.click(within(screen.getAllByTestId('share-target')[0]).getByRole('checkbox'));
    fireEvent.change(screen.getByTestId('share-note'), { target: { value: 'please check rate' } });
    fireEvent.click(screen.getByTestId('share-send'));
    await waitFor(() => expect(shares.length).toBe(1));
    expect(shares[0].text).toBe('please check rate');
  });

  it('one refusal does not lose the others', async () => {
    // Sent one at a time for exactly this reason.
    failFor = 'g1';
    await open();
    await waitFor(() => expect(screen.getAllByTestId('share-target').length).toBe(3));
    const rows = screen.getAllByTestId('share-target');
    fireEvent.click(within(rows[0]).getByRole('checkbox'));
    fireEvent.click(within(rows[1]).getByRole('checkbox'));
    fireEvent.click(screen.getByTestId('share-send'));
    await waitFor(() => expect(shares.length).toBe(1));
    expect(shares[0].to).toBe('u2');
  });
});

describe('the button itself', () => {
  it('draws nothing without a document to share', () => {
    renderScreen(ShareToChat, { props: { kind: null, id: null } });
    expect(screen.queryByTestId('share-to-chat')).toBeNull();
  });
});

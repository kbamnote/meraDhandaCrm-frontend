/**
 * Opening on last time's screen, and lists shown at once on a second visit.
 * Speed is only worth it if nobody sees somebody else's data, or a list known
 * to be old, so those are what is pinned here.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';

const handlers = vi.hoisted(() => new Map());
vi.mock('socket.io-client', () => {
  const socket = {
    connected: false, auth: {}, active: true, io: { on() {}, off() {} },
    on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, new Set()); handlers.get(ev).add(fn); return socket; },
    off(ev, fn) { handlers.get(ev)?.delete(fn); return socket; },
    emit() {}, connect() {}, disconnect() {},
  };
  return { io: () => socket, default: () => socket };
});

const net = vi.hoisted(() => ({ calls: [], answer: null }));
vi.mock('axios', () => {
  const client = {
    get: (url) => { net.calls.push(url); return net.answer(url); },
    interceptors: { request: { use() {} }, response: { use() {} } }, defaults: { headers: { common: {} } },
  };
  return { default: { create: () => client } };
});

const { AuthProvider, useAuth } = await import('../src/context/AuthContext.jsx');
const { setToken, savedSession, clearToken } = await import('../src/services/api.js');
const { onValue, ref, db, socket, authSocket } = await import('../src/services/realtime.js');
const { smallImage } = await import('../src/utils/smallImage.js');
const { setPageLoaders, prefetchRoute } = await import('../src/utils/prefetch.js');

const fire = (ev, msg) => [...(handlers.get(ev) || [])].forEach((fn) => fn(msg));
const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const later = () => { let done; const promise = new Promise((ok, no) => { done = { ok, no }; }); return { promise, ...done }; };
const failure = (status) => Object.assign(new Error('x'), status ? { response: { status } } : {});

function Who() {
  const { user, profile, tenant, loading } = useAuth();
  return <p>{loading ? 'waiting' : user ? `${profile.name} at ${tenant?.name} as ${profile.role}` : 'signed out'}</p>;
}
const me = (role = 'owner') => ({ data: { user: { uid: 'u1' }, profile: { id: 'u1', name: 'Asha', role } } });
const shop = { data: { tenant: { id: 't1', name: 'Print Co' } } };

beforeEach(() => { localStorage.clear(); net.calls.length = 0; });

describe('opening the website again', () => {
  const visit = async (answers) => { net.answer = (url) => (url === '/auth/me' ? answers.me : answers.tenant); return render(<AuthProvider><Who /></AuthProvider>); };

  it('asks who you are and your company together, and remembers the answer', async () => {
    setToken('token-of-asha-0000000000001');
    const slow = later();
    const view = await visit({ me: slow.promise, tenant: Promise.resolve(shop) });
    expect(net.calls).toEqual(['/tenant', '/auth/me']);
    expect(screen.getByText('waiting')).toBeTruthy();
    await act(async () => slow.ok(me()));
    expect(screen.getByText('Asha at Print Co as owner')).toBeTruthy();
    view.unmount();

    // Second visit: on screen before the server has said anything, then corrected.
    const again = later();
    await visit({ me: again.promise, tenant: Promise.resolve(shop) });
    expect(screen.getByText('Asha at Print Co as owner')).toBeTruthy();
    await act(async () => again.ok(me('staff')));
    await waitFor(() => expect(screen.getByText('Asha at Print Co as staff')).toBeTruthy());
  });

  const remembered = async () => {
    setToken('token-of-asha-0000000000001');
    const view = await visit({ me: Promise.resolve(me()), tenant: Promise.resolve(shop) });
    await screen.findByText('Asha at Print Co as owner'); view.unmount();
  };

  it('signs out somebody the server refuses, but not for a dropped connection', async () => {
    for (const [status, shown] of [[403, 'signed out'], [401, 'signed out'], [502, 'Asha at Print Co as owner'], [0, 'Asha at Print Co as owner']]) {
      await remembered();
      const refused = Promise.reject(failure(status)); refused.catch(() => {});
      const view = await visit({ me: refused, tenant: Promise.resolve(shop) });
      await act(async () => { await tick(); });
      expect(screen.getByText(shown), String(status)).toBeTruthy();
      view.unmount();
    }
  });

  it('never opens on one person for the login of another, or after signing out', async () => {
    await remembered();
    setToken('token-of-ravi-0000000000002');
    expect(savedSession()).toBeNull();
    setToken('token-of-asha-0000000000001');
    expect(savedSession().profile.name).toBe('Asha');
    clearToken(); setToken('token-of-asha-0000000000001');
    expect(savedSession()).toBeNull();
  });
});

describe('lists', () => {
  const watch = (path, opts) => { const seen = []; const off = onValue(ref(db, path), (s) => seen.push(s.val()), opts); return { seen, off }; };

  it('does not load twice when the first connection comes just after the page', async () => {
    net.answer = async () => ({ data: { a: { n: 1 } } });
    const { off } = watch('mpw/jobs'); await tick();
    socket.connected = true; fire('connect'); await tick();
    expect(net.calls).toEqual(['/db/jobs']);
    fire('connect'); await tick(); // a later one follows a gap, so it reloads
    expect(net.calls).toEqual(['/db/jobs', '/db/jobs']);
    off();
  });

  it('shows the list at once on a second visit, then the fresh one', async () => {
    net.answer = async () => ({ data: { a: { n: 1 } } });
    watch('mpw/vendors').off(); const first = watch('mpw/vendors'); await tick(); first.off();
    const slow = later(); net.answer = () => slow.promise;
    const { seen, off } = watch('mpw/vendors'); await tick();
    expect(seen).toEqual([{ a: { n: 1 } }]);
    slow.ok({ data: { a: { n: 2 } } }); await tick();
    expect(seen.at(-1)).toEqual({ a: { n: 2 } }); off();
  });

  it('shows nothing old: after a change, a lost connection or another login it waits', async () => {
    const spoil = {
      change: () => fire('data:change', { path: 'mpw/clients', id: 'a' }),
      lost: () => fire('disconnect'),
      login: () => authSocket('somebody-else'),
      down: () => { socket.connected = false; },
    };
    for (const [name, act1] of Object.entries(spoil)) {
      socket.connected = true;
      net.answer = async () => ({ data: { a: { n: 1 } } });
      const first = watch('mpw/clients'); await tick(); first.off();
      act1();
      const slow = later(); net.answer = () => slow.promise;
      const { seen, off } = watch('mpw/clients'); await tick();
      expect(seen, name).toEqual([]);
      slow.ok({ data: {} }); await tick(); off();
    }
    socket.connected = true;
  });

  it('does not keep a list that was on its way while the connection was lost', async () => {
    socket.connected = true;
    const slow = later(); net.answer = () => slow.promise;
    const first = watch('mpw/expenses'); fire('disconnect');
    slow.ok({ data: { a: { n: 1 } } }); await tick(); first.off();
    const next = later(); net.answer = () => next.promise;
    const { seen, off } = watch('mpw/expenses'); await tick();
    expect(seen).toEqual([]); next.ok({ data: {} }); await tick(); off();
  });

  it('keeps what is on screen when the server cannot be reached, and clears it when refused', async () => {
    net.answer = async () => ({ data: { a: { n: 1 } } });
    const { seen, off } = watch('mpw/products'); await tick();
    net.answer = () => Promise.reject(failure()); fire('connect'); await tick();
    expect(seen.at(-1)).toEqual({ a: { n: 1 } });
    net.answer = () => Promise.reject(failure(403)); fire('connect'); await tick();
    expect(seen.at(-1)).toBeNull(); off();
  });

  it('a signal says something changed and downloads nothing', async () => {
    const { seen, off } = watch('mpw/dailyReports', { signal: true }); await tick();
    expect([seen.length, net.calls.length]).toEqual([0, 0]);
    fire('data:change', { path: 'mpw/dailyReports', id: 'r1' }); await tick(100);
    expect([seen.length, net.calls.length]).toEqual([1, 0]); off();
  });
});

describe('small helpers', () => {
  it('asks the picture store for a small copy, and leaves other addresses alone', () => {
    expect(smallImage('https://res.cloudinary.com/c/image/upload/v12/a/logo.png', 160)).toBe('https://res.cloudinary.com/c/image/upload/c_limit,w_160,q_auto,f_auto/v12/a/logo.png');
    for (const other of ['/logo.png', 'https://example.com/image/upload/v1/x.png', '', undefined, 'https://res.cloudinary.com/c/image/upload/w_10/v12/x.png']) expect(smallImage(other, 160)).toBe(other);
  });

  it('fetches a page once, by its menu address, and again if that failed', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({});
    setPageLoaders({ 'accounting/sales': load });
    prefetchRoute('/accounting/sales?tab=x'); await tick();
    prefetchRoute('/accounting/sales'); prefetchRoute('/accounting/sales'); prefetchRoute('/nowhere');
    expect(load).toHaveBeenCalledTimes(2);
  });
});

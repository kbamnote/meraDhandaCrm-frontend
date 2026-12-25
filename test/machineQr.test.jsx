/**
 * The machine QR flow, from the two sides that matter:
 * the engineer who has no login, and the shop: its blocks, its staff scanning,
 * and the manager who prints the sticker.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { Routes, Route } from 'react-router-dom';
import { renderScreen, OWNER, STAFF } from './renderScreen';
import MachineServicePage from '../src/pages/MachineServicePage';
import MachineHistoryPage from '../src/pages/MachineHistoryPage';
import { machineQrApi, machineAdminApi } from '../src/services/api';
import { MACHINE_TEXT } from '../src/components/machines/text';

vi.mock('qrcode', () => ({ default: { toString: () => Promise.resolve('<svg data-qr="1"></svg>') } }));

/*
 * renderScreen mounts a component bare inside a MemoryRouter, with no
 * <Routes>, so useParams() would be empty and the page would never see its
 * token. This wrapper supplies the route pattern.
 */
function ServiceAtToken() {
  return (
    <Routes>
      <Route path="/service/:token" element={<MachineServicePage />} />
    </Routes>
  );
}

const NOBODY = { ...OWNER, user: null, profile: null };
const MACHINE = { name: 'Offset Press Machine', number: 'OFF-001', dept: 'offset', lastServiceDate: '2026-04-06', nextDueDate: '2026-05-06' };

beforeEach(() => vi.restoreAllMocks());

describe('the engineer scanning a sticker', () => {
  it('names the machine so they know they scanned the right one', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    await waitFor(() => expect(screen.getByTestId('machine-name').textContent).toBe('Offset Press Machine'));
  });

  it('says plainly when the sticker is dead, and why', async () => {
    vi.spyOn(machineQrApi, 'machine').mockRejectedValue({ response: { data: { error: 'This QR code is not valid' } } });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/dead' });
    await waitFor(() => expect(screen.getByTestId('qr-invalid')).toBeTruthy());
    // A revoked sticker is the common case, so the page should hint at it.
    expect(screen.getByTestId('qr-invalid').textContent).toMatch(/replaced/i);
  });

  it('will not ask for a code until a full mobile number is typed', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    expect(screen.getByTestId('request-otp').disabled).toBe(true);
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    expect(screen.getByTestId('request-otp').disabled).toBe(false);
  });

  it('repeats the server\'s non-committal answer rather than confirming the number is known', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    const msg = 'If that number is registered with the shop, a code is on its way.';
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: msg });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    // The page must not say "code sent" — it does not know that.
    await waitFor(() => expect(screen.getByTestId('otp-message').textContent).toBe(msg));
  });

  it('opens the report form once the code is accepted, naming the engineer', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: 'sent' });
    vi.spyOn(machineQrApi, 'verifyOtp').mockResolvedValue({ ok: true, sessionToken: 's1', engineerName: 'Vipin Graphics', person: { kind: 'vendor', id: 'v1', name: 'Vipin Graphics' } });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    await waitFor(() => screen.getByTestId('code-input'));
    fireEvent.change(screen.getByTestId('code-input'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('verify-otp'));
    // Verifying now asks who is holding the phone before the report form.
    await waitFor(() => screen.getByTestId('who-continue'));
    fireEvent.click(screen.getByTestId('who-continue'));
    await waitFor(() => expect(screen.getByTestId('verified-as').textContent).toMatch(/Vipin Graphics/));
    expect(screen.getByTestId('work-done')).toBeTruthy();
  });

  it('refuses to file a report with no work described', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: 'sent' });
    vi.spyOn(machineQrApi, 'verifyOtp').mockResolvedValue({ ok: true, sessionToken: 's1', engineerName: 'Vipin', person: { kind: 'vendor', id: 'v1', name: 'Vipin' } });
    const file = vi.spyOn(machineQrApi, 'fileService').mockResolvedValue({ ok: true });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    await waitFor(() => screen.getByTestId('code-input'));
    fireEvent.change(screen.getByTestId('code-input'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('verify-otp'));
    // Verifying now asks who is holding the phone before the report form.
    await waitFor(() => screen.getByTestId('who-continue'));
    fireEvent.click(screen.getByTestId('who-continue'));
    await waitFor(() => screen.getByTestId('submit-service'));
    fireEvent.click(screen.getByTestId('submit-service'));
    await waitFor(() => expect(screen.getByTestId('error').textContent).toMatch(/what work was done/i));
    expect(file).not.toHaveBeenCalled();
  });

  it('sends the session token with the report, not a login', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: 'sent' });
    vi.spyOn(machineQrApi, 'verifyOtp').mockResolvedValue({ ok: true, sessionToken: 'sess-abc', engineerName: 'Vipin', person: { kind: 'vendor', id: 'v1', name: 'Vipin' } });
    const file = vi.spyOn(machineQrApi, 'fileService').mockResolvedValue({ ok: true });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    await waitFor(() => screen.getByTestId('code-input'));
    fireEvent.change(screen.getByTestId('code-input'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('verify-otp'));
    // Verifying now asks who is holding the phone before the report form.
    await waitFor(() => screen.getByTestId('who-continue'));
    fireEvent.click(screen.getByTestId('who-continue'));
    await waitFor(() => screen.getByTestId('work-done'));
    fireEvent.change(screen.getByTestId('work-done'), { target: { value: 'Replaced the blanket, cleaned rollers' } });
    fireEvent.click(screen.getByTestId('submit-service'));
    await waitFor(() => expect(file).toHaveBeenCalled());
    const [tok, body] = file.mock.calls[0];
    expect(tok).toBe('tok123');
    expect(body.sessionToken).toBe('sess-abc');
    expect(body.workDone).toMatch(/blanket/);
    await waitFor(() => expect(screen.getByTestId('service-done')).toBeTruthy());
  });
});

const M1 = { id: 'm1', name: 'Flex Printer', number: 'FX-1', status: 'down', lastDate: '2026-12-01', nextDate: '2026-12-10', overdue: true, hasQr: true, entries: 2, breakdowns: 1, openBreakdowns: 1 };
const M2 = { id: 'm2', name: 'Cutter', status: 'operational', hasQr: false, entries: 0, breakdowns: 0, openBreakdowns: 0 };
const RECORDS = [
  { id: 'r2', kind: 'maintenance', serviceDate: '2026-12-01', workDone: 'Oiled the rail', partsReplaced: [], photos: [], employee: { id: 'u4', name: 'Sunil' }, verification: { viaQr: true } },
  { id: 'r1', kind: 'breakdown', serviceDate: '2026-11-20', complaint: 'Head jam', open: true, partsReplaced: [], photos: [], employee: { id: 'u4', name: 'Sunil' } },
];
const mockShop = (machine = M1, canManageQr = true) => {
  vi.spyOn(machineAdminApi, 'list').mockResolvedValue({ canManageQr, machines: [M1, M2], older: [{ id: 'o', kind: 'note', machineName: 'Sold press', title: 'Head cleaned', serviceDate: '2025-01-01' }] });
  vi.spyOn(machineAdminApi, 'getQr').mockResolvedValue({ token: 'tok' });
  return vi.spyOn(machineAdminApi, 'history').mockResolvedValue({ canManageQr, machine, records: RECORDS });
};

describe('our own staff scanning', () => {
  it('go straight to the form under their own name, with no code to ask for', async () => {
    vi.spyOn(machineAdminApi, 'scan').mockResolvedValue({ machine: M1 });
    const add = vi.spyOn(machineAdminApi, 'addRecord').mockResolvedValue({ ok: true });
    renderScreen(ServiceAtToken, { auth: STAFF, route: '/service/tok123' });
    await waitFor(() => expect(screen.getByTestId('staff-update').textContent).toMatch(/Test Owner/));
    expect(screen.queryByTestId('mobile-input')).toBeNull();
    fireEvent.change(screen.getByLabelText(/Kya kaam kiya|What work was done/), { target: { value: 'Cleaned heads' } });
    fireEvent.click(screen.getByTestId('fixed'));
    fireEvent.click(screen.getByTestId('save-entry'));
    await waitFor(() => screen.getByTestId('staff-saved'));
    expect(add.mock.calls[0][0]).toBe('m1');
    expect(add.mock.calls[0][1]).toMatchObject({ kind: 'maintenance', workDone: 'Cleaned heads', viaQr: true, fixed: true });
  });

  it('a breakdown asks only what is wrong', async () => {
    vi.spyOn(machineAdminApi, 'scan').mockResolvedValue({ machine: M2 });
    const add = vi.spyOn(machineAdminApi, 'addRecord').mockResolvedValue({ ok: true });
    renderScreen(ServiceAtToken, { auth: STAFF, route: '/service/tok123' });
    fireEvent.click(await screen.findByTestId('kind-breakdown'));
    expect(screen.queryByLabelText(/Kya kaam kiya/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/kharabi/), { target: { value: 'Belt snapped' } });
    fireEvent.click(screen.getByTestId('save-entry'));
    await waitFor(() => expect(add).toHaveBeenCalled());
    expect(add.mock.calls[0][1]).toMatchObject({ kind: 'breakdown', complaint: 'Belt snapped', fixed: false });
  });

  it('somebody signed in to another shop is treated as an outside engineer', async () => {
    vi.spyOn(machineAdminApi, 'scan').mockRejectedValue({ response: { status: 404 } });
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    renderScreen(ServiceAtToken, { auth: STAFF, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
  });

  it('somebody not signed in is offered the way in, back to this machine', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    expect((await screen.findByTestId('staff-sign-in')).getAttribute('href')).toBe('/login?next=/service/tok123');
  });
});

describe('Machine History', () => {
  it('shows a block for every machine, and opens only the one that was picked', async () => {
    const history = mockShop();
    renderScreen(MachineHistoryPage);
    const blocks = await screen.findAllByTestId('machine-block');
    expect(blocks.map((b) => b.textContent)).toEqual([expect.stringContaining('Flex Printer'), expect.stringContaining('Cutter')]);
    expect(screen.getByTestId('older').textContent).toMatch(/Sold press/);
    expect(history).not.toHaveBeenCalled();
    fireEvent.click(blocks[0]);
    await waitFor(() => expect(screen.getByTestId('machine-title').textContent).toBe('Flex Printer'));
    expect(history).toHaveBeenCalledWith('m1');
    expect(screen.getAllByTestId('machine-record')).toHaveLength(2);
    expect(screen.getAllByTestId('machine-record')[0].textContent).toMatch(/Sunil/);
  });

  it('separates breakdowns from maintenance', async () => {
    mockShop();
    renderScreen(MachineHistoryPage, { route: '/machine-history?machine=m1' });
    fireEvent.click(await screen.findByTestId('show-breakdown'));
    expect(screen.getAllByTestId('machine-record')).toHaveLength(1);
    expect(screen.getByTestId('machine-record').textContent).toMatch(/Head jam/);
  });

  it('prints the sticker in use without making a new one', async () => {
    mockShop();
    const issue = vi.spyOn(machineAdminApi, 'issueQr').mockResolvedValue({ token: 'new' });
    renderScreen(MachineHistoryPage, { route: '/machine-history?machine=m1' });
    await waitFor(() => expect(screen.getByTestId('qr-image')).toBeTruthy());
    const doc = { write: vi.fn(), close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue({ document: doc, print: vi.fn() });
    fireEvent.click(screen.getByTestId('print-qr'));
    expect(doc.write.mock.calls[0][0]).toMatch(/Flex Printer[\s\S]*data-qr/);
    expect(issue).not.toHaveBeenCalled();
  });

  it('warns that a new code stops the sticker already on the machine', async () => {
    mockShop();
    const issue = vi.spyOn(machineAdminApi, 'issueQr').mockResolvedValue({ token: 'new' });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderScreen(MachineHistoryPage, { route: '/machine-history?machine=m1' });
    fireEvent.click(await screen.findByTestId('new-qr'));
    expect(confirm.mock.calls[0][0]).toMatch(/sticker/);
    expect(issue).not.toHaveBeenCalled();
  });

  it('makes a first code without asking, and hides QR codes from everybody else', async () => {
    mockShop(M2);
    const issue = vi.spyOn(machineAdminApi, 'issueQr').mockResolvedValue({ token: 'new' });
    const view = renderScreen(MachineHistoryPage, { route: '/machine-history?machine=m2' });
    fireEvent.click(await screen.findByTestId('make-qr'));
    await waitFor(() => expect(issue).toHaveBeenCalledWith('m2'));
    view.unmount();
    mockShop(M1, false);
    renderScreen(MachineHistoryPage, { auth: STAFF, route: '/machine-history?machine=m1' });
    await screen.findByTestId('machine-title');
    expect(screen.queryByTestId('machine-qr')).toBeNull();
  });

  it('asks the server at the address it answers on', async () => {
    const { default: api } = await import('../src/services/api');
    if (!api?.get) return;
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: {} });
    await machineAdminApi.history('m1');
    expect(get.mock.calls[0][0]).toBe('/ops/machines/m1/service-history');
  });

  it('has every word in all six languages', () => {
    for (const [key, entry] of Object.entries(MACHINE_TEXT)) {
      for (const lang of ['en', 'hi', 'hinglish', 'gu', 'mr', 'mwr']) expect(entry[lang], `${key}.${lang}`).toBeTruthy();
    }
  });
});

/**
 * "Who are you?" — the step between the code and the report.
 *
 * This log exists to say who worked on the machine, so the question is asked
 * every time. What changes is how much work it is: a number the shop already
 * holds is pre-filled and pre-chosen, and a stranger has to type a name.
 */
describe('saying who you are', () => {
  const walkToWho = async (person) => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: 'sent' });
    vi.spyOn(machineQrApi, 'verifyOtp').mockResolvedValue({
      ok: true, sessionToken: 's1', engineerName: person.name, person,
    });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    await waitFor(() => screen.getByTestId('code-input'));
    fireEvent.change(screen.getByTestId('code-input'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('verify-otp'));
    await waitFor(() => screen.getByTestId('who-continue'));
  };

  it('a number nobody knows is asked for a name, and cannot skip it', async () => {
    await walkToWho({ kind: 'unknown', id: null, name: null });
    expect(screen.getByTestId('not-recognised')).toBeTruthy();
    expect(screen.getByTestId('who-name').value).toBe('');
    // An anonymous row in a machine's history is barely a history.
    expect(screen.getByTestId('who-continue').disabled).toBe(true);
    fireEvent.change(screen.getByTestId('who-name'), { target: { value: 'Ramesh' } });
    expect(screen.getByTestId('who-continue').disabled).toBe(false);
  });

  it('a number on file is named back, not asked to type it again', async () => {
    await walkToWho({ kind: 'vendor', id: 'v1', name: 'Vipin Graphics' });
    expect(screen.getByTestId('recognised').textContent).toContain('Vipin Graphics');
    expect(screen.getByTestId('who-name').value).toBe('Vipin Graphics');
    expect(screen.getByTestId('who-continue').disabled).toBe(false);
  });

  it('a staff number arrives with "I work here" already chosen', async () => {
    await walkToWho({ kind: 'staff', id: 'u1', name: 'Akshay Sahare' });
    // Pre-chosen, so the shop's own people tap straight through.
    expect(screen.getByTestId('role-staff')).toBeTruthy();
    fireEvent.click(screen.getByTestId('who-continue'));
    await waitFor(() => expect(screen.getByTestId('verified-as').textContent).toMatch(/works here/));
  });

  it('a vendor number arrives as an outside engineer', async () => {
    await walkToWho({ kind: 'vendor', id: 'v1', name: 'Vipin Graphics' });
    fireEvent.click(screen.getByTestId('who-continue'));
    await waitFor(() => expect(screen.getByTestId('verified-as').textContent).toMatch(/outside engineer/));
  });

  it('sends the name and the role with the report', async () => {
    await walkToWho({ kind: 'unknown', id: null, name: null });
    const file = vi.spyOn(machineQrApi, 'fileService').mockResolvedValue({ ok: true });
    fireEvent.change(screen.getByTestId('who-name'), { target: { value: 'Ramesh' } });
    fireEvent.click(screen.getByTestId('role-staff'));
    fireEvent.click(screen.getByTestId('who-continue'));
    await waitFor(() => screen.getByTestId('work-done'));
    fireEvent.change(screen.getByTestId('work-done'), { target: { value: 'Cleaned the head' } });
    fireEvent.click(screen.getByTestId('submit-service'));
    await waitFor(() => expect(file).toHaveBeenCalled());
    const body = file.mock.calls[0][1];
    expect(body.filedByName).toBe('Ramesh');
    expect(body.role).toBe('staff');
  });
});

/**
 * Seeing what was done last time.
 *
 * Not on the bare scan — a sticker hangs where people walk past — but once a
 * number has answered the code, the person is at the machine with a reason to
 * be there, and the last few jobs stop them repeating a repair.
 */
describe('the last few jobs', () => {
  const JOBS = [
    { id: 'r1', kind: 'service', serviceDate: '2026-12-01', complaint: 'Streaking', workDone: 'Cleaned the head', partsReplaced: [{ name: 'Belt', qty: 2 }], byName: 'Vipin Graphics', byStaff: false },
    { id: 'r2', kind: 'maintenance', serviceDate: '2026-11-20', workDone: 'Oiled', partsReplaced: [], byName: 'Akshay Sahare', byStaff: true },
  ];

  it('are not shown by scanning alone', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    const hist = vi.spyOn(machineQrApi, 'history').mockResolvedValue({ records: JOBS });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    // The page is open and nobody has proved anything yet.
    expect(screen.queryByTestId('past-jobs')).toBeNull();
    expect(hist).not.toHaveBeenCalled();
  });

  it('appear on the report form once the code is accepted', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: 'sent' });
    vi.spyOn(machineQrApi, 'verifyOtp').mockResolvedValue({
      ok: true, sessionToken: 's1', engineerName: 'Vipin', person: { kind: 'vendor', id: 'v1', name: 'Vipin' },
    });
    const hist = vi.spyOn(machineQrApi, 'history').mockResolvedValue({ records: JOBS });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    await waitFor(() => screen.getByTestId('code-input'));
    fireEvent.change(screen.getByTestId('code-input'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('verify-otp'));
    await waitFor(() => screen.getByTestId('who-continue'));
    fireEvent.click(screen.getByTestId('who-continue'));
    await waitFor(() => screen.getByTestId('past-jobs'));

    // The session token is what earns it, not the token in the URL.
    expect(hist).toHaveBeenCalledWith('tok123', 's1');
    expect(screen.getAllByTestId('past-job').length).toBe(2);
    const block = screen.getByTestId('past-jobs');
    expect(block.textContent).toContain('Cleaned the head');
    expect(block.textContent).toContain('Belt');
    expect(block.textContent).toContain('×2');
    // Who filed it, and whether they work here.
    expect(block.textContent).toContain('Akshay Sahare');
  });

  it('say so plainly when the machine has no history', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: 'sent' });
    vi.spyOn(machineQrApi, 'verifyOtp').mockResolvedValue({
      ok: true, sessionToken: 's1', engineerName: 'Vipin', person: { kind: 'vendor', id: 'v1', name: 'Vipin' },
    });
    vi.spyOn(machineQrApi, 'history').mockResolvedValue({ records: [] });
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    await waitFor(() => screen.getByTestId('code-input'));
    fireEvent.change(screen.getByTestId('code-input'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('verify-otp'));
    await waitFor(() => screen.getByTestId('who-continue'));
    fireEvent.click(screen.getByTestId('who-continue'));
    await waitFor(() => screen.getByTestId('no-past-jobs'));
  });

  it('a failed history load does not block the report', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: 'sent' });
    vi.spyOn(machineQrApi, 'verifyOtp').mockResolvedValue({
      ok: true, sessionToken: 's1', engineerName: 'Vipin', person: { kind: 'vendor', id: 'v1', name: 'Vipin' },
    });
    vi.spyOn(machineQrApi, 'history').mockRejectedValue(new Error('offline'));
    renderScreen(ServiceAtToken, { auth: NOBODY, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    await waitFor(() => screen.getByTestId('code-input'));
    fireEvent.change(screen.getByTestId('code-input'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('verify-otp'));
    await waitFor(() => screen.getByTestId('who-continue'));
    fireEvent.click(screen.getByTestId('who-continue'));
    // Filing the report is the point; history is a convenience on top of it.
    await waitFor(() => screen.getByTestId('work-done'));
    expect(screen.getByTestId('no-past-jobs')).toBeTruthy();
  });

  it('a signed-in staff member sees them straight away, no code', async () => {
    vi.spyOn(machineAdminApi, 'scan').mockResolvedValue({
      machine: { ...MACHINE, lastDate: '2026-12-01', nextDate: '2027-01-01' },
      records: JOBS,
    });
    renderScreen(ServiceAtToken, { auth: STAFF, route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('staff-update'));
    expect(screen.getByTestId('past-jobs')).toBeTruthy();
    expect(screen.getAllByTestId('past-job').length).toBe(2);
  });
});

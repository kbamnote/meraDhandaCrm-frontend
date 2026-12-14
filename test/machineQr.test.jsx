/**
 * The machine QR flow, from the two sides that matter:
 * the engineer who has no login, and the manager who issues the sticker.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { Routes, Route } from 'react-router-dom';
import { renderScreen, OWNER, STAFF } from './renderScreen';
import MachineServicePage from '../src/pages/MachineServicePage';
import MachineQrPage from '../src/pages/MachineQrPage';
import { machineQrApi, machineAdminApi, dbApi } from '../src/services/api';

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

const MACHINE = { name: 'Offset Press Machine', number: 'OFF-001', dept: 'offset', lastServiceDate: '2026-04-06', nextDueDate: '2026-05-06' };

beforeEach(() => vi.restoreAllMocks());

describe('the engineer scanning a sticker', () => {
  it('names the machine so they know they scanned the right one', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    renderScreen(ServiceAtToken, { route: '/service/tok123' });
    await waitFor(() => expect(screen.getByTestId('machine-name').textContent).toBe('Offset Press Machine'));
  });

  it('says plainly when the sticker is dead, and why', async () => {
    vi.spyOn(machineQrApi, 'machine').mockRejectedValue({ response: { data: { error: 'This QR code is not valid' } } });
    renderScreen(ServiceAtToken, { route: '/service/dead' });
    await waitFor(() => expect(screen.getByTestId('qr-invalid')).toBeTruthy());
    // A revoked sticker is the common case, so the page should hint at it.
    expect(screen.getByTestId('qr-invalid').textContent).toMatch(/replaced/i);
  });

  it('will not ask for a code until a full mobile number is typed', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    renderScreen(ServiceAtToken, { route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    expect(screen.getByTestId('request-otp').disabled).toBe(true);
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    expect(screen.getByTestId('request-otp').disabled).toBe(false);
  });

  it('repeats the server\'s non-committal answer rather than confirming the number is known', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    const msg = 'If that number is registered with the shop, a code is on its way.';
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: msg });
    renderScreen(ServiceAtToken, { route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    // The page must not say "code sent" — it does not know that.
    await waitFor(() => expect(screen.getByTestId('otp-message').textContent).toBe(msg));
  });

  it('opens the report form once the code is accepted, naming the engineer', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: 'sent' });
    vi.spyOn(machineQrApi, 'verifyOtp').mockResolvedValue({ ok: true, sessionToken: 's1', engineerName: 'Vipin Graphics' });
    renderScreen(ServiceAtToken, { route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    await waitFor(() => screen.getByTestId('code-input'));
    fireEvent.change(screen.getByTestId('code-input'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('verify-otp'));
    await waitFor(() => expect(screen.getByTestId('verified-as').textContent).toMatch(/Vipin Graphics/));
    expect(screen.getByTestId('work-done')).toBeTruthy();
  });

  it('refuses to file a report with no work described', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: 'sent' });
    vi.spyOn(machineQrApi, 'verifyOtp').mockResolvedValue({ ok: true, sessionToken: 's1', engineerName: 'Vipin' });
    const file = vi.spyOn(machineQrApi, 'fileService').mockResolvedValue({ ok: true });
    renderScreen(ServiceAtToken, { route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    await waitFor(() => screen.getByTestId('code-input'));
    fireEvent.change(screen.getByTestId('code-input'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('verify-otp'));
    await waitFor(() => screen.getByTestId('submit-service'));
    fireEvent.click(screen.getByTestId('submit-service'));
    await waitFor(() => expect(screen.getByTestId('error').textContent).toMatch(/what work was done/i));
    expect(file).not.toHaveBeenCalled();
  });

  it('sends the session token with the report, not a login', async () => {
    vi.spyOn(machineQrApi, 'machine').mockResolvedValue({ valid: true, machine: MACHINE });
    vi.spyOn(machineQrApi, 'requestOtp').mockResolvedValue({ ok: true, message: 'sent' });
    vi.spyOn(machineQrApi, 'verifyOtp').mockResolvedValue({ ok: true, sessionToken: 'sess-abc', engineerName: 'Vipin' });
    const file = vi.spyOn(machineQrApi, 'fileService').mockResolvedValue({ ok: true });
    renderScreen(ServiceAtToken, { route: '/service/tok123' });
    await waitFor(() => screen.getByTestId('mobile-input'));
    fireEvent.change(screen.getByTestId('mobile-input'), { target: { value: '7841840840' } });
    fireEvent.click(screen.getByTestId('request-otp'));
    await waitFor(() => screen.getByTestId('code-input'));
    fireEvent.change(screen.getByTestId('code-input'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('verify-otp'));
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

describe('the shop issuing a sticker', () => {
  const hist = (hasQr) => ({
    machine: { id: 'm1', name: 'Offset Press Machine', number: 'OFF-001', hasQr },
    records: [],
  });

  it('keeps non-managers out', async () => {
    renderScreen(MachineQrPage, { auth: STAFF });
    await waitFor(() => expect(screen.getByTestId('not-allowed')).toBeTruthy());
  });

  it('warns that a reissue kills the sticker already on the machine', async () => {
    vi.spyOn(dbApi, 'list').mockResolvedValue([{ id: 'm1', name: 'Offset Press Machine', number: 'OFF-001' }]);
    vi.spyOn(machineAdminApi, 'history').mockResolvedValue(hist(true));
    const issue = vi.spyOn(machineAdminApi, 'issueQr').mockResolvedValue({ ok: true, token: 't', replaced: true });
    // Declining the confirmation must not issue anything.
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderScreen(MachineQrPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('machine-select'));
    fireEvent.change(screen.getByTestId('machine-select'), { target: { value: 'm1' } });
    await waitFor(() => screen.getByTestId('issue-qr'));
    fireEvent.click(screen.getByTestId('issue-qr'));
    expect(confirm.mock.calls[0][0]).toMatch(/KILLS the sticker/);
    expect(issue).not.toHaveBeenCalled();
  });

  it('shows the QR and a print button once a code is issued', async () => {
    vi.spyOn(dbApi, 'list').mockResolvedValue([{ id: 'm1', name: 'Offset Press Machine' }]);
    vi.spyOn(machineAdminApi, 'history').mockResolvedValue(hist(false));
    vi.spyOn(machineAdminApi, 'issueQr').mockResolvedValue({ ok: true, token: 'tok-xyz', replaced: false });
    renderScreen(MachineQrPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('machine-select'));
    fireEvent.change(screen.getByTestId('machine-select'), { target: { value: 'm1' } });
    await waitFor(() => screen.getByTestId('issue-qr'));
    fireEvent.click(screen.getByTestId('issue-qr'));
    await waitFor(() => expect(screen.getByTestId('qr-image')).toBeTruthy());
    expect(screen.getByTestId('print-sticker')).toBeTruthy();
  });

  it('explains why codes are not arriving when no provider is configured', async () => {
    vi.spyOn(dbApi, 'list').mockResolvedValue([{ id: 'm1', name: 'Offset Press Machine' }]);
    vi.spyOn(machineAdminApi, 'history').mockResolvedValue(hist(true));
    vi.spyOn(machineAdminApi, 'otpOutbox').mockResolvedValue({
      delivery: { sms: 'not configured', note: 'No SMS provider is set up, so codes appear in the outbox.' },
      codes: [{ id: 'o1', code: '445566', mobile: '7841840840', vendorName: 'Vipin', machineName: 'Offset Press Machine' }],
    });
    renderScreen(MachineQrPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('machine-select'));
    fireEvent.change(screen.getByTestId('machine-select'), { target: { value: 'm1' } });
    await waitFor(() => screen.getByTestId('load-outbox'));
    fireEvent.click(screen.getByTestId('load-outbox'));
    await waitFor(() => expect(screen.getByTestId('delivery-note').textContent).toMatch(/No SMS provider/));
    expect(screen.getByTestId('outbox-row').textContent).toMatch(/445566/);
  });

  it('shows a filed report with its engineer and verification', async () => {
    vi.spyOn(dbApi, 'list').mockResolvedValue([{ id: 'm1', name: 'Offset Press Machine' }]);
    vi.spyOn(machineAdminApi, 'history').mockResolvedValue({
      machine: { id: 'm1', name: 'Offset Press Machine', hasQr: true },
      records: [{
        id: 'r1', serviceDate: '2026-12-14', complaint: 'Streaking on long runs',
        workDone: 'Replaced blanket', partsReplaced: [{ name: 'Blanket', qty: 1 }],
        remarks: 'Rollers due next time', photos: [], nextServiceDate: '2027-03-14',
        engineer: { name: 'Vipin Graphics', mobile: '7841840840' },
        verification: { method: 'otp', viaQr: true },
      }],
    });
    renderScreen(MachineQrPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('machine-select'));
    fireEvent.change(screen.getByTestId('machine-select'), { target: { value: 'm1' } });
    await waitFor(() => expect(screen.getByTestId('service-record')).toBeTruthy());
    const t = screen.getByTestId('service-record').textContent;
    expect(t).toMatch(/Vipin Graphics/);
    expect(t).toMatch(/OTP verified/);
    expect(t).toMatch(/Blanket ×1/);
  });
});

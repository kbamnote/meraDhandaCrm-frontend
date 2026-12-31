/** Faces for the shared office device: added and deleted in the profile, and
 *  the devices themselves blocked from Team Attendance. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';
import { mayChangeAttendance } from '../src/config/access.js';
import { FACE_TEXT } from '../src/components/employee/faceText.js';

const live = vi.hoisted(() => ({ cb: null }));
const api = vi.hoisted(() => ({
  officeDeviceApi: { faces: vi.fn(), saveFace: vi.fn(), deleteFace: vi.fn(), devices: vi.fn(), blockDevice: vi.fn() },
}));
vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, path) => ({ path }), authSocket: () => {},
  onValue: (r, cb) => { if (r.path === 'mpw/attendance') live.cb = cb; else cb({ val: () => ({}) }); return () => {}; },
}));
vi.mock('../src/services/api', async (load) => {
  const real = await load();
  return { ...real, ...api, hrApi: { ...real.hrApi, attendance: vi.fn() } };
});
const { hrApi } = await import('../src/services/api');
const { default: FaceForPunch } = await import('../src/components/employee/FaceForPunch.jsx');
const { default: HrAttendancePage } = await import('../src/pages/HrAttendancePage.jsx');

const FACES = Array(5).fill([1, 2, 3]);
const collect = vi.fn();
beforeEach(() => {
  localStorage.setItem('md_lang', 'en');
  Object.values(api.officeDeviceApi).forEach((f) => f.mockReset());
  api.officeDeviceApi.faces.mockResolvedValue([]);
  api.officeDeviceApi.saveFace.mockResolvedValue({});
  api.officeDeviceApi.devices.mockResolvedValue([{ id: 'd1', name: 'Front desk', addedBy: 'Boss', lastSeenAt: null }]);
  api.officeDeviceApi.blockDevice.mockResolvedValue({ ok: true });
  collect.mockReset().mockResolvedValue(FACES);
  window.FaceReader = { load: async () => {}, openCamera: async () => () => {}, warm: async () => {}, collect };
  window.confirm = vi.fn(() => true);
  // The reader's file "arrives" at once.
  const append = document.head.append.bind(document.head);
  document.head.append = (el) => { if (el.src?.endsWith('/face/reader.js')) setTimeout(() => el.onload()); else append(el); };
});

describe('face for the office device', () => {
  it('is saved only after the person agreed', async () => {
    renderScreen(FaceForPunch, { props: { id: 'u2', name: 'Ravi', active: true } });
    fireEvent.click(await screen.findByText('Add face'));
    const take = await screen.findByText('Take and save');
    await screen.findByText(FACE_TEXT.start.en);
    expect(take.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(take);
    await waitFor(() => expect(api.officeDeviceApi.saveFace).toHaveBeenCalledWith('u2', { faces: FACES, agreed: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('asks before adding a face that looks like somebody else', async () => {
    api.officeDeviceApi.saveFace.mockRejectedValueOnce({ response: { data: { code: 'LOOKS_LIKE', error: 'This face looks like Asha' } } });
    renderScreen(FaceForPunch, { props: { id: 'u2', name: 'Ravi', active: true } });
    fireEvent.click(await screen.findByText('Add face'));
    await screen.findByText(FACE_TEXT.start.en);
    fireEvent.click(screen.getByRole('checkbox')); fireEvent.click(screen.getByText('Take and save'));
    await waitFor(() => expect(api.officeDeviceApi.saveFace).toHaveBeenLastCalledWith('u2', { faces: FACES, agreed: true, anyway: true }));
    expect(window.confirm.mock.calls[0][0]).toMatch(/Asha/);
  });

  it('can be deleted, and is not offered for someone who left', async () => {
    api.officeDeviceApi.faces.mockResolvedValue([{ userId: 'u2', agreedAt: 1767139200000 }]);
    renderScreen(FaceForPunch, { props: { id: 'u2', name: 'Ravi', active: false } });
    fireEvent.click(await screen.findByText('Delete face'));
    await waitFor(() => expect(api.officeDeviceApi.deleteFace).toHaveBeenCalledWith('u2'));
    expect(screen.queryByText('Take again')).toBeNull();
  });
});

describe('team attendance', () => {
  it('shows an office punch as it is made, and blocks a lost device', async () => {
    const row = { userId: 'u2', username: 'Ravi', status: 'absent' };
    hrApi.attendance.mockResolvedValue({ rows: [row] });
    renderScreen(HrAttendancePage);
    await screen.findByText('Ravi');
    hrApi.attendance.mockResolvedValue({ rows: [{ ...row, status: 'present', checkIn: 1767139200000, inDevice: 'Front desk' }] });
    live.cb();
    await screen.findByText('Office device: Front desk');
    fireEvent.click(screen.getByText('Office devices'));
    fireEvent.click(await screen.findByText('Block'));
    await waitFor(() => expect(api.officeDeviceApi.blockDevice).toHaveBeenCalledWith('d1'));
  });
});

it('only those who may change attendance manage faces', () => {
  const who = (role, permissions) => mayChangeAttendance({ role, permissions });
  expect([who('owner'), who('hr'), who('staff'), who('hr', { 'attendance.write': false }), who('manager', { 'attendance.write': true })]).toEqual([true, true, false, false, true]);
  Object.entries(FACE_TEXT).forEach(([k, v]) => expect([k, Object.keys(v).sort()]).toEqual([k, ['en', 'gu', 'hi', 'hinglish', 'mr', 'mwr']]));
});

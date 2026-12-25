import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen.jsx';
import { EMPLOYEE_TEXT, SECTION_FIELDS } from '../src/components/employee/text.js';

const PROFILE = {
  person: { id: 'u2', name: 'Ravi', email: 'r@test.in', role: 'designer', designation: 'Graphic Designer', department: 'Design', active: true, workTiming: { startTime: '10:00', lateTime: '10:30' } },
  self: false,
  can: { edit: true, sections: ['personal', 'employment', 'pay', 'exit'], pay: true, attendance: true, leaves: true, officeNotes: true },
  lists: { gender: ['Male', 'Female', 'Other'] }, docTypes: ['Offer Letter'],
  personal: { gender: 'Male', address: 'Nagpur' }, employment: { joiningDate: '2024-04-01' }, exit: {}, documents: [],
  leaves: { balance: { types: { casual: { label: 'Casual Leave', entitled: 12, used: 2, remaining: 10 } } }, rows: [{ id: 'l1', fromDate: '2026-11-03', toDate: '2026-11-04', type: 'casual', status: 'approved' }] },
  pay: { details: {}, salary: 22000, owed: 3000, slips: [{ id: 's', month: '2026-11', gross: 22000, deduction: 846, advanceDeduction: 1000, net: 20154, present: 25 }], advances: [], revisions: [] },
  sops: [{ id: 'SOP-5', title: 'Graphic Designers', languages: [] }], scorecard: null,
};
const api = vi.hoisted(() => ({ employeesApi: { list: vi.fn(), get: vi.fn(), month: vi.fn(), update: vi.fn() } }));
vi.mock('../src/services/api', async (load) => ({ ...(await load()), ...api }));
const { default: StaffPage } = await import('../src/pages/StaffPage.jsx');

beforeEach(() => {
  Object.values(api.employeesApi).forEach((f) => f.mockReset());
  api.employeesApi.list.mockResolvedValue([
    { id: 'u2', name: 'Ravi', department: 'Design', active: true, documents: 1 },
    { id: 'u9', name: 'Old Hand', department: 'Accounts', active: false, documents: 0, lastDay: '2026-01-31' },
  ]);
  api.employeesApi.get.mockResolvedValue(PROFILE);
  api.employeesApi.update.mockResolvedValue({ ok: true });
});

describe('employee profile', () => {
  it('keeps permissions with the employee profile for admins, without granting it to HR', async () => {
    const { unmount } = renderScreen(StaffPage, { auth: OWNER, route: '/hr-staff?employee=u2' });
    expect(await screen.findByTestId('tab-permissions')).toBeTruthy();
    unmount();
    renderScreen(StaffPage, { auth: { ...STAFF, profile: { ...STAFF.profile, role: 'hr' } }, route: '/hr-staff?employee=u2' });
    await screen.findByTestId('tab-personal');
    expect(screen.queryByTestId('tab-permissions')).toBeNull();
  });

  it('retains the manager department register without exposing private staff profiles or access setup', () => {
    renderScreen(StaffPage, { auth: { ...STAFF, profile: { ...STAFF.profile, role: 'manager' } } });
    expect(screen.getByRole('tab', { name: 'Departments' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Staff Profiles' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Staff Access & Setup' })).toBeNull();
  });
  it('lists who works here, and those who left separately', async () => {
    renderScreen(StaffPage, { auth: OWNER, route: '/hr-staff' });
    expect(await screen.findAllByTestId('staff-block')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Other inactive/, pressed: false }));
    expect(screen.getByText('Old Hand')).toBeTruthy();
    expect(screen.getByText('2026-01-31')).toBeTruthy();
  });

  it('saves only what was changed', async () => {
    renderScreen(StaffPage, { auth: OWNER, route: '/hr-staff?employee=u2' });
    fireEvent.click(await screen.findByTestId('edit-personal'));
    fireEvent.change(document.getElementById('emp-guardianName'), { target: { value: 'Test Parent' } });
    fireEvent.submit(screen.getByTestId('form-personal'));
    await waitFor(() => expect(api.employeesApi.update).toHaveBeenCalledWith('u2', { personal: { guardianName: 'Test Parent' } }));
  });

  it('adds both cuts on a slip', async () => {
    renderScreen(StaffPage, { auth: OWNER, route: '/hr-staff?employee=u2' });
    fireEvent.click(await screen.findByTestId('tab-pay'));
    expect(screen.getByText('₹1,846')).toBeTruthy();
    expect(screen.getByText('₹20,154')).toBeTruthy();
  });

  it('gives no tab for what this person may not see, and no edit button', async () => {
    api.employeesApi.get.mockResolvedValue({ ...PROFILE, self: true, pay: null, leaves: null, can: { edit: false, sections: [], pay: false, attendance: false, leaves: false, officeNotes: false } });
    renderScreen(StaffPage, { auth: STAFF, route: '/hr-staff?employee=u2' });
    await screen.findByTestId('tab-personal');
    for (const k of ['pay', 'leaves', 'attendance']) expect(screen.queryByTestId(`tab-${k}`)).toBeNull();
    expect(screen.queryByTestId('edit-personal')).toBeNull();
    fireEvent.click(screen.getByTestId('tab-exit'));
    expect(screen.queryByText(EMPLOYEE_TEXT.officeNotes.en)).toBeNull();
  });

  it('says so when the profile cannot be opened', async () => {
    api.employeesApi.get.mockRejectedValue({ response: { data: { error: 'You can only open your own profile' } } });
    renderScreen(StaffPage, { auth: STAFF, route: '/hr-staff?employee=u3' });
    expect((await screen.findByRole('alert')).textContent).toContain('You can only open your own profile');
  });

  it('has every field in all six languages', () => {
    for (const k of Object.values(SECTION_FIELDS).flat()) expect(Object.keys(EMPLOYEE_TEXT[k]), k).toHaveLength(6);
  });
});

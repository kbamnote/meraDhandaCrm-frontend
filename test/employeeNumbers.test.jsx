import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';
import PermissionsPage from '../src/pages/PermissionsPage';
import { nextNumber, readNumbers } from '../src/components/employee/EmployeeNumbers';

const m = vi.hoisted(() => ({ state: null, save: vi.fn(), create: vi.fn() }));
const USERS = {
  p: { name: 'Mohan', email: 'p@x.in', role: 'staff', employeeId: 'MRPW 19226-16' }, c: { name: "Dan D'Souza", email: 'c@x.in', role: 'staff' },
  h: { name: 'Imran', email: 'h@x.in', role: 'staff', active: false }, j: { name: 'Farid Ali', email: 'j@x.in', role: 'staff' },
};
vi.mock('../src/services/realtime.js', () => ({ db: { __backend: 'test' }, socket: { on() {}, off() {}, emit() {} }, ref: (_d, path) => ({ path }), onValue: (r, cb) => { cb({ val: () => (r.path === 'mpw/users' ? USERS : {}) }); return () => {}; }, authSocket: () => {} }));
vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return { ...actual, employeesApi: { ...actual.employeesApi, list: async () => [] }, authApi: { ...actual.authApi, designations: async () => [], createUser: m.create, saveEmployeeNumbers: m.save, employeeNumbers: async () => { if (!m.state) throw new Error('404'); return m.state; } } };
});
const FILE = "Number,Name,Status\r\n26-16,Dan D'Souza,\r\n26-17,imran,\r\n26-22,Farid Khan,\r\n26-35,Mohan,\r\n19226-34,Left One,left\r\n";
beforeEach(() => { localStorage.setItem('md_lang', 'en'); m.state = { on: false, prefix: '', next: null, reserved: [] }; m.save.mockReset().mockResolvedValue({ on: true, prefix: '26-', next: '26-36', reserved: [] }); m.create.mockReset().mockResolvedValue({}); });
const open = async () => { renderScreen(PermissionsPage); fireEvent.click(await screen.findByRole('button', { name: 'Employee numbers' })); return within(await screen.findByRole('dialog', { name: 'Employee numbers' })); };
const file = (text) => { const f = new File([text], 'n.csv'); f.text = async () => text; return { target: { files: [f] } }; };

it('reads the file and counts on from the highest', () => {
  expect(readNumbers(FILE)).toHaveLength(5); expect(readNumbers(FILE)[4]).toEqual({ number: '19226-34', name: 'Left One', left: true });
  expect(readNumbers('hello')).toEqual([]); expect(nextNumber('26-', ['19226-34', '26-9', 'EMP', null])).toBe('26-35');
});

it('fills from the file, names who it could not find, and saves once', async () => {
  const d = await open();
  fireEvent.change(d.getByLabelText('Fill from file'), file(FILE));
  await waitFor(() => expect(d.getByLabelText("Dan D'Souza").value).toBe('26-16'));
  expect(d.getByLabelText('Imran').value).toBe('26-17'); expect(d.getByLabelText('Farid Ali').value).toBe('');
  expect(d.getByTestId('not-found').textContent).toMatch(/26-22 Farid Khan/); expect(d.getByText('Was: MRPW 19226-16')).toBeTruthy();
  expect(d.getByTestId('next-number').textContent).toBe('26-36'); expect(m.save).not.toHaveBeenCalled();
  fireEvent.click(d.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(m.save).toHaveBeenCalledWith({ prefix: '26-', numbers: { p: '26-35', c: '26-16', h: '26-17' }, reserve: [{ number: '19226-34', name: 'Left One' }], release: [] }));
});

it('stops a shared or reserved number, and gives the next one on a click', async () => {
  m.state = { on: true, prefix: '26-', next: '26-35', reserved: [{ number: '26-34', name: 'Left One' }] };
  const d = await open(); const save = () => d.getByRole('button', { name: 'Save' });
  fireEvent.change(d.getByLabelText('Imran'), { target: { value: '26-16' } });
  expect(d.getAllByText('Two people have this number')).toHaveLength(2); expect(save().disabled).toBe(true);
  fireEvent.change(d.getByLabelText('Imran'), { target: { value: '26-34' } }); expect(d.getByText('Reserved for Left One')).toBeTruthy();
  fireEvent.change(d.getByLabelText('Imran'), { target: { value: '' } });
  fireEvent.click(d.getAllByRole('button', { name: 'Give next number' })[0]); expect(save().disabled).toBe(false);
  expect(d.getByTestId('next-number').textContent).toBe('26-36');
});

it('fills the next number for a new teammate; an older server shows none of this', async () => {
  m.state = { on: true, prefix: '26-', next: '26-36', reserved: [] };
  const one = renderScreen(PermissionsPage); await screen.findByRole('button', { name: 'Employee numbers' });
  fireEvent.click(screen.getByRole('button', { name: /Add Teammate/ })); expect(screen.getByDisplayValue('26-36')).toBeTruthy(); one.unmount();
  m.state = null; renderScreen(PermissionsPage); fireEvent.click(await screen.findByRole('button', { name: /Add Teammate/ }));
  expect(screen.queryByRole('button', { name: 'Employee numbers' })).toBeNull(); expect(screen.getByPlaceholderText('EMP-014').value).toBe('');
});

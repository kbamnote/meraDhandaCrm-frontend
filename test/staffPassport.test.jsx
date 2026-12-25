import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen, STAFF } from './renderScreen';
import StaffPage from '../src/pages/StaffPage';
import { passportSections, downloadEmployeePassport } from '../src/components/employee/EmployeePassport';

const api = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), update: vi.fn(), upload: vi.fn(), pdf: vi.fn(), download: vi.fn() }));
vi.mock('../src/services/api', async load => ({ ...(await load()), employeesApi: { list: api.list, get: api.get, update: api.update }, uploadApi: { upload: api.upload } }));
vi.mock('../src/components/common/pdfMakeLoader', () => ({ loadPdfMake: async () => ({ createPdf: api.pdf }) }));
const profile = {
  person: { id: 'u2', name: 'Sample Staff', employeeId: 'EMP-002', role: 'staff', active: true, staffCategory: 'working' }, recordVersion: 2,
  can: { edit: true, sections: ['personal', 'employment', 'family', 'career', 'exit'] }, lists: { exitReason: ['Continue Working', 'Resigned', 'Terminated'] },
  personal: { dob: '1995-01-01', marriageAnniversary: '2020-05-01' }, employment: {}, family: { members: [] }, career: { jobs: [] }, documents: [], exit: {},
  exitHistory: [{ at: 1, byName: 'HR Manager', previous: { exitReason: 'Resigned', reasonDetail: 'Moved to another city' }, current: { exitReason: 'Continue Working', reasonDetail: 'Rejoined company' } }],
};
beforeEach(() => { Object.values(api).forEach(mock => mock.mockReset()); api.get.mockResolvedValue(profile); api.update.mockResolvedValue({ ok: true }); api.pdf.mockReturnValue({ download: api.download }); api.list.mockResolvedValue([{ id: 'u1', name: 'Working Person', active: true, staffCategory: 'working' }, { id: 'u2', name: 'Resigned Person', active: false, staffCategory: 'resigned' }, { id: 'u3', name: 'Terminated Person', active: false, staffCategory: 'terminated' }]); });

it('separates working, resigned and terminated employees', async () => {
  renderScreen(StaffPage);
  expect(await screen.findByText('Working Person')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Resigned Staff/ }));
  expect(screen.getByText('Resigned Person')).toBeTruthy(); expect(screen.queryByText('Working Person')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Terminated Staff/ }));
  expect(screen.getByText('Terminated Person')).toBeTruthy(); expect(screen.queryByText('Resigned Person')).toBeNull();
});

it('saves children birthdays and uploaded family/member photos with the profile version', async () => {
  api.upload.mockResolvedValue({ url: 'https://example.test/family.jpg' });
  renderScreen(StaffPage, { route: '/hr-staff?employee=u2' });
  fireEvent.click(await screen.findByTestId('tab-family'));
  fireEvent.click(screen.getByRole('button', { name: 'Edit family' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add family member' }));
  fireEvent.change(screen.getByLabelText('Name 1'), { target: { value: 'Sample Child' } });
  fireEvent.change(screen.getByLabelText('Relationship 1'), { target: { value: 'Daughter' } });
  fireEvent.change(screen.getByLabelText('Date of birth 1'), { target: { value: '2021-05-03' } });
  fireEvent.change(screen.getByLabelText('Upload family photo'), { target: { files: [new File(['image'], 'family.jpg', { type: 'image/jpeg' })] } });
  await screen.findByAltText('Upload family photo');
  fireEvent.click(screen.getByRole('button', { name: 'Save family' }));
  await waitFor(() => expect(api.update).toHaveBeenCalledWith('u2', expect.objectContaining({ recordVersion: 2, family: expect.objectContaining({ photoUrl: 'https://example.test/family.jpg', members: [expect.objectContaining({ name: 'Sample Child', relationship: 'Daughter', dob: '2021-05-03' })] }) })));
});

it('saves previous employer and leaving reason', async () => {
  renderScreen(StaffPage, { route: '/hr-staff?employee=u2' });
  fireEvent.click(await screen.findByTestId('tab-career'));
  fireEvent.click(screen.getByRole('button', { name: 'Edit previous jobs' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add previous job' }));
  fireEvent.change(screen.getByLabelText('Company 1'), { target: { value: 'Old Company' } });
  fireEvent.change(screen.getByLabelText('Designation 1'), { target: { value: 'Designer' } });
  fireEvent.change(screen.getByLabelText('Reason for leaving 1'), { target: { value: 'Career growth' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save job history' }));
  await waitFor(() => expect(api.update).toHaveBeenCalledWith('u2', expect.objectContaining({ career: { jobs: [expect.objectContaining({ company: 'Old Company', leavingReason: 'Career growth' })] } })));
});

it('shows dated category history and requires an exit reason and last day', async () => {
  renderScreen(StaffPage, { route: '/hr-staff?employee=u2' });
  fireEvent.click(await screen.findByTestId('tab-exit'));
  expect(screen.getByText('Rejoined company')).toBeTruthy(); expect(screen.getByText(/Moved to another city/)).toBeTruthy();
  fireEvent.click(screen.getByTestId('edit-exit'));
  fireEvent.change(document.getElementById('emp-exitReason'), { target: { value: 'Terminated' } });
  expect(document.getElementById('emp-reasonDetail').required).toBe(true);
  expect(document.getElementById('emp-lastDay').required).toBe(true);
  fireEvent.change(document.getElementById('emp-reasonDetail'), { target: { value: 'Recorded management decision' } });
  fireEvent.change(document.getElementById('emp-lastDay'), { target: { value: '2026-12-25' } });
  fireEvent.submit(screen.getByTestId('form-exit'));
  await waitFor(() => expect(api.update).toHaveBeenCalledWith('u2', expect.objectContaining({ exit: expect.objectContaining({ exitReason: 'Terminated', reasonDetail: 'Recorded management decision' }), recordVersion: 2 })));
});

it('self-service can view the passport but cannot edit family records', async () => {
  api.get.mockResolvedValue({ ...profile, self: true, can: { edit: false, sections: [] } });
  renderScreen(StaffPage, { auth: STAFF, route: '/hr-staff?employee=me' });
  fireEvent.click(await screen.findByTestId('tab-family'));
  expect(screen.queryByRole('button', { name: 'Edit family' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Digital passport' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Employee digital passport' }));
  expect(dialog.getByText('2020-05-01')).toBeTruthy();
});

it('exports the digital passport without bank details or internal office notes', async () => {
  const data = { ...profile, pay: { details: { accountNo: 'SECRET-BANK' } }, exit: { officeNotes: 'PRIVATE-NOTE' }, family: { members: [{ name: 'Child', relationship: 'Son', dob: '2021-01-02' }] }, career: { jobs: [{ company: 'Previous Co', designation: 'Staff', leavingReason: 'Growth' }] } };
  expect(JSON.stringify(passportSections(data))).not.toContain('SECRET-BANK');
  await downloadEmployeePassport(data, 'Test Company');
  const doc = JSON.stringify(api.pdf.mock.calls[0][0]);
  expect(doc).toContain('2021-01-02'); expect(doc).toContain('Previous Co'); expect(doc).not.toContain('PRIVATE-NOTE');
  expect(api.download).toHaveBeenCalledWith('Employee_Passport_EMP-002.pdf');
});

it('renders a real digital-passport PDF with embedded fonts', async () => {
  await downloadEmployeePassport({ ...profile, family: { members: [{ name: 'Sample Child', relationship: 'Daughter', dob: '2021-01-02' }] }, career: { jobs: [{ company: 'Previous Employer', designation: 'Graphic Designer', fromDate: '2020-01-01', toDate: '2024-01-01', leavingReason: 'Career growth' }] } }, 'Sample Company');
  const { createRequire } = await import('node:module'); const require = createRequire(import.meta.url);
  const pdf = require('pdfmake/build/pdfmake'); pdf.vfs = require('pdfmake/build/vfs_fonts');
  const buffer = await new Promise(resolve => pdf.createPdf(api.pdf.mock.calls[0][0]).getBuffer(resolve));
  expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  if (process.env.EMPLOYEE_PASSPORT_QA_PDF) (await import('node:fs')).writeFileSync(process.env.EMPLOYEE_PASSPORT_QA_PDF, buffer);
}, 15000);

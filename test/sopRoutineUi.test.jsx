import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';
import DailySopChecklist from '../src/components/tasks/DailySopChecklist';
import DeletedTaskHistory from '../src/components/tasks/DeletedTaskHistory';
const mocks = vi.hoisted(() => ({ routines: vi.fn(), save: vi.fn(), tick: vi.fn(), deleted: vi.fn(), summary: vi.fn() }));
vi.mock('../src/services/api', async () => ({ ...(await vi.importActual('../src/services/api')), sopApi: { routines: mocks.routines, saveRoutine: mocks.save, tickRoutine: mocks.tick, routineSummary: mocks.summary }, dailyTasksApi: { deletedHistory: mocks.deleted } }));
const date = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const data = { canConfigure: true, canReview: true, days: [{ sopId: 'MPW-SOP-013', version: 0, templateVersion: 1, items: [{ id: '1', text: 'Review CRM assignments', done: false }] }], templates: [{ sopId: 'MPW-SOP-013', title: 'IT Intern', sourceFile: 'intern.pdf', version: 0, status: 'draft', items: [{ text: 'Review CRM assignments' }] }] };
beforeEach(() => { vi.clearAllMocks(); mocks.routines.mockResolvedValue(structuredClone(data)); mocks.save.mockResolvedValue({}); mocks.tick.mockResolvedValue({}); mocks.summary.mockResolvedValue({ people: [{ userId: 'another', name: 'Another Employee', role: 'IT Intern', done: 1, total: 4 }, { userId: 'x', name: 'New Joiner', role: null, done: 0, total: 0 }] }); });
describe('daily SOP and deletion evidence', () => {
  it('records own checklist ticks with the date and template version', async () => {
    renderScreen(DailySopChecklist);
    fireEvent.click(await screen.findByText('Daily SOP checklist — 0/1 checked'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Review CRM assignments' }));
    await waitFor(() => expect(mocks.tick).toHaveBeenCalledWith('MPW-SOP-013', { date, itemId: '1', done: true, version: 0, templateVersion: 1 }));
  });
  it('lets management edit a sourced draft before approving it', async () => {
    renderScreen(DailySopChecklist);
    fireEvent.click(await screen.findByText('Daily SOP checklist — 0/1 checked'));
    fireEvent.click(screen.getByText('Review and approve SOP routine drafts'));
    fireEvent.click(screen.getByRole('button', { name: /MPW-SOP-013/ }));
    fireEvent.change(screen.getByLabelText('SOP routine points'), { target: { value: 'Review assigned work\nSubmit daily report' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve checklist' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith('MPW-SOP-013', { version: 0, items: [{ text: 'Review assigned work' }, { text: 'Submit daily report' }], approve: true }));
  });
  it('approves every waiting checklist as written after asking once', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    renderScreen(DailySopChecklist);
    fireEvent.click(await screen.findByText('Daily SOP checklist — 0/1 checked'));
    fireEvent.click(screen.getByText('Review and approve SOP routine drafts'));
    fireEvent.click(screen.getByRole('button', { name: 'Approve all as written' }));
    expect(mocks.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Approve all as written' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith('MPW-SOP-013', { version: 0, items: [{ text: 'Review CRM assignments' }], approve: true }));
    ask.mockRestore();
  });
  it('shows a manager how far each person has got', async () => {
    renderScreen(DailySopChecklist, { props: { staff: [{ uid: 'another', name: 'Another Employee' }] } });
    expect(await screen.findByText('1 of 4 (25%)')).toBeTruthy();
    expect(screen.getByText('No SOP matches this designation')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'View' })[0]);
    await waitFor(() => expect(mocks.routines).toHaveBeenCalledWith({ date, userId: 'another' }));
  });
  it('shows employee checklists read-only while management inspects another staff member', async () => {
    renderScreen(DailySopChecklist, { props: { staff: [{ uid: 'another', name: 'Another Employee' }] } });
    fireEvent.click(await screen.findByText('Daily SOP checklist — 0/1 checked'));
    fireEvent.change(screen.getByLabelText('SOP checklist employee'), { target: { value: 'another' } });
    await waitFor(() => expect(mocks.routines).toHaveBeenCalledWith({ date, userId: 'another' }));
    expect((await screen.findByRole('checkbox')).disabled).toBe(true);
  });
  it('shows who deleted a task and the recorded reason', async () => {
    mocks.deleted.mockResolvedValue({ tasks: [{ id: 'd', title: 'Duplicate task', assignedToName: 'Employee', deletedByName: 'Manager', deletedAt: Date.now(), deletionReason: 'Assigned twice by mistake' }] });
    renderScreen(DeletedTaskHistory);
    fireEvent.click(screen.getByRole('button', { name: 'Deleted task history' }));
    expect(await screen.findByText('Assigned twice by mistake')).toBeTruthy(); expect(screen.getByText((_, node) => node.tagName === 'TD' && node.textContent.startsWith('Manager'))).toBeTruthy();
  });
});

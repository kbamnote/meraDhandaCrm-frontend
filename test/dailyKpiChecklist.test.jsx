/** The daily KPI tick list in Daily Tasks. */
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';
import DailyKpiChecklist from '../src/components/tasks/DailyKpiChecklist';

const mocks = vi.hoisted(() => ({ checklist: vi.fn(), tick: vi.fn(), scores: vi.fn() }));
vi.mock('../src/services/api', async () => ({ ...(await vi.importActual('../src/services/api')), kpiApi: { checklist: mocks.checklist, tickChecklist: mocks.tick, scores: mocks.scores } }));

const date = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const points = (done) => [
  { id: 'speed', label: 'On-time work', weight: 25, source: 'auto' },
  { id: 'files', label: 'File care', weight: 15, source: 'manual', done },
];
const list = (extra) => ({ date, designation: 'Graphic Designers', points: points(false), team: [], notRecorded: false, ...extra });
const open = async (summary) => {
  const box = (await screen.findByText(summary)).closest('details');
  box.open = true; fireEvent(box, new Event('toggle'));
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.checklist.mockImplementation(async () => list());
  mocks.tick.mockResolvedValue({ ok: true });
  mocks.scores.mockResolvedValue({ scores: [{ rows: [{ id: 'speed', value: 80, target: 95 }] }] });
});

it('ticks a point for today, and shows a measured one with its figure and nothing to tick', async () => {
  renderScreen(DailyKpiChecklist, { auth: OWNER });
  await screen.findByText('Daily KPI checklist — 0/1 ticked');
  expect(mocks.scores).not.toHaveBeenCalled();
  await open('Daily KPI checklist — 0/1 ticked');
  expect(await screen.findByText('Filled by the system · 80 this month (target 95)')).toBeTruthy();
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  mocks.checklist.mockImplementation(async () => list({ points: points(true) }));
  fireEvent.click(screen.getByRole('checkbox', { name: /File care/ }));
  await screen.findByText('Daily KPI checklist — 1/1 ticked');
  expect(mocks.tick).toHaveBeenCalledWith({ date, pointId: 'files', done: true });
});

it('says so when there is no figure yet', async () => {
  mocks.scores.mockResolvedValue({ scores: [{ rows: [{ id: 'speed', value: null, target: 95 }] }] });
  renderScreen(DailyKpiChecklist, { auth: OWNER });
  await open('Daily KPI checklist — 0/1 ticked');
  expect(await screen.findByText(/no figure yet this month/)).toBeTruthy();
});

it('shows a manager their team, and somebody else\'s list without letting them tick it', async () => {
  const team = [{ userId: 's', name: 'Shruti', designation: 'Graphic Designers', done: 2, total: 4 }, { userId: 'n', name: 'New Joiner', designation: null, done: 0, total: 0 }];
  mocks.checklist.mockImplementation(async () => list({ team }));
  renderScreen(DailyKpiChecklist, { auth: OWNER });
  await open('Daily KPI checklist — 0/1 ticked');
  expect(screen.getByText('2 of 4 (50%)')).toBeTruthy();
  expect(screen.getByText('No KPI scorecard for this designation')).toBeTruthy();
  fireEvent.click(screen.getAllByRole('button', { name: 'View' })[0]);
  await waitFor(() => expect(mocks.checklist).toHaveBeenLastCalledWith({ date, userId: 's' }));
  expect(await screen.findByText('Shruti · Graphic Designers')).toBeTruthy();
  expect(screen.getByRole('checkbox').disabled).toBe(true);
  fireEvent.click(screen.getByText('Back to my checklist'));
  await waitFor(() => expect(screen.getByRole('checkbox').disabled).toBe(false));
});

it('tells the owner, who has no points, to look at the team', async () => {
  mocks.checklist.mockImplementation(async () => list({ designation: null, points: [] }));
  renderScreen(DailyKpiChecklist, { auth: OWNER });
  await open('Daily KPI checklist');
  expect(await screen.findByText(/The owner has no KPI points/)).toBeTruthy();
  expect(mocks.scores).not.toHaveBeenCalled();
});

it('shows a message instead of breaking the page when the reply is not a checklist', async () => {
  mocks.checklist.mockImplementation(async () => ({}));
  renderScreen(DailyKpiChecklist, { auth: OWNER });
  expect((await screen.findByRole('alert')).textContent).toContain('Could not load the KPI checklist');
});

it('does not let a past day be changed', async () => {
  renderScreen(DailyKpiChecklist, { auth: OWNER });
  await open('Daily KPI checklist — 0/1 ticked');
  fireEvent.change(screen.getByLabelText('KPI checklist date'), { target: { value: '2026-01-05' } });
  await waitFor(() => expect(mocks.checklist).toHaveBeenLastCalledWith({ date: '2026-01-05' }));
  expect((await screen.findByRole('checkbox')).disabled).toBe(true);
});

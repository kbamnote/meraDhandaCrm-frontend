import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within, act } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';
import LanguageSwitcher from '../src/components/common/LanguageSwitcher';

const bulkCalls = [];
const statusCalls = [];
const carryCalls = [];
const feedbackCalls = [];
const reportCalls = [];
const uploadCalls = [];
const deleteCalls = [];
const reportListeners = new Set();
const taskChangeListeners = new Set();

vi.mock('../src/components/common/reportExport', () => ({
  default: ({ fileBase, grid }) => <output data-testid={fileBase}>{JSON.stringify(grid)}</output>,
}));

vi.mock('../src/services/realtime.js', () => ({
  db: {},
  socket: {
    on(event, cb) { if (event === 'data:change') taskChangeListeners.add(cb); },
    off(event, cb) { if (event === 'data:change') taskChangeListeners.delete(cb); },
    emit() {},
  },
  ref: (_db, path) => ({ path }),
  onValue: (r, cb) => {
    if (r.path === 'mpw/dailyReports') {
      reportListeners.add(cb);
      return () => reportListeners.delete(cb);
    }
    if (r.path === 'mpw/users') {
      cb({
        val: () => ({
          u1: { name: 'Ravi', role: 'designer', department: 'Design', active: true },
          u2: { name: 'Neha', role: 'sales', department: 'Sales', active: true },
        }),
      });
    } else {
      cb({ val: () => ({}) });
    }
    return () => {};
  },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    uploadApi: {
      upload: vi.fn(async (file) => {
        uploadCalls.push(file.name);
        return { url: `https://cdn.example.com/${file.name}` };
      }),
    },
    dailyTasksApi: {
      projectRegister: vi.fn(async () => ({ entries: [] })),
      availability: vi.fn(async () => ({ people: {} })),
      calendar: vi.fn(async () => ({ days: {} })),
      translate: vi.fn(async (_lang, texts) => ({
        translations: texts.map((text) => text === 'Print flex banner' ? 'फ्लेक्स बैनर प्रिंट करें' : text),
      })),
      // The page asks whether this person is held by the reporting gate
      // on every render. Not held, so these tests see the page as before.
      reportingGate: vi.fn(async () => ({ enabled: false, blocked: false })),
      gateOverride: vi.fn(async () => ({ ok: true })),
      list: vi.fn(async () => ({
        tasks: [
          {
            id: 'dt1',
            date: '2026-12-10',
            title: 'Print flex banner', workProofRequired: true,
            priority: 'urgent',
            deadlineDate: '2026-12-10',
            subtasks: [
              { id: 's1', title: 'Check file resolution', done: true },
              { id: 's2', title: 'Print vinyl roll', done: false },
            ],
            deadlineTime: '17:00',
            assignedTo: 'u1',
            assignedToName: 'Ravi',
            department: 'Design',
            status: 'todo',
            assignedAt: Date.now(),
          },
        ],
        previousPending: [
          {
            id: 'dt0',
            date: '2026-12-09',
            title: 'Old pending proof',
            priority: 'normal',
            deadlineDate: '2026-12-09',
            deadlineTime: '19:00',
            assignedTo: 'u1',
            assignedToName: 'Ravi',
            department: 'Design',
            status: 'not_completed',
            reason: 'Client approval awaited',
            expectedDate: '2026-12-10',
          },
        ],
      })),
      bulkAssign: vi.fn(async (body) => { bulkCalls.push(body); return { createdCount: 2, tasks: [] }; }),
      updateStatus: vi.fn(async (id, body) => { statusCalls.push({ id, body }); return { id, ...body }; }),
      feedback: vi.fn(async (id, body) => { feedbackCalls.push({ id, body }); return { id, ...body }; }),
      remove: vi.fn(async (id) => { deleteCalls.push(id); return { ok: true, id }; }),
      carryForward: vi.fn(async (body) => { carryCalls.push(body); return { carriedCount: 1 }; }),
      submitReport: vi.fn(async (body) => { reportCalls.push(body); return { id: 'dr1' }; }),
      dashboard: vi.fn(async () => ({
        summary: { period: 'daily', from: '2026-12-10', to: '2026-12-10', total: 4, completed: 2, inProgress: 0, pending: 1, notCompleted: 1, todo: 0, overdue: 1, completionPct: 50 },
        employees: [
          { userId: 'u1', name: 'Ravi', department: 'Design', total: 4, completed: 2, pending: '1', notCompleted: 1, todo: 0, overdue: 1, completionPct: 50, totalMinutes: 45, avgRating: 4.5, reportSubmitted: true },
          { userId: 'u2', name: 'Neha', department: 'Sales', pending: null, completionPct: 'NaN' },
        ],
        departments: [{ department: 'Design', total: 4, completed: 2, pending: 1, notCompleted: 1, overdue: 1, completionPct: 50 }],
      })),
    },
  };
});


/*
 * The day is split into tabs now, so a test has to say which pile it is
 * looking at. The page opens on the first one that has anything in it.
 */
const goTo = async (b) => {
  await waitFor(() => expect(screen.getByTestId(`bucket-${b}`)).toBeTruthy());
  fireEvent.click(screen.getByTestId(`bucket-${b}`));
};

const { default: DailyTasksPage, parseTaskLines } = await import('../src/pages/DailyTasksPage.jsx');

beforeEach(() => {
  bulkCalls.length = 0;
  statusCalls.length = 0;
  carryCalls.length = 0;
  feedbackCalls.length = 0;
  reportCalls.length = 0;
  uploadCalls.length = 0;
});

describe('Daily Tasks Module QA', () => {
  it('localizes the Daily Tasks interface in Marwari and recovers from a failed translation batch', async ({ onTestFinished }) => {
    const { dailyTasksApi } = await import('../src/services/api.js');
    const originalLang = localStorage.getItem('md_lang');
    onTestFinished(() => {
      if (originalLang === null) localStorage.removeItem('md_lang');
      else localStorage.setItem('md_lang', originalLang);
    });
    dailyTasksApi.translate.mockRejectedValueOnce({ response: { status: 502 } });
    renderScreen(() => <><LanguageSwitcher /><DailyTasksPage /></>);
    await goTo('balance');
    await screen.findByText('Print flex banner');
    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'mwr' } });
    expect(screen.getByRole('heading', { name: 'रोज रा काम' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'प्रगति बताओ' }).length).toBeGreaterThan(0);
    expect(await screen.findByText('फ्लेक्स बैनर प्रिंट करें')).toBeTruthy();
    expect(screen.queryByText('कई कामां रो अनुवाद कोनी हुयो।')).toBeNull();
  });

  it('translates the saved task title when Hindi is selected and can show the original again', async ({ onTestFinished }) => {
    const originalLang = localStorage.getItem('md_lang');
    onTestFinished(() => {
      if (originalLang === null) localStorage.removeItem('md_lang');
      else localStorage.setItem('md_lang', originalLang);
    });
    renderScreen(() => <><LanguageSwitcher /><DailyTasksPage /></>);
    await goTo('balance');
    await screen.findByText('Print flex banner');
    fireEvent.change(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'hi' } });
    expect(await screen.findByText('फ्लेक्स बैनर प्रिंट करें')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'शुरू करें' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'मूल काम का विवरण देखें' }));
    expect(screen.getByText('Print flex banner')).toBeTruthy();
  });

  it('refreshes submission status when another user submits a daily report', async () => {
    const { dailyTasksApi } = await import('../src/services/api.js');
    renderScreen(DailyTasksPage);
    await goTo('balance');
    fireEvent.click(screen.getByText(/Management Dashboard/));
    await screen.findByText(/Employee-wise Performance/i);
    const people = within(screen.getByText(/Employee-wise Performance/i).closest('.card'));
    await waitFor(() => expect(people.getByText('Neha').closest('tr').textContent).toContain('Pending'));
    const result = await dailyTasksApi.dashboard();
    dailyTasksApi.dashboard.mockResolvedValueOnce({
      ...result, employees: result.employees.map((e) => ({ ...e, reportSubmitted: true })),
    });
    await act(async () => { reportListeners.forEach((cb) => cb()); });
    await waitFor(() => expect(people.getByText('Neha').closest('tr').textContent).toContain('Submitted'));
  });

  it('shows new-task completion and backlog clearance apart on the daily dashboard', async () => {
    const { dailyTasksApi } = await import('../src/services/api.js');
    const row = { total: 4, completed: 2, pending: 1, notCompleted: 0, overdue: 1, completionPct: 50, newTaskCompletionPercentage: 66.7, backlogClearancePercentage: null };
    const daily = { ledger: { date: '2026-12-10', cards: [] }, summary: { ...row, period: 'daily', from: '2026-12-10', to: '2026-12-10' }, employees: [{ ...row, userId: 'u1', name: 'Ravi', department: 'Design' }], departments: [{ ...row, department: 'Design' }] };
    dailyTasksApi.dashboard.mockResolvedValueOnce(daily).mockResolvedValueOnce(daily);
    renderScreen(DailyTasksPage);
    await goTo('balance');
    fireEvent.click(screen.getByText(/Management Dashboard/));
    await waitFor(() => expect(within(screen.getByText(/Employee-wise Performance/i).closest('.card')).getByText('Ravi').closest('tr').textContent).toContain('New 66.7% · Backlog N/A'));
    expect(screen.queryByText('Completion %')).toBeNull();
  });

  it('lists work passed on to the person without adding it to the day\'s counts', async () => {
    const { dailyTasksApi } = await import('../src/services/api.js');
    const usual = await dailyTasksApi.list({});
    dailyTasksApi.list.mockResolvedValueOnce({ ...usual, tasks: [...usual.tasks, { ...usual.tasks[0], id: 'passed', title: 'Banner from senior', passedToMe: true }] });
    renderScreen(DailyTasksPage);
    const box = await screen.findByTestId('passed-to-me');
    expect(within(box).getByText('Banner from senior')).toBeTruthy();
    expect(screen.getByTestId('bucket-all').textContent).not.toContain(String(usual.tasks.length + usual.previousPending.length + 1));
  });

  it('parses pasted task lines cleanly', () => {
    const out = parseTaskLines('1. Call client\n- Check vinyl stock\n* [ ] Print cards\n\n2) Dispatch order');
    expect(out).toEqual(['Call client', 'Check vinyl stock', 'Print cards', 'Dispatch order']);
  });

  it('opens on the whole day, and carries old work forward from its own view', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByText('Old pending proof')).toBeTruthy());
    expect(screen.getByText('Print flex banner')).toBeTruthy();

    await goTo('carried');
    fireEvent.click(screen.getByTestId('carry-all'));
    await waitFor(() => expect(carryCalls.length).toBe(1));
  });

  it('starts a task from the balance view', async () => {
    renderScreen(DailyTasksPage);
    await goTo('balance');
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());

    fireEvent.click(screen.getAllByRole('button', { name: 'Start' })[0]);
    await waitFor(() => expect(statusCalls[0]).toEqual({ id: 'dt1', body: { status: 'in_progress' } }));
  });

  it.each(['local save', 'teammate update'])('keeps the current task list mounted during a %s', async (source) => {
    const { dailyTasksApi } = await import('../src/services/api.js');
    const snapshot = await dailyTasksApi.list();
    renderScreen(DailyTasksPage);
    await goTo('balance');
    const original = await screen.findByText('Print flex banner');
    let finishRefresh;
    const refresh = vi.fn(() => new Promise((resolve) => { finishRefresh = resolve; }));
    dailyTasksApi.list.mockImplementationOnce(refresh);

    if (source === 'local save') fireEvent.click(screen.getAllByRole('button', { name: 'Start' })[0]);
    else act(() => taskChangeListeners.forEach((cb) => cb({ path: 'mpw/dailyTasks' })));

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(screen.getByText('Print flex banner')).toBe(original);
    await act(async () => finishRefresh({
      ...snapshot, tasks: [{ ...snapshot.tasks[0], title: 'Updated print task' }],
    }));
    expect(screen.getByText('Updated print task')).toBeTruthy();
  });

  it('enforces a reason for Pending / Not Completed, and saves Completed with file upload & remarks', async () => {
    renderScreen(DailyTasksPage);
    await goTo('balance');
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());

    // Open Update Progress modal for dt1
    const card = screen.getByText('Print flex banner').closest('.card');
    fireEvent.click(within(card).getByText('Update Progress'));
    await waitFor(() => expect(screen.getByText('Update Task Progress')).toBeTruthy());

    const form = screen.getByText('Update Task Progress').closest('form');
    const selects = form.querySelectorAll('select');
    // Both answers that mean "not done" must say why: the reason is what
    // tomorrow's carried copy is for.
    fireEvent.change(selects[0], { target: { value: 'not_completed' } });
    fireEvent.submit(form);
    expect(statusCalls.length).toBe(0);

    fireEvent.change(selects[0], { target: { value: 'pending' } });
    fireEvent.submit(form);
    expect(statusCalls.length).toBe(0);

    // Switch to Completed, upload file, add remarks & actualMinutes
    fireEvent.change(selects[0], { target: { value: 'completed' } });
    const fileInput = form.querySelector('input[type="file"]');
    const file = new File(['img'], 'proof.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() => expect(uploadCalls).toEqual(['proof.png']));

    fireEvent.change(within(form).getByPlaceholderText(/Progress notes/), { target: { value: 'Finished banner' } });
    fireEvent.change(within(form).getByPlaceholderText(/Auto-calculated/), { target: { value: '35' } });
    fireEvent.submit(form);

    await waitFor(() => expect(statusCalls.length).toBe(1));
    expect(statusCalls[0].body.status).toBe('completed');
    expect(statusCalls[0].body.remarks).toBe('Finished banner');
    expect(statusCalls[0].body.actualMinutes).toBe(35);
    expect(statusCalls[0].body.attachments[0].name).toBe('proof.png');
  });

  it('supports copy & paste bulk assignment to multiple employees', async () => {
    renderScreen(DailyTasksPage);
    await goTo('balance');
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());
    fireEvent.click(screen.getByText(/^Assign Tasks$/));
    // By test id, not placeholder: the placeholder is now a prompt rather
    // than a worked example, since the format is shown above the box.
    const ta = screen.getByTestId('assign-paste');
    fireEvent.change(ta, { target: { value: '1. Design brochure\n2. Send proof' } });
    fireEvent.click(screen.getByText(/Parse Lines into Task List/));
    fireEvent.click(screen.getByText('Select All'));
    fireEvent.click(screen.getByText('Assign Tasks & Notify'));
    await waitFor(() => expect(bulkCalls.length).toBe(1));
    expect(bulkCalls[0].tasks.map((t) => t.title)).toEqual(['Design brochure', 'Send proof']);
    expect(bulkCalls[0].assignees).toEqual(['u2', 'u1']);
  });

  it('shows identical counts in dashboard cards, rows and numeric exports', async () => {
    renderScreen(DailyTasksPage);
    await goTo('balance');
    fireEvent.click(screen.getByText(/Management Dashboard/));
    const people = within((await screen.findByText(/Employee-wise Performance/i)).closest('.card'));
    const departments = within(screen.getByText(/Department-wise Breakdown/i).closest('.card'));
    const cells = (el) => Array.from(el.closest('tr').cells, (cell) => cell.textContent);
    const expected = ['4', '2', '2', '1', '50%'];
    expect(cells(await people.findByText('Ravi')).slice(2, 7)).toEqual(expected);
    expect(cells(people.getByText('Neha')).slice(2, 7)).toEqual(['0', '0', '0', '0', '0%']);
    expect(cells(departments.getByText('Design')).slice(1)).toEqual(expected);
    expect(screen.getByText('Pending / Hold', { selector: 'div' }).nextElementSibling.textContent).toBe('2');
    expect(screen.queryByText(/NaN/)).toBeNull();
    const grid = (type) => JSON.parse(screen.getByTestId(type + '-report-2026-12-10-to-2026-12-10').textContent);
    expect(grid('employee').rows[0].slice(2, 7)).toEqual([4, 2, 2, 1, 50]);
    expect(grid('employee').rows[1].slice(2, 7)).toEqual([0, 0, 0, 0, 0]);
    expect(grid('department').rows[0].slice(1)).toEqual([4, 2, 2, 1, 50]);
  });

  it('renders management dashboard, quality feedback modal, and daily report submission', async () => {
    renderScreen(DailyTasksPage);
    await goTo('balance');
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());

    // Submit Daily Report modal
    fireEvent.click(screen.getByText(/Submit Daily Report/));
    await waitFor(() => expect(screen.getByText(/Submit Daily Work Report/)).toBeTruthy());
    const repForm = screen.getByText(/Submit Daily Work Report/).closest('form');
    const textareas = repForm.querySelectorAll('textarea');
    fireEvent.change(textareas[0], { target: { value: 'Completed flex banner' } });
    fireEvent.submit(repForm);
    await waitFor(() => expect(reportCalls.length).toBe(1));

    // Management Dashboard + Feedback modal
    fireEvent.click(screen.getByText(/Management Dashboard/));
    await waitFor(() => expect(screen.getByText(/Employee-wise Performance/i)).toBeTruthy());
    expect(screen.getAllByText('50%').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('Rate / Feedback'));
    await waitFor(() => expect(screen.getByText(/Work Quality & Feedback/)).toBeTruthy());
    const fbForm = screen.getByText(/Work Quality & Feedback/).closest('form');
    fireEvent.change(within(fbForm).getByPlaceholderText(/Review comments/), { target: { value: 'Well done' } });
    fireEvent.submit(fbForm);
    await waitFor(() => expect(feedbackCalls[0]).toEqual({ id: 'dt1', body: { qualityRating: 5, managementFeedback: 'Well done' } }));
  });

  it('allows manager to delete a daily task after confirmation', async () => {
    deleteCalls.length = 0;
    const confirmSpy = vi.spyOn(window, 'prompt').mockReturnValue('Duplicate assigned by mistake');
    try {
      renderScreen(DailyTasksPage);
      await goTo('balance');
      await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());
      const delBtns = screen.getAllByRole('button', { name: 'Delete' });
      fireEvent.click(delBtns[delBtns.length - 1]);
      await waitFor(() => expect(deleteCalls).toContain('dt1'));
    } finally {
      confirmSpy.mockRestore();
    }
  });

  it('allows employee to check completed sub-tasks inside a task while keeping remaining items', async () => {
    statusCalls.length = 0;
    renderScreen(DailyTasksPage);
    await goTo('balance');
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());
    expect(screen.getByText(/☑ 1\/2 Done/)).toBeTruthy();
    const cb = screen.getByLabelText('Print vinyl roll');
    fireEvent.click(cb);
    await waitFor(() => expect(statusCalls.some((c) => c.id === 'dt1' && c.body.subtasks?.every((s) => s.done))).toBe(true));
  });
});

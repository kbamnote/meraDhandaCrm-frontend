/**
 * Machine Checks: the round, and the checklist it is filled in against.
 *
 * The rules about what a clear sheet means live on the server, so these
 * tests are about what the person walking the round actually sees: that a
 * safety item is marked as one, that a reason is asked for the moment it is
 * owed, and that a stopped machine is not reported as a quiet success.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen';
import MachineChecksPage from '../src/pages/MachineChecksPage';
import { checklistApi, machineAdminApi } from '../src/services/api';
import { showToast } from '../src/components/common/toast';

vi.mock('../src/components/common/toast', () => ({ showToast: vi.fn() }));

const TEMPLATE = {
  templateId: 't1', name: 'Flex daily', version: 2,
  items: [
    { id: 'i1', label: 'Guard interlock', type: 'ok_issue', mandatory: true, critical: true, evidence: 'none', instructions: 'Open the guard; the head must stop.' },
    { id: 'i2', label: 'Ink pressure', type: 'numeric', unit: 'bar', min: 2, max: 4, mandatory: true, critical: false, evidence: 'none' },
    { id: 'i3', label: 'Rail oiled', type: 'ok_issue', mandatory: true, critical: false, evidence: 'required' },
  ],
};

const DUE = {
  today: '2026-12-25',
  due: [
    { machineId: 'm1', machineName: 'Flex Printing Machine', templateId: 't1', templateName: 'Flex daily', version: 2, itemCount: 3, dueOn: '2026-12-21', daysLate: 4, lastDone: '2026-12-14' },
    { machineId: 'm2', machineName: 'CO2 Laser', templateId: 't1', templateName: 'Flex daily', version: 2, itemCount: 3, dueOn: '2026-12-25', daysLate: 0, lastDone: null },
  ],
};

const mockDue = (due = DUE) => {
  vi.spyOn(checklistApi, 'due').mockResolvedValue(due);
  vi.spyOn(checklistApi, 'forMachine').mockResolvedValue({ machine: { id: 'm1', name: 'Flex Printing Machine' }, template: TEMPLATE });
  vi.spyOn(machineAdminApi, 'list').mockResolvedValue({ canManageQr: true, machines: [{ id: 'm1', name: 'Flex Printing Machine' }], older: [] });
};

const openRound = async () => {
  mockDue();
  renderScreen(MachineChecksPage, { auth: STAFF, route: '/machine-checks' });
  await waitFor(() => expect(screen.getAllByTestId('due-row').length).toBe(2));
  fireEvent.click(screen.getByTestId('start-m1'));
  await waitFor(() => expect(screen.getByTestId('round-form')).toBeTruthy());
};

/*
 * The app's own default is Hinglish, which is right for the shop and wrong
 * for asserting on words. These tests pin English so a changed default
 * cannot quietly turn them green or red.
 */
beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.setItem('md_lang', 'en');
});

describe('the round that is due', () => {
  it('says how late a machine is, and that another is due today', async () => {
    mockDue();
    renderScreen(MachineChecksPage, { auth: STAFF, route: '/machine-checks' });
    await waitFor(() => expect(screen.getAllByTestId('due-row').length).toBe(2));
    expect(screen.getByTestId('late').textContent).toContain('4');
    expect(screen.getByTestId('due-today')).toBeTruthy();
  });

  it('says plainly when there is nothing to do', async () => {
    mockDue({ today: '2026-12-25', due: [] });
    renderScreen(MachineChecksPage, { auth: STAFF, route: '/machine-checks' });
    await waitFor(() => expect(screen.getByTestId('none-due')).toBeTruthy());
  });

  it('marks the safety item as one, so nobody ticks it without looking', async () => {
    await openRound();
    const guard = screen.getByTestId('item-i1');
    expect(guard.textContent).toContain('Safety check');
    expect(screen.getByTestId('item-i2').textContent).not.toContain('Safety check');
  });

  it('shows how to do the check, where the checklist says', async () => {
    await openRound();
    expect(screen.getByTestId('item-i1').textContent).toContain('the head must stop');
  });

  it('asks the reading in its unit, with the range it should sit in', async () => {
    await openRound();
    expect(screen.getByTestId('value-i2')).toBeTruthy();
    expect(screen.getByTestId('item-i2').textContent).toContain('bar');
    expect(screen.getByTestId('item-i2').textContent).toContain('2');
    expect(screen.getByTestId('item-i2').textContent).toContain('4');
  });
});

describe('the reasons a round asks for', () => {
  it('asks what is wrong the moment a problem is reported', async () => {
    await openRound();
    expect(screen.queryByTestId('note-i1')).toBe(null);
    fireEvent.click(screen.getByTestId('issue-i1'));
    expect(screen.getByTestId('note-i1')).toBeTruthy();
    expect(screen.getByTestId('item-i1').textContent).toContain('What is wrong?');
  });

  it('asks why, when something does not apply', async () => {
    await openRound();
    fireEvent.click(screen.getByTestId('na-i1'));
    expect(screen.getByTestId('item-i1').textContent).toContain('Why does this not apply?');
  });

  it('asks nothing extra when the answer is OK', async () => {
    await openRound();
    fireEvent.click(screen.getByTestId('ok-i1'));
    expect(screen.queryByTestId('note-i1')).toBe(null);
  });

  it('says which item needs a photo', async () => {
    await openRound();
    expect(screen.getByTestId('item-i3').textContent).toContain('A photo is needed');
    expect(screen.getByTestId('item-i1').textContent).not.toContain('A photo is needed');
  });
});

describe('filing the round', () => {
  it('sends each answer against its own item, with the template version', async () => {
    await openRound();
    const file = vi.spyOn(checklistApi, 'file').mockResolvedValue({ ok: true, outcome: 'clear', stopUse: false, problems: [] });
    fireEvent.click(screen.getByTestId('ok-i1'));
    fireEvent.change(screen.getByTestId('value-i2'), { target: { value: '3' } });
    fireEvent.click(screen.getByTestId('ok-i3'));
    fireEvent.submit(screen.getByTestId('round-form'));

    await waitFor(() => expect(file).toHaveBeenCalled());
    const [id, body] = file.mock.calls[0];
    expect(id).toBe('m1');
    expect(body.templateId).toBe('t1');
    expect(body.answers).toEqual([
      { itemId: 'i1', result: 'ok' },
      { itemId: 'i2', result: '3' },
      { itemId: 'i3', result: 'ok' },
    ]);
  });

  it('shows the server\u2019s own refusal, which names the item', async () => {
    await openRound();
    vi.spyOn(checklistApi, 'file').mockRejectedValue({ response: { data: { error: 'Say why "Guard interlock" does not apply' } } });
    fireEvent.click(screen.getByTestId('na-i1'));
    fireEvent.submit(screen.getByTestId('round-form'));
    await waitFor(() => expect(screen.getByTestId('round-error').textContent).toContain('Guard interlock'));
  });

  it('tells the person the machine is stopped, not that the round saved', async () => {
    await openRound();
    vi.spyOn(checklistApi, 'file').mockResolvedValue({
      ok: true, outcome: 'issues', stopUse: true,
      problems: [{ itemId: 'i1', label: 'Guard interlock', critical: true, note: 'latch loose' }],
    });
    fireEvent.click(screen.getByTestId('issue-i1'));
    fireEvent.change(screen.getByTestId('note-i1'), { target: { value: 'latch loose' } });
    fireEvent.change(screen.getByTestId('value-i2'), { target: { value: '3' } });
    fireEvent.click(screen.getByTestId('ok-i3'));
    fireEvent.submit(screen.getByTestId('round-form'));

    await waitFor(() => expect(showToast).toHaveBeenCalled());
    const said = showToast.mock.calls.map((c) => String(c[0])).join(' | ');
    expect(said).toContain('do not run it');
    expect(showToast.mock.calls.some((c) => c[1] === 'error')).toBe(true);
  });
});

describe('writing a checklist', () => {
  const mockTemplates = (canManage = true, templates = []) => {
    vi.spyOn(checklistApi, 'due').mockResolvedValue({ today: '2026-12-25', due: [] });
    vi.spyOn(machineAdminApi, 'list').mockResolvedValue({ canManageQr: true, machines: [{ id: 'm1', name: 'Flex Printing Machine' }], older: [] });
    vi.spyOn(checklistApi, 'templates').mockResolvedValue({ canManage, templates });
  };

  it('ships none, and says so rather than showing an empty grid', async () => {
    mockTemplates();
    renderScreen(MachineChecksPage, { auth: OWNER, route: '/machine-checks?tab=lists' });
    await waitFor(() => expect(screen.getByTestId('no-templates')).toBeTruthy());
  });

  it('keeps the editor away from staff who may only walk the round', async () => {
    mockTemplates(false, [{ id: 't1', name: 'Flex daily', appliesTo: 'category', category: 'machine', frequency: 'daily', everyDays: 1, version: 2, active: true, itemCount: 3, criticalCount: 1, items: [] }]);
    renderScreen(MachineChecksPage, { auth: STAFF, route: '/machine-checks?tab=lists' });
    await waitFor(() => expect(screen.getByTestId('template-row')).toBeTruthy());
    expect(screen.queryByTestId('new-template')).toBe(null);
    expect(screen.queryByTestId('edit-t1')).toBe(null);
  });

  it('counts the safety items on the card, since those stop the machine', async () => {
    mockTemplates(true, [{ id: 't1', name: 'Flex daily', appliesTo: 'category', category: 'machine', frequency: 'daily', everyDays: 1, version: 2, active: true, itemCount: 3, criticalCount: 1, items: [] }]);
    renderScreen(MachineChecksPage, { auth: OWNER, route: '/machine-checks?tab=lists' });
    await waitFor(() => expect(screen.getByTestId('critical-count')).toBeTruthy());
  });

  it('sends a written checklist with its items', async () => {
    mockTemplates();
    const create = vi.spyOn(checklistApi, 'create').mockResolvedValue({ ok: true, id: 'new', version: 1 });
    renderScreen(MachineChecksPage, { auth: OWNER, route: '/machine-checks?tab=lists' });
    await waitFor(() => expect(screen.getByTestId('new-template')).toBeTruthy());
    fireEvent.click(screen.getByTestId('new-template'));

    fireEvent.change(screen.getByTestId('tpl-name'), { target: { value: 'Laser weekly' } });
    fireEvent.change(screen.getByTestId('item-label-0'), { target: { value: 'Extraction fan' } });
    fireEvent.click(screen.getByTestId('item-critical-0'));
    fireEvent.click(screen.getByTestId('add-item'));
    fireEvent.change(screen.getByTestId('item-label-1'), { target: { value: 'Lens clean' } });
    fireEvent.submit(screen.getByTestId('template-form'));

    await waitFor(() => expect(create).toHaveBeenCalled());
    const body = create.mock.calls[0][0];
    expect(body.name).toBe('Laser weekly');
    expect(body.items.length).toBe(2);
    expect(body.items[0].label).toBe('Extraction fan');
    expect(body.items[0].critical).toBe(true);
    expect(body.items[1].critical).toBe(false);
  });

  it('warns about versions only when editing something rounds were filed against', async () => {
    mockTemplates(true, [{ id: 't1', name: 'Flex daily', appliesTo: 'category', category: 'machine', frequency: 'daily', everyDays: 1, version: 2, active: true, itemCount: 1, criticalCount: 0, items: [{ id: 'i1', label: 'Oil', type: 'ok_issue', mandatory: true, critical: false, evidence: 'none' }] }]);
    renderScreen(MachineChecksPage, { auth: OWNER, route: '/machine-checks?tab=lists' });
    await waitFor(() => expect(screen.getByTestId('new-template')).toBeTruthy());

    fireEvent.click(screen.getByTestId('new-template'));
    expect(screen.getByTestId('template-form').textContent).not.toContain('new version');
    fireEvent.click(screen.getAllByLabelText(/close/i)[0]);

    fireEvent.click(screen.getByTestId('edit-t1'));
    await waitFor(() => expect(screen.getByTestId('template-form').textContent).toContain('new version'));
  });
});

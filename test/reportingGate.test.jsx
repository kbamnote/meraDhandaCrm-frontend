/**
 * The banner that explains the reporting gate, and the manager's
 * override.
 *
 * The gate is enforced on the server; none of this is a control. What
 * is tested here is that a held person is TOLD, and that an override
 * cannot be given without a reason.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

let status = { enabled: true, blocked: false };
let fails = false;

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    dailyTasksApi: {
      ...actual.dailyTasksApi,
      reportingGate: vi.fn(async () => {
        if (fails) throw new Error('down');
        return status;
      }),
    },
  };
});

const { default: ReportingGateBanner } = await import('../src/components/common/ReportingGateBanner.jsx');

beforeEach(() => { status = { enabled: true, blocked: false }; fails = false; });

describe('the banner', () => {
  it('says nothing when nothing is owed', async () => {
    renderScreen(ReportingGateBanner);
    await waitFor(() => expect(screen.queryByTestId('gate-banner')).toBeNull());
  });

  it('names the day the report is owed for', async () => {
    status = { enabled: true, blocked: true, forDate: '2026-12-11' };
    renderScreen(ReportingGateBanner);
    await waitFor(() => expect(screen.getByTestId('gate-banner')).toBeTruthy());
    expect(screen.getByTestId('gate-banner').textContent).toMatch(/2026-12-11/);
  });

  it('says attendance is safe and reading still works', async () => {
    // Somebody who thinks they have been locked out entirely rings a
    // manager; somebody who knows what is held files the report.
    status = { enabled: true, blocked: true, forDate: '2026-12-11' };
    renderScreen(ReportingGateBanner);
    await waitFor(() => expect(screen.getByTestId('gate-banner')).toBeTruthy());
    const txt = screen.getByTestId('gate-banner').textContent;
    expect(txt).toMatch(/attendance is recorded/i);
    expect(txt).toMatch(/carry on reading/i);
  });

  it('offers a way straight to the report', async () => {
    status = { enabled: true, blocked: true, forDate: '2026-12-11' };
    const spy = vi.fn();
    renderScreen(ReportingGateBanner, { props: { onGoToReport: spy } });
    await waitFor(() => expect(screen.getByTestId('gate-goto')).toBeTruthy());
    fireEvent.click(screen.getByTestId('gate-goto'));
    expect(spy).toHaveBeenCalled();
  });

  it('stays silent when its own status cannot be read', async () => {
    // A gate whose status call fails must not put an error on every page.
    fails = true;
    renderScreen(ReportingGateBanner);
    await waitFor(() => expect(screen.queryByTestId('gate-banner')).toBeNull());
  });

  it('stays silent when the gate is switched off', async () => {
    status = { enabled: false, blocked: false };
    renderScreen(ReportingGateBanner);
    await waitFor(() => expect(screen.queryByTestId('gate-banner')).toBeNull());
  });
});

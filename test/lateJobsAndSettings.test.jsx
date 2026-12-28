import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({
  overdue: vi.fn(), notifications: vi.fn(async () => []), get: vi.fn(), set: vi.fn(async () => ({})),
}));
vi.mock('../src/services/api', async (real) => ({
  ...(await real()),
  ordersApi: { overdue: api.overdue },
  meApi: { notifications: api.notifications, readNotification: vi.fn() },
  dbApi: { get: api.get, set: api.set },
  accountingApi: { bankAccounts: async () => ({ accounts: [] }) },
}));
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ hasRole: () => true, tenant: { settings: {} }, refreshTenant: () => {} }),
}));

import JobAlertPopup from '../src/components/common/JobAlertPopup.jsx';
import CompanySettingsPage from '../src/pages/CompanySettingsPage.jsx';

const late = (n) => Array.from({ length: n }, (_, i) => ({
  id: `j${i}`, level: 1, jobNo: `PW-${i}`, clientName: `Client ${i}`, lateMs: 60000 * 30,
}));

beforeEach(() => { sessionStorage.clear(); vi.clearAllMocks(); });

describe('late jobs', () => {
  it('tells them all in one pop-up, and one Dismiss closes it', async () => {
    api.overdue.mockResolvedValue({ rows: late(167) });
    render(<MemoryRouter><JobAlertPopup /></MemoryRouter>);
    expect(await screen.findByText('167 jobs are late')).toBeTruthy();
    expect(screen.getByText('+162 more waiting')).toBeTruthy();
    fireEvent.click(screen.getByText('Dismiss'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reads as before when only one is late', async () => {
    api.overdue.mockResolvedValue({ rows: late(1) });
    render(<MemoryRouter><JobAlertPopup /></MemoryRouter>);
    expect(await screen.findByText('Delivery time has passed')).toBeTruthy();
    expect(screen.queryByText(/more waiting/)).toBeNull();
  });
});

describe('company settings', () => {
  it.each([[{ response: { status: 500 } }], [new Error('no internet')]])('never offers a blank form when loading failed', async (err) => {
    api.get.mockRejectedValueOnce(err).mockResolvedValue({ name: 'QA Shop' });
    const { container } = render(<MemoryRouter><CompanySettingsPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Try again|Phir koshish/ }));
    await waitFor(() => expect(container.querySelector('form')).toBeTruthy());
    expect(screen.getByDisplayValue('QA Shop')).toBeTruthy();
    expect(api.set).not.toHaveBeenCalled();
  });

  it('still starts blank for a shop that has saved nothing yet', async () => {
    api.get.mockRejectedValue({ response: { status: 404 } });
    const { container } = render(<MemoryRouter><CompanySettingsPage /></MemoryRouter>);
    await waitFor(() => expect(container.querySelector('form')).toBeTruthy());
  });
});

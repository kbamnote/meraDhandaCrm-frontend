import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import SubscriptionsPage from '../src/pages/SubscriptionsPage';
import { renderScreen } from './renderScreen';

const opsApi = vi.hoisted(() => ({ subscriptions: vi.fn(), createSubscription: vi.fn() }));
vi.mock('../src/services/api', async (original) => ({ ...await original(), opsApi }));

beforeEach(() => {
  vi.resetAllMocks();
  opsApi.subscriptions.mockResolvedValue({ rows: [], summary: {} });
});

it('saves each subscription, clears the form for the next entry, and refreshes the list', async () => {
  opsApi.createSubscription.mockResolvedValue({ id: 'sub-1' });
  renderScreen(SubscriptionsPage);
  fireEvent.click(await screen.findByRole('button', { name: 'Add First Subscription' }));
  const dialog = within(screen.getByRole('dialog'));
  const service = dialog.getByRole('textbox', { name: /Service Name/ });
  fireEvent.change(service, { target: { value: 'Hosting plan' } });
  fireEvent.change(dialog.getByRole('spinbutton', { name: 'Amount' }), { target: { value: '245.50' } });
  fireEvent.change(dialog.getByRole('textbox', { name: 'Notes' }), { target: { value: 'Company hosting' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save & Add Another' }));

  await waitFor(() => expect(service.value).toBe(''));
  expect(document.activeElement).toBe(service);
  expect(opsApi.createSubscription).toHaveBeenCalledWith(expect.objectContaining({
    serviceName: 'Hosting plan', amount: 245.5, notes: 'Company hosting',
  }));
  expect(opsApi.subscriptions).toHaveBeenCalledTimes(2);
});

it('keeps the entered values visible when saving fails', async () => {
  opsApi.createSubscription.mockRejectedValue(new Error('Request failed'));
  renderScreen(SubscriptionsPage);
  fireEvent.click(await screen.findByRole('button', { name: 'Add First Subscription' }));
  const dialog = within(screen.getByRole('dialog'));
  const service = dialog.getByRole('textbox', { name: /Service Name/ });
  fireEvent.change(service, { target: { value: 'Hosting plan' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save & Add Another' }));

  expect(await dialog.findByRole('alert')).toBeTruthy();
  expect(service.value).toBe('Hosting plan');
  expect(opsApi.subscriptions).toHaveBeenCalledTimes(1);
});

it('opens only the selected category and defaults new records to that category', async () => {
  opsApi.subscriptions.mockResolvedValue({ rows: [
    { id: 'factory', serviceName: 'Factory Power', category: 'Electricity Bill', brandOrProject: 'Factory', amount: 2000 },
    { id: 'office', serviceName: 'Office Power', category: 'electricity bill', brandOrProject: 'Office', amount: 1000 },
    { id: 'hosting', serviceName: 'Company Hosting', category: 'Website & App Hosting', amount: 500 },
  ], summary: {} });
  renderScreen(SubscriptionsPage);
  fireEvent.click(await screen.findByRole('button', { name: 'Open Electricity Bill' }));
  expect(screen.getByText('Factory Power')).toBeTruthy(); expect(screen.getByText('Office Power')).toBeTruthy();
  expect(screen.queryByText('Company Hosting')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add Subscription' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByRole('combobox', { name: /Category/ }).value).toBe('Electricity Bill');
});

/** Follow-ups and Auto Reminders as one module, and the shorter side menu. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { renderScreen, OWNER } from './renderScreen';

vi.mock('../src/pages/accounting/PaymentRemindersPage', () => ({ default: () => <p>follow-up list</p> }));
vi.mock('../src/pages/accounting/ReminderCampaignPage', () => ({ default: () => <p>reminder plan</p> }));

const { default: FollowUpsPage } = await import('../src/pages/accounting/FollowUpsPage');
const { default: Sidebar } = await import('../src/components/layout/Sidebar');

beforeEach(() => { try { window.localStorage.clear(); } catch { /* jsdom may not expose it */ } });

function WithAddress() {
  const { search } = useLocation();
  return <><FollowUpsPage /><output data-testid="search">{search}</output></>;
}

describe('the merged module', () => {
  it('opens on Follow-ups and switches to Auto Reminders and back', () => {
    renderScreen(WithAddress, { auth: OWNER, route: '/accounting/payment-reminders' });
    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.getByText('follow-up list')).toBeTruthy();
    expect(screen.queryByText('reminder plan')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Auto Reminders' }));
    expect(screen.getByText('reminder plan')).toBeTruthy();
    expect(screen.queryByText('follow-up list')).toBeNull();
    expect(screen.getByTestId('search').textContent).toBe('?tab=auto');

    fireEvent.click(screen.getByRole('tab', { name: 'Follow-ups' }));
    expect(screen.getByText('follow-up list')).toBeTruthy();
  });

  it('opens straight on Auto Reminders from a link', () => {
    renderScreen(FollowUpsPage, { auth: OWNER, route: '/accounting/payment-reminders?tab=auto' });
    expect(screen.getByText('reminder plan')).toBeTruthy();
  });
});

describe('the side menu', () => {
  it('lists each thing once', () => {
    const { container } = renderScreen(Sidebar, { auth: OWNER, props: { open: true, onClose: () => {} } });
    ['Workspace', 'Accounting'].forEach((title) => fireEvent.click(screen.getByText(title)));
    const links = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('/communications');
    expect(links).toContain('/accounting/payment-reminders');
    ['/chat', '/whatsapp-web', '/company-email', '/accounting/reminder-campaign', '/accounting/search']
      .forEach((path) => expect(links).not.toContain(path));
  });
});

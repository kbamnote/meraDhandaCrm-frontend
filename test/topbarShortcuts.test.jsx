import { expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { renderScreen, STAFF } from './renderScreen';
import Topbar from '../src/components/layout/Topbar';

vi.mock('../src/components/layout/NotificationBell', () => ({ default: () => <button>Notifications</button> }));

function HeaderWithRoute() {
  const location = useLocation();
  return <><Topbar /><output data-testid="current-route">{location.pathname}</output></>;
}

it('places Company Email and Chat before Language and opens the existing routes', () => {
  renderScreen(HeaderWithRoute, { auth: STAFF, route: '/admin' });
  const email = screen.getByRole('link', { name: 'Company Email' });
  const chat = screen.getByRole('link', { name: 'Chat' });
  const language = screen.getByRole('combobox', { name: 'Language' });
  expect(email.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(chat.compareDocumentPosition(language) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.click(email);
  expect(screen.getByTestId('current-route').textContent).toBe('/company-email');
  expect(email.getAttribute('aria-current')).toBe('page');
  fireEvent.click(chat);
  expect(screen.getByTestId('current-route').textContent).toBe('/chat');
});

it('respects the existing company email access rule', () => {
  const auth = { ...STAFF, profile: { ...STAFF.profile, role: 'customer' } };
  renderScreen(Topbar, { auth, route: '/admin' });
  expect(screen.queryByRole('link', { name: 'Company Email' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Chat' })).toBeTruthy();
});

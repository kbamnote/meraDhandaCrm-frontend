import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_d, path) => ({ path }), onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

const { default: CreateInvoiceFlow } = await import('../src/components/common/CreateInvoiceFlow.jsx');
const { default: CreatePurchaseFlow } = await import('../src/components/common/CreatePurchaseFlow.jsx');
const { default: NewJobModal } = await import('../src/components/common/NewJobModal.jsx');
const { PaymentForm } = await import('../src/pages/accounting/RecordPaymentPage.jsx');

const props = { onClose() {}, onCreated() {}, onCancel() {}, onSaved() {}, direction: 'in' };
const bar = async (selector) => {
  await waitFor(() => expect(document.querySelector(selector)).toBeTruthy());
  return within(document.querySelector(selector));
};

it.each([
  ['invoice', CreateInvoiceFlow, '.form-head-sticky', 'Save'],
  ['purchase', CreatePurchaseFlow, '.form-head-sticky', 'Save'],
  ['job card', NewJobModal, '.form-head-sticky', /Create/],
  ['payment', PaymentForm, '.page-head-sticky', 'Save'],
])('the %s form keeps Save and Cancel in the bar that stays at the top', async (name, Form, selector, save) => {
  renderScreen(Form, { props });
  if (name === 'invoice') fireEvent.click(screen.getByText(/GST Tax Invoice/i));
  const head = await bar(selector);
  expect(head.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  expect(head.getByRole('button', { name: save })).toBeTruthy();
  const css = readFileSync('src/styles/global.css', 'utf8');
  expect(css.slice(css.indexOf(`${selector} {`)).split('}')[0]).toContain('position: sticky');
});

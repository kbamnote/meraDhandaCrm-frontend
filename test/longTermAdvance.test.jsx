import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { renderScreen } from './renderScreen';
import AdvanceApply from '../src/components/common/AdvanceApply';
import { meApi } from '../src/services/api';

it('lets employees choose a long-term advance up to 90% of salary and submits it with instalments', async () => {
  vi.spyOn(meApi, 'advanceLimit').mockResolvedValue({ salary: 20000, pct: 50, cap: 10000, outstanding: 0,
    longTerm: { salary: 20000, pct: 90, cap: 18000, outstanding: 0 }, maxEmiMonths: 12 });
  vi.spyOn(meApi, 'advances').mockResolvedValue([]);
  const apply = vi.spyOn(meApi, 'applyAdvance').mockResolvedValue({ id: 'advance' });
  renderScreen(AdvanceApply);
  expect((await screen.findByTestId('advance-limit')).textContent).toContain('₹18,000');
  fireEvent.click(screen.getByTestId('advance-apply'));
  fireEvent.change(screen.getByTestId('advance-type'), { target: { value: 'long_term' } });
  const amount = screen.getByTestId('advance-amount');
  expect(amount.max).toBe('18000');
  expect(screen.getByTestId('advance-mode').value).toBe('emi');
  fireEvent.change(amount, { target: { value: '18001' } });
  expect(screen.getByTestId('advance-submit').disabled).toBe(true);
  fireEvent.change(amount, { target: { value: '18000' } });
  fireEvent.change(screen.getByTestId('advance-months'), { target: { value: '6' } });
  fireEvent.click(screen.getByTestId('advance-submit'));
  await waitFor(() => expect(apply).toHaveBeenCalledWith(expect.objectContaining({ advanceType: 'long_term', amount: 18000, repayMode: 'emi', emiMonths: 6 })));
});

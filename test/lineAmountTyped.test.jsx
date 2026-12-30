/**
 * A line's Amount can be typed, and the rate is worked out from it. The rate
 * alone is saved, so multiplying it out anywhere must give the typed amount.
 */
import { describe, test, expect } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import LineAmount from '../src/components/common/LineAmount.jsx';
import { lineGross, withLineAmount, round2 } from '../src/utils/lineSize.js';

const board = { length: '10', width: '5', qty: '1', rate: '20', rateOn: 'area' };

describe('working the rate out', () => {
  test('amount divided by area', () => {
    const line = withLineAmount(board, '900');
    expect(line).toMatchObject({ rate: '18', rateOn: 'area', length: '10', width: '5', qty: '1' });
    expect(lineGross(line)).toBe(900);
  });
  test('a sized line with no rate yet is priced by its area', () => {
    expect(withLineAmount({ ...board, rate: '', rateOn: 'qty' }, '1000')).toMatchObject({ rate: '20', rateOn: 'area' });
  });
  test('by the piece it is amount divided by quantity, also when a size is only for show', () => {
    expect(withLineAmount({ qty: '4', rate: '', rateOn: 'qty' }, '100').rate).toBe('25');
    expect(withLineAmount({ ...board, qty: '2', rateOn: 'qty' }, '100')).toMatchObject({ rate: '50', rateOn: 'qty' });
  });
  test('the typed amount always comes back, on the website and by the server\'s sum', () => {
    let seed = 5; const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let n = 0; n < 20000; n++) {
      const area = round2(r() * (n % 2 ? 50 : 90000)) || 1, amount = round2(r() * (n % 3 ? 5000 : 900000)) || 1;
      const line = withLineAmount({ qty: '1', area: String(area), rate: '', rateOn: 'qty' }, String(amount));
      expect(lineGross(line)).toBe(amount);
      expect(Math.round((area * Number(line.rate) + Number.EPSILON) * 100) / 100).toBe(amount);
    }
  });
  test('clearing the amount clears the rate, and with no quantity nothing changes', () => {
    expect(withLineAmount(board, '').rate).toBe('');
    const empty = { qty: '', rate: '5', rateOn: 'qty' };
    expect(withLineAmount(empty, '100')).toBe(empty);
  });
});

function Box({ start }) {
  const [it, setIt] = useState(start);
  return <><LineAmount item={it} onAmount={(v) => setIt(withLineAmount(it, v))} /><input aria-label="Rate" value={it.rate} onChange={(e) => setIt({ ...it, rate: e.target.value })} /></>;
}
test('the old way still works, and what is typed is not rewritten while typing', () => {
  render(<Box start={{ qty: '3', rate: '', rateOn: 'qty' }} />);
  const amount = screen.getByTestId('line-amount-input'), rate = screen.getByLabelText('Rate');
  fireEvent.change(rate, { target: { value: '100' } });
  expect(amount.value).toBe('300');
  for (const v of ['1', '10', '100', '1000']) { fireEvent.change(amount, { target: { value: v } }); expect(amount.value).toBe(v); }
  fireEvent.blur(amount);
  expect(amount.value).toBe('1000');
  expect(Number(rate.value) * 3).toBeCloseTo(1000, 2);
});

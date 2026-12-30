import { useState } from 'react';
import { lineBasis, lineGross } from '../../utils/lineSize';

/**
 * A line's Amount, worked out from the rate or typed to work out the rate.
 * What is typed stays as typed until the box is left.
 */
export default function LineAmount({ item, onAmount, testId = 'line-amount-input', style }) {
  const [draft, setDraft] = useState(null);
  const gross = lineGross(item);
  const ready = lineBasis(item) > 0;
  return (
    <input
      className="input input-num" data-testid={testId} style={style}
      type="number" min="0" step="any" placeholder="Amount" aria-label="Amount"
      disabled={!ready}
      title={ready ? 'Type the amount and the rate is worked out for you' : 'Enter the quantity first'}
      value={draft ?? (gross > 0 ? String(gross) : '')}
      onChange={(e) => { setDraft(e.target.value); onAmount(e.target.value); }}
      onBlur={() => setDraft(null)}
    />
  );
}

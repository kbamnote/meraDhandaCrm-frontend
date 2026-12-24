/** Labels on vendors: made by typing one, reused by tapping one, filtered on top. */
import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen';
import ResourcePage from '../src/components/common/ResourcePage';
import { RESOURCES } from '../src/config/resources';
import { dbApi } from '../src/services/api';
import { addLabels, labelsInUse, withLabels, togglePicked, NO_LABEL } from '../src/utils/labels';

vi.mock('../src/services/realtime', async (orig) => ({
  ...(await orig()),
  ref: (_, p) => p,
  onValue: (_, cb) => { cb({ val: () => VENDORS }); return () => {}; },
}));
const VENDORS = {
  a: { name: 'Shree Paper', labels: ['Paper', 'Nagpur'] },
  b: { name: 'Fast Movers', labels: ['Transport', 'Nagpur'] },
  c: { name: 'Old Vendor' },
};
const show = () => renderScreen(ResourcePage, { auth: OWNER, props: { config: RESOURCES.vendors } });
const names = () => screen.getAllByRole('row').slice(1).map((r) => r.textContent.match(/Shree Paper|Fast Movers|Old Vendor/)[0]);
const press = (re) => fireEvent.click(within(screen.getByTestId('label-filter')).getByText(re));

describe('label rules', () => {
  it('keeps one spelling of a label and drops empties and repeats', () => {
    expect(addLabels(['Paper'], ' paper , TRANSPORT,, new  one ', ['Transport'])).toEqual(['Paper', 'Transport', 'new one']);
    expect(labelsInUse([{ labels: ['Paper'] }, { labels: ['paper', 'Flex'] }, {}])).toEqual([{ label: 'Flex', count: 1 }, { label: 'Paper', count: 2 }]);
  });
  it('narrows with every label picked, and "no label" stands alone', () => {
    const rows = Object.values(VENDORS);
    expect(withLabels(rows, ['Nagpur', 'Paper']).map((r) => r.name)).toEqual(['Shree Paper']);
    expect(withLabels(rows, [NO_LABEL]).map((r) => r.name)).toEqual(['Old Vendor']);
    expect(togglePicked(['Paper'], NO_LABEL)).toEqual([NO_LABEL]);
    expect(togglePicked([NO_LABEL], 'Paper')).toEqual(['Paper']);
  });
});

describe('the Vendors page', () => {
  it('filters by label', () => {
    show();
    expect(names()).toHaveLength(3);
    press(/^Nagpur \(2\)/);
    expect(names()).toEqual(['Shree Paper', 'Fast Movers']);
    press(/^Transport/);
    expect(names()).toEqual(['Fast Movers']);
    press(/^Sabhi|^All/);
    expect(names()).toHaveLength(3);
  });

  it('saves a new label with one already in use, even when Add was not pressed', async () => {
    const save = vi.spyOn(dbApi, 'update').mockResolvedValue({});
    show();
    fireEvent.click(within(screen.getByText('Old Vendor').closest('tr')).getByText(/edit/i));
    const box = screen.getByTestId('labels-input');
    fireEvent.click(within(box).getByText('Paper'));
    const input = within(box).getByRole('textbox');
    fireEvent.change(input, { target: { value: 'Urgent work' } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByText(/save karein|Save changes/i));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][2].labels).toEqual(['Paper', 'Urgent work']);
  });

  it('can take the last label off', async () => {
    const save = vi.spyOn(dbApi, 'update').mockResolvedValue({});
    show();
    fireEvent.click(within(screen.getByText('Shree Paper').closest('tr')).getByText(/edit/i));
    const box = screen.getByTestId('labels-input');
    fireEvent.click(within(box).getByLabelText(/: Paper/));
    fireEvent.click(within(box).getByLabelText(/: Nagpur/));
    fireEvent.click(screen.getByText(/save karein|Save changes/i));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][2].labels).toEqual([]);
  });
});

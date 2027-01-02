/** The list of staff without a phone, and the app's screen that marks them. */
import fs from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';
import { PHONELESS_TEXT } from '../src/components/employee/phonelessText.js';

const api = vi.hoisted(() => ({ officeDeviceApi: { staff: vi.fn(), saveStaff: vi.fn() } }));
vi.mock('../src/services/api', async (load) => ({ ...(await load()), ...api }));
const { default: PhonelessStaff } = await import('../src/components/employee/PhonelessStaff.jsx');

describe('choosing the staff', () => {
  beforeEach(() => {
    localStorage.setItem('md_lang', 'en');
    api.officeDeviceApi.staff.mockReset().mockResolvedValue([
      { id: 'a', name: 'Asha', work: 'Helper', employeeId: '26-1', chosen: true }, { id: 'm', name: 'Meena', work: 'Helper', employeeId: null, chosen: false }, { id: 'r', name: 'Ravi', work: 'Designer', employeeId: null, chosen: false }]);
    api.officeDeviceApi.saveStaff.mockReset().mockResolvedValue({ count: 2 });
  });

  it('saves everybody ticked, also those a search hides', async () => {
    renderScreen(PhonelessStaff);
    fireEvent.click(screen.getByText('Staff without a phone'));
    await screen.findByText('Asha');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'mee' } });
    expect(screen.queryByText('Asha')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(api.officeDeviceApi.saveStaff).toHaveBeenCalledWith(['a', 'm']));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('stays open when saving fails', async () => {
    api.officeDeviceApi.saveStaff.mockRejectedValue(new Error('x'));
    renderScreen(PhonelessStaff);
    fireEvent.click(screen.getByText('Staff without a phone'));
    await screen.findByText('Asha');
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(screen.getByText('Save').disabled).toBe(false));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

it('every word is there in the six languages', () => {
  const six = ['en', 'gu', 'hi', 'hinglish', 'mr', 'mwr'];
  Object.entries(PHONELESS_TEXT).forEach(([k, v]) => expect([k, Object.keys(v).sort()]).toEqual([k, six]));
  const source = fs.readFileSync('public/face/staff.js', 'utf8');
  const words = new Function(`return {${source.slice(source.indexOf('const T = {') + 11, source.indexOf('\n  };'))}}`)();
  expect(Object.keys(words).sort()).toEqual(six);
  six.forEach((l) => expect([l, Object.keys(words[l])]).toEqual([l, Object.keys(words.en)]));
});

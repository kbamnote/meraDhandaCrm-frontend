/** Designers View follows the staff list, and counts the jobs given to each designer. */
import { beforeEach, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const data = {
  'mpw/designers': { old: { name: 'Old List Person', status: 'active' } },
  'mpw/users': {
    s1: { name: 'Shruti', role: 'designer', active: true, department: 'Designer' },
    s2: { name: 'Hema', role: 'staff', customRole: 'designer', onLeave: true },
    s3: { name: 'Left Designer', role: 'designer', active: false },
    s4: { name: 'Marketing Person', role: 'staff' },
  },
  'mpw/jobs': {
    a: { stage: 'designer', designerId: 's1', designerName: 'Shruti' },
    b: { stage: 'delivered', designerId: 's1', designerName: 'An old spelling' },
    c: { stage: 'cancelled', designerId: 's1' },
    d: { stage: 'production', designerName: ' shruti ' },
    e: { stage: 'designer', designerId: 's2', designerName: 'Shruti' },
    f: { stage: 'designer' },
  },
};
vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, path) => ({ path }),
  onValue: (r, cb) => { cb({ val: () => data[r.path] || {} }); return () => {}; }, authSocket: () => {},
}));
const { default: DesignersViewPage } = await import('../src/pages/DesignersViewPage.jsx');
const card = (name) => screen.getByText(name).closest('.card').textContent;

beforeEach(() => localStorage.setItem('md_lang', 'en'));

it('lists the designers on the staff list, and nobody else', () => {
  renderScreen(DesignersViewPage);
  expect(document.body.textContent).toContain('2 designers');
  expect(card('Shruti')).toContain('Active');
  expect(card('Hema')).toContain('On leave');
  for (const name of ['Old List Person', 'Left Designer', 'Marketing Person']) expect(screen.queryByText(name)).toBeNull();
});

it('counts by the designer on the job, by name only when an old job has no id, and never a cancelled one', () => {
  renderScreen(DesignersViewPage);
  expect(card('Shruti')).toContain('3assigned jobs');
  expect(card('Hema')).toContain('1assigned jobs');
});

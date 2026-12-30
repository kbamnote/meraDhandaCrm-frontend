import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LanguageProvider } from '../src/i18n/LanguageContext';
import IdCard from '../src/components/employee/IdCard';
import { cardDetails, cardText, canPrint, hasIdCard, missingDetails } from '../src/components/employee/idCardArt';
import { largestShape, shapeBox, startScale } from '../src/components/employee/cutOutPerson';

const m = vi.hoisted(() => ({ update: vi.fn(), upload: vi.fn(), cut: vi.fn(), print: vi.fn(), download: vi.fn(), company: 'MrPrint World Pvt Ltd' }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ tenant: { name: m.company } }) }));
vi.mock('../src/services/api', async (load) => ({ ...(await load()), employeesApi: { update: m.update }, uploadApi: { upload: m.upload } }));
vi.mock('../src/components/employee/cutOutPerson', async (load) => ({ ...(await load()), cutOutPerson: m.cut, placePerson: () => ({}), photoFile: async () => new File(['x'], 'id-card-photo.png', { type: 'image/png' }) }));
vi.mock('../src/components/employee/idCardArt', async (load) => ({ ...(await load()), printIdCard: m.print, downloadIdCard: m.download, drawCard: async () => {}, loadImage: async () => ({ width: 10, height: 10 }) }));

const data = (personal = {}) => ({ person: { id: 'u1', name: 'Asha Rao', designation: 'Designer', employeeId: 'MRPW 19226-16' }, personal, recordVersion: 4, can: { sections: ['personal'] } });
beforeEach(() => { localStorage.setItem('md_lang', 'en'); m.company = 'MrPrint World Pvt Ltd'; m.update.mockReset().mockResolvedValue({ ok: true }); m.upload.mockReset().mockResolvedValue({ url: 'https://files.test/id.png' }); m.cut.mockReset().mockResolvedValue({}); URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {}; });

it('fills the card from the staff profile and says what is missing', () => {
  const d = cardDetails(data(), 2026);
  expect(d).toMatchObject({ name: 'Asha Rao', designation: 'Designer', employeeNo: 'MRPW 19226-16', issue: '2026', expire: '2027' });
  expect(missingDetails(d)).toEqual(['ID card photo', 'Blood group']);
  expect(canPrint('Asha Rao')).toBe(true); expect(canPrint('आशा')).toBe(false);
});

it('shrinks long words to stay on the card and clear of the colon', () => {
  const measure = (f, t, s) => t.length * s * 0.6;
  const { front, back } = cardText({ name: 'A Very Long Name That Would Not Fit Here', designation: 'Designer', employeeNo: 'MRPW 19226-16', blood: '', issue: '2026', expire: '2027' }, measure);
  for (const r of front) { expect(r.x).toBeGreaterThan(9); expect(r.x + measure(0, r.text, r.size)).toBeLessThan(150); }
  expect(back).toHaveLength(3); expect(back[0].x).toBeGreaterThan(94);
});

it('is offered only to Mr Print World, and never on somebody else’s profile to those who may not edit it', () => {
  expect(['Mr Print World Pvt. Ltd.', 'MrPrint World Pvt Ltd', 'Mr. Print World'].every(hasIdCard)).toBe(true);
  expect(hasIdCard('Another Press')).toBe(false); expect(hasIdCard(undefined)).toBe(false);
  const one = render(<IdCard data={{ ...data(), can: { sections: [] } }} />); expect(one.container.textContent).toBe(''); one.unmount();
  m.company = 'Another Press'; expect(render(<IdCard data={data()} />).container.textContent).toBe('');
});

it('lets a person view, print and download their own card, with nothing to change it by', async () => {
  const mine = { ...data({ idPhotoUrl: 'https://files.test/id.png', bloodGroup: 'B+' }), self: true, can: { sections: [] } };
  render(<IdCard data={mine} />, { wrapper: LanguageProvider });
  fireEvent.click(screen.getByRole('button', { name: 'My ID card' }));
  const card = screen.getByRole('dialog', { name: 'My ID card' });
  expect(card.querySelectorAll('input, select, textarea')).toHaveLength(0);
  expect([...card.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Print', 'Download', 'Close']);
  fireEvent.click(screen.getByRole('button', { name: 'Print' }));
  await waitFor(() => expect(m.print).toHaveBeenCalledWith(expect.objectContaining({ name: 'Asha Rao', blood: 'B+' })));
  fireEvent.click(await screen.findByRole('button', { name: 'Download' }));
  await waitFor(() => expect(m.download).toHaveBeenCalledTimes(1));
  expect(m.update).not.toHaveBeenCalled();
});

it('says to ask HR when the photo is not there yet', () => {
  render(<IdCard data={{ ...data(), self: true, can: { sections: [] } }} />, { wrapper: LanguageProvider });
  fireEvent.click(screen.getByRole('button', { name: 'My ID card' }));
  expect(screen.getByText(/Ask HR to add your ID card photo/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Print' }).disabled).toBe(true);
});

it('adds an ID card photo without touching the profile photo', async () => {
  const saved = vi.fn();
  render(<IdCard data={data()} onSaved={saved} />);
  fireEvent.click(screen.getByRole('button', { name: 'ID card' }));
  expect(screen.getByRole('button', { name: 'Download PDF' }).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Add ID card photo'), { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
  fireEvent.click(await screen.findByRole('button', { name: 'Save photo' }));
  await waitFor(() => expect(m.update).toHaveBeenCalledWith('u1', { personal: { idPhotoUrl: 'https://files.test/id.png' }, recordVersion: 4 }));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Download PDF' }).disabled).toBe(false));
});

it('drops stray background patches and fits the person to the space', () => {
  const { keep, size } = largestShape(Uint8Array.from([1, 0, 0, 0, 0, 1, 0, 0, 1]), 3, 3);
  expect(size).toBe(2); expect([...keep]).toEqual([0, 0, 0, 0, 0, 1, 0, 0, 1]);
  expect(shapeBox(Uint8Array.from([0, 0, 0, 0, 255, 255, 0, 0, 0]), 3, 3)).toEqual({ x: 1, y: 1, w: 2, h: 1 });
  expect(startScale({ w: 100, h: 400 }, { w: 1000, h: 1000 })).toBeCloseTo(9.4);
  expect(startScale({ w: 1000, h: 500 }, { w: 1000, h: 1000 })).toBeCloseTo(1.96);
});

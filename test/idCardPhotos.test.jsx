import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import IdCardPhotos, { ownerOf } from '../src/components/employee/IdCardPhotos';

const m = vi.hoisted(() => ({ upload: vi.fn(), get: vi.fn(), update: vi.fn() }));
vi.mock('../src/services/api', () => ({ uploadApi: { upload: m.upload }, employeesApi: { get: m.get, update: m.update } }));
vi.mock('../src/components/common/toast', () => ({ showToast: vi.fn() }));
vi.mock('../src/components/employee/idCardArt', async (load) => { const a = await load(); return { ...a, loadImage: async () => ({ width: a.PHOTO_PX.w, height: a.PHOTO_PX.h }) }; });
const staff = [
  { id: 'a', name: 'Asha Rao', employeeId: '26-13', idCard: { photo: null } }, { id: 'd', name: "Dan D'Souza", employeeId: null, idCard: { photo: null } },
  { id: 'r', name: 'Ravi Shah', employeeId: '26-15', idCard: { photo: 'https://files.test/old.png' } }, { id: 'j', name: 'Farid Ali', employeeId: '26-22', idCard: { photo: null } },
];
const png = (name, type = 'image/png') => new File(['x'], name, { type });
beforeEach(() => {
  URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
  m.upload.mockReset().mockResolvedValue({ url: 'https://files.test/new.png' }); m.get.mockReset().mockResolvedValue({ recordVersion: 4 }); m.update.mockReset().mockResolvedValue({});
});
const choose = (...files) => { render(<IdCardPhotos staff={staff} onSaved={m.saved = vi.fn()} />); fireEvent.click(screen.getByRole('button', { name: 'Add ID card photos' })); fireEvent.change(screen.getByLabelText('Choose photos'), { target: { files } }); };

it('finds the person by number, then name, and never guesses', () => {
  const who = (f) => ownerOf(f, staff)?.id;
  expect(who('26-13 Asha Rao.png')).toBe('a'); expect(who('26-16 Dan D’Souza.png')).toBe('d'); expect(who('26-22 Farid Khan.png')).toBe('j'); expect(who('asha  rao.jpg')).toBe('a');
  expect(who('26-13 Ravi Shah.png')).toBeUndefined(); expect(who('IMG-2034.jpg')).toBeUndefined(); expect(who('photo.png')).toBeUndefined();
  expect(ownerOf('Asha Rao.png', [...staff, { id: 'z', name: 'asha rao' }])).toBeNull();
});

it('saves the matched photos only, and leaves a photo already there alone', async () => {
  choose(png('26-13 Asha Rao.png'), png('26-15 Ravi Shah.png'), png('somebody.png'), png('notes.pdf', 'application/pdf'));
  fireEvent.click(await screen.findByRole('button', { name: 'Save photos (1)' }));
  await waitFor(() => expect(m.saved).toHaveBeenCalled());
  expect(m.update.mock.calls).toEqual([['a', { personal: { idPhotoUrl: 'https://files.test/new.png' }, recordVersion: 4 }]]);
  expect(screen.getByText(/Already has a photo/)).toBeTruthy(); expect(screen.getByText('Saved')).toBeTruthy(); expect(screen.getByText(/up to 15 MB/)).toBeTruthy();
});

it('lets HR choose the person, stops two photos for one, and says what failed', async () => {
  choose(png('26-13 Asha Rao.png'), png('somebody.png'));
  const pick = await screen.findByLabelText('Person for somebody.png');
  fireEvent.change(pick, { target: { value: 'a' } }); expect(screen.getByRole('alert').textContent).toMatch(/Asha Rao has two photos/); expect(screen.getByRole('button', { name: /Save photos/ }).disabled).toBe(true);
  fireEvent.change(pick, { target: { value: 'j' } }); m.update.mockRejectedValueOnce(new Error('x'));
  fireEvent.click(screen.getByRole('button', { name: 'Save photos (2)' }));
  await screen.findByText('Not saved. Try again.'); expect(screen.getByRole('button', { name: 'Save photos (1)' })).toBeTruthy();
});

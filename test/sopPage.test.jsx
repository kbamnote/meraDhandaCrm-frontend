import { it, expect, vi, afterEach } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen, STAFF } from './renderScreen';
import SopPage from '../src/pages/SopPage';
import { sopApi } from '../src/services/api';

const documents = [
  { id: 'MPW-SOP-016', title: 'Common Employee SOP v1.1', kind: 'common', variants: [
    { languageCode: 'hinglish', language: 'Hinglish', pages: 5, fileName: 'common-hi.pdf', available: true },
    { languageCode: 'mr', language: 'Marathi', pages: 5, fileName: 'common-mr.pdf', available: true },
  ] },
  { id: 'MPW-SOP-005', title: 'Graphic Designers', kind: 'role', variants: [
    { languageCode: 'hinglish', language: 'Hinglish', pages: 7, fileName: 'design-hi.pdf', available: true },
    { languageCode: 'mr', language: 'Marathi', pages: 7, fileName: 'design-mr.pdf', available: true },
  ] },
];

afterEach(() => vi.restoreAllMocks());

it('shows the assigned document and opens the selected language inside the CRM', async () => {
  vi.spyOn(sopApi, 'list').mockResolvedValue({ documents, designation: 'Designer', department: 'Design' });
  const pdf = vi.spyOn(sopApi, 'pdf').mockResolvedValue(new Blob(['PDF'], { type: 'application/pdf' }));
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:private-sop'), revokeObjectURL: vi.fn() }));
  renderScreen(SopPage, { auth: STAFF });
  await screen.findByText('Graphic Designers');
  expect(screen.getByText('Common Employee SOP v1.1')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Import SOP folder' })).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: 'SOP language' }), { target: { value: 'mr' } });
  fireEvent.click(within(screen.getByText('Graphic Designers').closest('article')).getByRole('button', { name: 'Open SOP' }));
  await waitFor(() => expect(pdf).toHaveBeenCalledWith('MPW-SOP-005', 'mr'));
  const viewer = await screen.findByTitle('Graphic Designers PDF');
  expect(viewer.getAttribute('src')).toBe('blob:private-sop');
  expect(screen.getByRole('link', { name: 'Download PDF' }).getAttribute('download')).toBe('design-mr.pdf');
  fireEvent.click(screen.getByRole('button', { name: 'Close SOP' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('imports the matching PDFs from the supplied folder and skips unrelated files', async () => {
  const list = vi.spyOn(sopApi, 'list').mockResolvedValue({ documents: documents.map((doc) => ({ ...doc, canUpload: true })) });
  const upload = vi.spyOn(sopApi, 'upload').mockResolvedValue({ available: true });
  renderScreen(SopPage);
  await screen.findByRole('button', { name: 'Import SOP folder' });
  fireEvent.change(screen.getByLabelText('SOP folder'), { target: { files: [
    new File(['pdf'], 'common-hi.pdf', { type: 'application/pdf' }),
    new File(['pdf'], 'design-mr.pdf', { type: 'application/pdf' }),
    new File(['index'], '00_IT_Upload_Index.csv', { type: 'text/csv' }),
  ] } });
  await screen.findByText('2 of 2 matched PDFs uploaded.');
  expect(upload).toHaveBeenCalledTimes(2);
  expect(upload).toHaveBeenCalledWith('MPW-SOP-016', 'hinglish', expect.any(File));
  expect(upload).toHaveBeenCalledWith('MPW-SOP-005', 'mr', expect.any(File));
  expect(list).toHaveBeenCalledTimes(2);
});

it('shows upload status and downloads an available document directly from its card', async () => {
  const pending = { ...documents[1], variants: documents[1].variants.map(variant => ({ ...variant, available: false })) };
  vi.spyOn(sopApi, 'list').mockResolvedValue({ documents: [documents[0], pending] });
  const pdf = vi.spyOn(sopApi, 'pdf').mockResolvedValue(new Blob(['PDF'], { type: 'application/pdf' }));
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:private-sop'), revokeObjectURL: vi.fn() }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    expect(this.download).toBe('common-hi.pdf');
  });
  renderScreen(SopPage, { auth: STAFF });
  await screen.findByText('Graphic Designers');
  fireEvent.change(screen.getByRole('combobox', { name: 'SOP language' }), { target: { value: 'hinglish' } });
  expect(screen.getByLabelText('Documents available').value).toBe(1);
  expect(screen.getByRole('button', { name: 'Awaiting upload' }).disabled).toBe(true);
  fireEvent.click(within(screen.getByText('Common Employee SOP v1.1').closest('article')).getByRole('button', { name: 'Download' }));
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  expect(pdf).toHaveBeenCalledWith('MPW-SOP-016', 'hinglish');
  expect(screen.queryByRole('dialog')).toBeNull();
});

const ruleBook = (available) => ({ id: 'MPW-RULE-BOOK', title: 'Company Rule Book', kind: 'common', ownFile: true, variants: [
  { languageCode: 'en', language: 'English', fileName: 'rules-en.pdf', available },
  { languageCode: 'hinglish', language: 'Hinglish', fileName: 'rules-hi.pdf', available: false },
] });

it('lets an admin upload the Rule Book from its own card under any file name', async () => {
  vi.spyOn(sopApi, 'list').mockResolvedValue({ documents: [{ ...ruleBook(false), canUpload: true }] });
  const upload = vi.spyOn(sopApi, 'upload').mockResolvedValue({ available: true });
  renderScreen(SopPage);
  await screen.findByText('Company Rule Book');
  fireEvent.change(screen.getByRole('combobox', { name: 'SOP language' }), { target: { value: 'en' } });
  fireEvent.change(screen.getByLabelText('Company Rule Book PDF'), { target: { files: [new File(['pdf'], 'our rules.pdf', { type: 'application/pdf' })] } });
  await screen.findByText('Company Rule Book uploaded.');
  expect(upload).toHaveBeenCalledWith('MPW-RULE-BOOK', 'en', expect.any(File));
});

it('opens the Rule Book in the language it exists in, and offers staff no upload', async () => {
  vi.spyOn(sopApi, 'list').mockResolvedValue({ documents: [ruleBook(true)] });
  const pdf = vi.spyOn(sopApi, 'pdf').mockResolvedValue(new Blob(['PDF'], { type: 'application/pdf' }));
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:rules'), revokeObjectURL: vi.fn() }));
  renderScreen(SopPage, { auth: STAFF });
  await screen.findByText('Company Rule Book');
  fireEvent.change(screen.getByRole('combobox', { name: 'SOP language' }), { target: { value: 'hinglish' } });
  expect(screen.queryByLabelText('Company Rule Book PDF')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  await waitFor(() => expect(pdf).toHaveBeenCalledWith('MPW-RULE-BOOK', 'en'));
});

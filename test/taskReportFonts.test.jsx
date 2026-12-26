import { expect, it, vi } from 'vitest';
import { prepareTaskReportDocument } from '../src/components/tasks/taskReportFonts';
it('renders mixed Hindi/Marathi and English task evidence without changing the default font', async () => {
  const { createRequire } = await import('node:module'); const require = createRequire(import.meta.url);
  const pdf = require('pdfmake/build/pdfmake'); pdf.vfs = require('pdfmake/build/vfs_fonts');
  const { readFile, writeFile } = await import('node:fs/promises');
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async path => {
    const bytes = await readFile(`public${path}`); return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  });
  try {
    const definition = { defaultStyle: { font: 'Roboto' }, content: [{ text: 'Employee daily report / कर्मचारी दैनिक रिपोर्ट', bold: true }, { table: { widths: ['*', '*'], body: [['Task / काम', 'Status / स्थिति'], ['ग्राहक की मंजूरी प्राप्त करें', 'Pending / प्रलंबित']] } }, { text: 'Remarks: ग्राहक से बात की गई। Follow-up tomorrow.' }] };
    const ready = await prepareTaskReportDocument(pdf, definition);
    expect(ready.defaultStyle.font).toBe('Roboto');
    expect(ready.content[0].text.some(run => run.font === 'TaskDevanagari')).toBe(true);
    expect(ready.content[0].text.some(run => !run.font && run.text.includes('Employee'))).toBe(true);
    expect(pdf.fonts.Roboto.normal).toBe('Roboto-Regular.ttf');
    const buffer = await new Promise(resolve => pdf.createPdf(ready, undefined, pdf.fonts, pdf.vfs).getBuffer(resolve));
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
    if (process.env.FEATURE_REPORT_QA_PDF) await writeFile(`${process.env.FEATURE_REPORT_QA_PDF}-hindi.pdf`, buffer);
  } finally { request.mockRestore(); }
}, 15000);

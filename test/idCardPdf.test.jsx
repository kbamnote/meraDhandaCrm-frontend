import fs from 'node:fs';
import { expect, it, vi } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { cardDetails, idCardPdf } from '../src/components/employee/idCardArt';

const data = { person: { id: 'u1', name: 'Asha Rao', designation: 'Designer', employeeId: 'MRPW 19226-16' }, personal: { bloodGroup: 'B+' } };

it('makes a two-page PDF at the size of the card', async () => {
  vi.stubGlobal('fetch', async (url) => ({ ok: true, arrayBuffer: async () => Uint8Array.from(fs.readFileSync(`public${url}`)) }));
  const pdf = await PDFDocument.load(await idCardPdf(cardDetails(data, 2026)));
  expect(pdf.getPageCount()).toBe(2);
  expect(pdf.getPage(0).getWidth() * 25.4 / 72).toBeCloseTo(56, 1); expect(pdf.getPage(1).getHeight() * 25.4 / 72).toBeCloseTo(88, 1);
  // The back must show the back's artwork, not the front's.
  const boxes = pdf.context.enumerateIndirectObjects().map(([, o]) => o).filter((o) => o instanceof PDFRawStream && o.dict.get(PDFName.of('Matrix'))).map((o) => String(o.dict.get(PDFName.of('BBox'))));
  expect(boxes.filter((b) => b.startsWith('[ 167.5 '))).toHaveLength(1);
  expect(boxes.filter((b) => b.startsWith('[ 0 0.25 '))).toHaveLength(2);
  vi.unstubAllGlobals();
}, 20000);

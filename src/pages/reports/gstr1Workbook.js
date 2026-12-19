const round = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const sum = (rows, column) => round(rows.reduce((total, row) => total + (Number(row[column]) || 0), 0));
const shortDate = (date) => date ? date.split('-').reverse().join('/') : '';
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const returnDate = (date) => date ? `${date.slice(8, 10)}-${months[Number(date.slice(5, 7)) - 1]}-${date.slice(0, 4)}` : '';
const pos = (doc) => doc.stateCode && doc.stateName ? `${doc.stateCode}-${doc.stateName}` : '';
const active = (docs = []) => docs.filter((doc) => !doc.cancelled);
const distinct = (rows, key) => new Set(rows.map((row) => row[key]).filter(Boolean)).size;

function appendSheet(XLSX, workbook, name, rows, widths) {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = widths.map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(workbook, sheet, name);
}

// The supplied workbook places the summary headings on row 2, values on row 3,
// and the offline-tool column headings on row 4, including for empty sections.
function table(XLSX, workbook, name, title, headers, rows, summary, widths) {
  const labels = Array(headers.length).fill('');
  const values = Array(headers.length).fill('');
  summary.forEach(([index, label, value]) => { labels[index] = label; values[index] = value; });
  appendSheet(XLSX, workbook, name, [[title], labels, values, headers, ...rows], widths || headers.map((header) => Math.max(12, header.length + 2)));
}

function largeConsumer(doc, original = false) {
  const date = original ? doc.originalDate || doc.date : doc.date;
  const value = original ? doc.originalValue : doc.value;
  const threshold = date < '2024-08-01' ? 250000 : 100000;
  return doc.interState && Number(value) > threshold;
}

function registerSection(docs, title, noteType) {
  const hasNotes = Boolean(noteType);
  const first = ['GSTIN', 'Customer Name', 'Place of supply', '', 'Invoice Details', '', '', ...(hasNotes ? [''] : []), 'Total Tax%', 'Taxable Value', 'Amount of Tax'];
  const second = [' ', ' ', 'State Code', 'State Name', 'Invoice Number', 'Invoice Date', 'Invoice value', ...(hasNotes ? ['Invoice Type'] : []), '', '', 'Central Tax Amount', 'State/UT Tax Amount', 'Integrated Tax Amount', 'Cess Amt.', 'Total Tax Amt.'];
  const rows = docs.flatMap((doc) => doc.taxLines.map((tax, index) => [
    ...(index === 0 ? [doc.gstin, doc.partyName, doc.stateCode ? Number(doc.stateCode) : '', doc.stateName, doc.invoiceNo, shortDate(doc.date), doc.value] : Array(7).fill('')),
    ...(hasNotes ? [noteType] : []), tax.rate, tax.taxable, tax.cgst, tax.sgst, tax.igst, 0, tax.total,
  ]));
  const offset = hasNotes ? 1 : 0;
  const total = Array(second.length).fill('');
  total[0] = 'Total';
  total[6] = round(docs.reduce((value, doc) => value + doc.value, 0));
  for (let index = 8 + offset; index < second.length; index++) total[index] = sum(rows, index);
  return [[title], first, second, ...rows, [], total];
}

const units = { PCS: 'PCS-PIECES', PC: 'PCS-PIECES', PIECES: 'PCS-PIECES', NOS: 'NOS-NUMBERS',
  SQFT: 'SQF-SQUARE FEET', SQF: 'SQF-SQUARE FEET', SQM: 'SQM-SQUARE METERS', MTR: 'MTR-METERS', KGS: 'KGS-KILOGRAMS', KG: 'KGS-KILOGRAMS' };
function hsnRows(documents) {
  const groups = new Map();
  for (const { doc, sign } of documents) {
    for (const item of doc.items) {
      if (!item.hsn) continue;
      const hsn = String(item.hsn);
      const unit = units[String(item.unit).toUpperCase()] || item.unit || '';
      const key = JSON.stringify([hsn, unit, item.rate]);
      const row = groups.get(key) || [hsn, item.description, unit, 0, 0, item.rate, 0, 0, 0, 0, 0];
      [[3, item.qty], [4, item.value], [6, item.taxable], [7, item.igst], [8, item.cgst], [9, item.sgst]].forEach(([index, value]) => {
        row[index] = round(row[index] + sign * (Number(value) || 0));
      });
      groups.set(key, row);
    }
  }
  return [...groups.values()].sort((a, b) => a[0].localeCompare(b[0]) || a[5] - b[5]);
}

function issuedRows(groups) {
  const rows = [];
  for (const [label, docs] of groups) {
    const series = new Map();
    for (const doc of docs) {
      const number = String(doc.invoiceNo || '');
      const prefix = number.match(/^(.*?)(\d+)$/)?.[1] ?? number;
      if (!series.has(prefix)) series.set(prefix, []);
      series.get(prefix).push(doc);
    }
    for (const entries of series.values()) {
      const numbers = entries.map((doc) => String(doc.invoiceNo || '')).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      rows.push([label, numbers[0], numbers.at(-1), entries.length, entries.filter((doc) => doc.cancelled).length]);
    }
  }
  return rows;
}

export function buildGstr1Workbook(XLSX, data) {
  const workbook = XLSX.utils.book_new();
  const sales = active(data.sales);
  const credits = active(data.credits);
  const debits = active(data.debits);
  const notes = [...credits.map((doc) => ({ doc, type: 'C', sign: -1 })), ...debits.map((doc) => ({ doc, type: 'D', sign: 1 }))];
  const all = [...sales.map((doc) => ({ doc, sign: 1 })), ...notes];
  const details = [[data.company.name], [data.company.phone ? `Phone No: ${data.company.phone}` : ''], [], [], ['GSTR-1'], [`Dated: ${shortDate(data.from)}-${shortDate(data.to)}`]];
  if (all.some(({ doc }) => doc.items.some((item) => !item.hsn))) details.push(['Review missing HSN codes before using the HSN summaries.']);
  if (notes.some(({ doc }) => !doc.gstin && doc.originalValue == null)) details.push(['Review unregistered credit/debit notes with missing original invoices; their B2C classification is pending.']);
  if (all.some(({ doc }) => doc.taxLines.length && !doc.items.some((item) => item.hsn))) details.push(['Some documents have no HSN detail. Review before reconciling the HSN sections.']);
  if (all.some(({ doc }) => !pos(doc))) details.push(['Review documents with an incomplete place of supply.']);
  details.push(['Review nil-rated, exempt and non-GST supplies separately; the CRM has no separate return classification for these.']);
  while (details.length < 12) details.push([]);
  details.push(...registerSection(sales, 'Sales'), [], [], [], [], ...registerSection(credits, 'Sales Return', 'Credit Note'),
    [], [], [], [], ...registerSection(debits, 'Debit Note', 'Debit Note'));
  appendSheet(XLSX, workbook, 'gstr1', details, [31, 32, 13, 10, 18, 15, 13, 14, 12, 16, 18, 18, 18, 12, 12]);

  const registered = sales.filter((doc) => doc.gstin);
  const large = sales.filter((doc) => !doc.gstin && largeConsumer(doc));
  const small = sales.filter((doc) => !doc.gstin && !largeConsumer(doc));
  const taxableSum = (docs) => round(docs.reduce((amount, doc) => amount + doc.taxLines.reduce((total, line) => total + line.taxable, 0), 0));
  const valueSum = (docs) => round(docs.reduce((amount, doc) => amount + doc.value, 0));
  const b2b = registered.flatMap((doc) => doc.taxLines.map((tax) => [doc.gstin, doc.partyName, doc.invoiceNo, returnDate(doc.date), doc.value,
    pos(doc), doc.reverseCharge ? 'Y' : 'N', '', 'Regular B2B', '', tax.rate, tax.taxable, 0]));
  table(XLSX, workbook, 'b2b', 'Summary For B2B', ['GSTIN/UIN of Recipient', 'Receiver Name', 'Invoice Number', 'Invoice date', 'Invoice Value', 'Place Of Supply', 'Reverse Charge', 'Applicable % of Tax Rate', 'Invoice Type', 'E-Commerce GSTIN', 'Rate', 'Taxable Value', 'Cess Amount'], b2b,
    [[0, 'No. of Recipients', distinct(registered, 'gstin')], [2, 'No. of Invoices', registered.length], [4, 'Total Invoice Value', valueSum(registered)], [11, 'Total Taxable', taxableSum(registered)], [12, 'Total Cess', 0]], [22, 32, 18, 15, 16, 19, 15, 24, 16, 19, 8, 14, 13]);

  const b2cl = large.flatMap((doc) => doc.taxLines.map((tax) => [doc.invoiceNo, returnDate(doc.date), doc.value, pos(doc), '', tax.rate, tax.taxable, 0, '']));
  table(XLSX, workbook, 'b2cl', 'Summary For B2CL', ['Invoice Number', 'Invoice date', 'Invoice Value', 'Place Of Supply', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount', 'E-Commerce GSTIN'], b2cl,
    [[0, 'No. of Invoices', large.length], [2, 'Total Invoice Value', valueSum(large)], [6, 'Total Taxable Value', taxableSum(large)], [7, 'Total Cess', 0]]);

  const smallGroups = new Map();
  for (const { doc, sign } of [...small.map((doc) => ({ doc, sign: 1 })), ...notes.filter(({ doc }) => !doc.gstin && doc.originalValue != null && !largeConsumer(doc, true))]) {
    for (const tax of doc.taxLines) {
      const key = JSON.stringify([pos(doc), tax.rate]);
      const row = smallGroups.get(key) || ['OE', pos(doc), '', tax.rate, 0, 0, ''];
      row[4] = round(row[4] + sign * tax.taxable);
      smallGroups.set(key, row);
    }
  }
  const b2cs = [...smallGroups.values()];
  table(XLSX, workbook, 'b2cs', 'Summary For B2CS', ['Type', 'Place Of Supply', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount', 'E-Commerce GSTIN'], b2cs,
    [[4, 'Total Taxable Value', sum(b2cs, 4)], [5, 'Total Cess', 0]]);

  const registeredNotes = notes.filter(({ doc }) => doc.gstin);
  const unregisteredNotes = notes.filter(({ doc }) => !doc.gstin && largeConsumer(doc, true));
  const cdnr = registeredNotes.flatMap(({ doc, type }) => doc.taxLines.map((tax) => [doc.gstin, doc.partyName, doc.invoiceNo, returnDate(doc.date), type, pos(doc),
    doc.reverseCharge ? 'Y' : 'N', 'Regular B2B', doc.value, '', tax.rate, tax.taxable, 0]));
  table(XLSX, workbook, 'cdnr', 'Summary For CDNR', ['GSTIN/UIN of Recipient', 'Receiver Name', 'Note Number', 'Note Date', 'Note Type', 'Place Of Supply', 'Reverse Charge', 'Note Supply Type', 'Note Value', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount'], cdnr,
    [[0, 'No. of Recipients', distinct(registeredNotes.map(({ doc }) => doc), 'gstin')], [1, 'No. of Notes', registeredNotes.length], [7, 'Total Note Value', valueSum(registeredNotes.map(({ doc }) => doc))], [10, 'Total Taxable Value', sum(cdnr, 11)], [11, 'Total Cess', 0]]);
  const cdnur = unregisteredNotes.flatMap(({ doc, type }) => doc.taxLines.map((tax) => ['B2CL', doc.invoiceNo, returnDate(doc.date), type, pos(doc), doc.value, '', tax.rate, tax.taxable, 0]));
  table(XLSX, workbook, 'cdnur', 'Summary For CDNUR', ['UR Type', 'Note Number', 'Note Date', 'Note Type', 'Place Of Supply', 'Note Value', 'Applicable % of Tax Rate', 'Rate', 'Taxable Value', 'Cess Amount'], cdnur,
    [[1, 'No. of Notes/Vouchers', unregisteredNotes.length], [5, 'Total Note Value', valueSum(unregisteredNotes.map(({ doc }) => doc))], [8, 'Total Taxable Value', sum(cdnur, 8)], [9, 'Total Cess', 0]]);

  const exempt = ['Inter-State supplies to registered persons', 'Intra-State supplies to registered persons', 'Inter-State supplies to unregistered persons', 'Intra-State supplies to unregistered persons'].map((description) => [description, 0, 0, 0]);
  table(XLSX, workbook, 'exemp', 'Summary For Nil rated, exempted and non GST outward supplies (8)', ['Description', 'Nil Rated Supplies', 'Exempted(other than nil rated/non GST supply)', 'Non-GST Supplies'], exempt,
    [[1, 'Total Nil Rated Supplies', 0], [2, 'Total Exempted Supplies', 0], [3, 'Total Non-GST Supplies', 0]], [51, 20, 44, 22]);

  const hsnHeaders = ['HSN', 'Description', 'UQC', 'Total Quantity', 'Total Value', 'Rate', 'Taxable Value', 'Integrated Tax Amount', 'Central Tax Amount', 'State/UT Tax Amount', 'Cess Amount'];
  for (const [name, isRegistered] of [['hsn(b2b)', true], ['hsn(b2c)', false]]) {
    const rows = hsnRows(all.filter(({ doc }) => Boolean(doc.gstin) === isRegistered));
    table(XLSX, workbook, name, 'Summary For HSN(12)', hsnHeaders, rows,
      [[0, 'No. of HSN', distinct(rows, 0)], [4, 'Total Value', sum(rows, 4)], [6, 'Total Taxable Value', sum(rows, 6)], [7, 'Total Integrated Tax', sum(rows, 7)], [8, 'Total Central Tax', sum(rows, 8)], [9, 'Total State/UT Tax', sum(rows, 9)], [10, 'Total Cess', 0]], [18, 59, 19, 14, 14, 8, 16, 22, 20, 22, 14]);
  }
  const docs = issuedRows([['Invoices for outward supply', data.sales || []], ['Credit Note', data.credits || []], ['Debit Note', data.debits || []]]);
  table(XLSX, workbook, 'docs', 'Summary of documents issued during the tax period (13)', ['Nature of Document', 'Sr. No. From', 'Sr. No. To', 'Total Number', 'Cancelled'], docs,
    [[3, 'Total Number', sum(docs, 3)], [4, 'Total Cancelled', sum(docs, 4)]], [42, 18, 18, 15, 16]);
  return workbook;
}

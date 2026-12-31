import { createPortal } from 'react-dom';
import Icon from './Icon';
import { amountInWords } from './amountInWords';
import './payrollWorkflow.css';
import { showToast } from './toast';
import { prepareTaskReportDocument } from '../tasks/taskReportFonts';
export const salaryMoney = value => '₹' + Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/**
 * A slip saved before the salary workflow, laid out as a slip of today: the
 * same amounts, never worked out again. What was not kept at the time stays
 * blank, because a zero would be a statement about somebody's pay.
 */
export function slipView(record, period) {
  if (!record || record.workflowVersion === 2 || record.status === 'preview' || record.historical) return record;
  const base = Number(record.gross || record.base || 0);
  return {
    ...record,
    historical: true,
    base, gross: base,
    month: record.month || period?.month,
    from: record.from || period?.from, to: record.to || period?.to,
    calculationDays: record.workingDays || 26,
    paidEligibleDays: record.present,
    unpaidDays: record.absent,
    totalDeductions: Number(record.deduction || 0) + Number(record.advanceDeduction || 0),
  };
}
export function slipLines(record) {
  if (record.historical) return { earnings: [['Monthly Salary', record.base]], deductions: [['Unpaid Leave / Absence Deduction', record.deduction], ['Advance Recovery', record.advanceDeduction]], employer: [] };
  return {
    earnings: [['Monthly Salary', record.base], ['Extra Day Payment', record.extraDayPay], ...(record.otherIncome === undefined ? [['Incentive / Other Income', record.incentive]] : [['Incentive', record.incentive], ['Other Income', record.otherIncome]]), ...(record.components || []).filter(item => item.kind === 'earning').map(item => [item.label, item.amount])],
    deductions: [['Unpaid Leave / Absence Deduction', record.deduction], ['Late Minutes Deduction', record.lateDeduction], ['Advance Recovery', record.advanceDeduction], ['Other Deductions', record.otherDeduction], ...(record.components || []).filter(item => item.kind === 'deduction').map(item => [item.label, item.amount])],
    employer: (record.components || []).filter(item => item.kind === 'employer').map(item => [item.label, item.amount]),
  };
}
const day = value => value ? new Date(value + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
const rate = value => value == null ? '—' : salaryMoney(value);
const covers = record => {
  if (record.from && record.to) return `${day(record.from)} – ${day(record.to)}`;
  return record.month ? new Date(`${record.month}-15T12:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : '—';
};
const standing = record => record.historical ? 'Salary slip' : record.status === 'released' ? 'Released' : 'DRAFT / NOT RELEASED';
const summary = record => record.historical ? [['Salary calculation days', record.calculationDays], ['Days present', record.paidEligibleDays], ['Unpaid days', record.unpaidDays]] : [['Salary calculation days', record.calculationDays], ['Paid eligible days', record.paidEligibleDays], ['Unpaid days', record.unpaidDays], ['Extra paid days', record.extraPaidDays], ['Late minutes', record.lateMinutes], ['Daily working hours', record.dailyHours]];
const info = record => [['Employee name', record.name], ['Employee ID', record.employeeId], ['Designation', record.designation], ['Date of joining', day(record.joiningDate)], ['Payment date', record.payment?.date ? day(record.payment.date) : 'Not recorded'], ['Payment mode', record.payment?.mode || 'Not recorded'], ['Transaction reference', record.payment?.reference || '—']];
/** A list of [label, amount] split into the two sides of the slip, one row each. */
const pairUp = (left, right) => Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [left[i], right[i]]);
const slipName = record => `Salary_${String(record.employeeId || record.userId).replace(/[^a-z0-9-]/gi, '_')}_${record.month}`;

/**
 * The slip on paper: one design, for the download and for the printer, that
 * always fits one A4 page. Earnings and deductions stand side by side, so every
 * allowance and provision switched on at once still leaves room to sign.
 */
export function slipDocument(record, companyName) {
  const NAVY = '#19394e', GREY = '#626a71', PALE = '#edf3f7';
  const lines = slipLines(record);
  // A bank reference is one long word; broken up, it stays in its own column.
  const wrap = value => String(value ?? '—').replace(/\S{18}(?=\S)/g, '$&\n') || '—';
  const fact = ([label, value]) => ({ stack: [{ text: label, fontSize: 7.5, color: GREY }, { text: wrap(value), bold: true, margin: [0, 1, 0, 0] }], margin: [0, 3, 0, 3] });
  const grid = (items, across) => {
    const rows = [];
    for (let i = 0; i < items.length; i += across) rows.push(Array.from({ length: across }, (_, j) => (items[i + j] ? fact(items[i + j]) : '')));
    return { table: { widths: Array(across).fill(120), body: rows }, layout: 'noBorders' };
  };
  const amount = (value, more = {}) => ({ text: salaryMoney(value), alignment: 'right', ...more });
  const head = text => ({ text, bold: true, fillColor: PALE });
  const money = [
    [head('EARNINGS'), { ...head('AMOUNT'), alignment: 'right' }, head('DEDUCTIONS'), { ...head('AMOUNT'), alignment: 'right' }],
    ...pairUp(lines.earnings, lines.deductions).map(sides => sides.flatMap(row => (row ? [row[0], amount(row[1])] : ['', '']))),
    [{ text: 'Gross Earnings', bold: true }, amount(record.gross, { bold: true }), { text: 'Total Deductions', bold: true }, amount(record.totalDeductions, { bold: true })],
  ];
  return { pageSize: 'A4', pageMargins: [36, 32, 36, 32], defaultStyle: { fontSize: 9.5, color: NAVY },
    info: { title: slipName(record) },
    content: [
      { columns: [
        { width: '*', stack: [{ text: record.company?.name || companyName || 'Company', bold: true, fontSize: 17 }, { text: record.company?.address || '', color: GREY, fontSize: 8.5, margin: [0, 3, 0, 0] }] },
        { width: 200, alignment: 'right', stack: [{ text: 'SALARY SLIP', bold: true, fontSize: 13 }, { text: covers(record), margin: [0, 3, 0, 0] }, { text: standing(record), color: record.status === 'released' ? '#1b7a43' : '#8a5a00', fontSize: 8.5, margin: [0, 2, 0, 0] }] },
      ], columnGap: 16 },
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 1.5, lineColor: NAVY }], margin: [0, 10, 0, 8] },
      grid(info(record), 4),
      { text: 'ATTENDANCE SUMMARY', bold: true, margin: [0, 10, 0, 2] },
      { table: { widths: ['*'], body: [[{ stack: [grid([...summary(record), ...(record.historical ? [] : [['Per day', rate(record.perDay)], ['Per hour', rate(record.perHour)]])], 4)], fillColor: PALE, margin: [6, 3, 6, 3] }]] }, layout: 'noBorders' },
      { table: { headerRows: 1, widths: ['*', 72, '*', 72], body: money }, margin: [0, 14, 0, 0],
        layout: { hLineWidth: () => 0.5, vLineWidth: i => (i === 2 ? 0.5 : 0), hLineColor: () => '#cfd8de', vLineColor: () => '#cfd8de', paddingTop: () => 5, paddingBottom: () => 5 } },
      { table: { widths: ['*', 150], body: [[{ stack: [{ text: 'NET SALARY PAYABLE', bold: true, fontSize: 11 }, { text: amountInWords(record.net), fontSize: 8, margin: [0, 3, 0, 0] }], color: '#fff', fillColor: NAVY, margin: [8, 8] }, { text: salaryMoney(record.net), bold: true, fontSize: 16, alignment: 'right', color: '#fff', fillColor: NAVY, margin: [8, 11] }]] }, layout: 'noBorders', margin: [0, 14, 0, 0] },
      ...(lines.employer.length ? [{ text: ['Paid by the employer, not deducted from salary: ', lines.employer.map(([label, value]) => `${label} ${salaryMoney(value)}`).join('  ·  ')], fontSize: 8, color: GREY, margin: [0, 10, 0, 0] }] : []),
      { columns: [{ text: 'Employee signature' }, { text: 'Authorized signatory', alignment: 'right' }], color: GREY, margin: [0, 48, 0, 0] },
    ] };
}
async function slipPdf(record, companyName) {
  const { loadPdfMake } = await import('./pdfMakeLoader');
  const pdf = await loadPdfMake();
  const definition = await prepareTaskReportDocument(pdf, slipDocument(record, companyName));
  return pdf.createPdf(definition, undefined, pdf.fonts, pdf.vfs);
}
export async function downloadPayrollSlip(record, companyName) {
  (await slipPdf(record, companyName)).download(`${slipName(record)}.pdf`);
}
/** Prints the same page that is downloaded. The window has to open on the click itself. */
export async function printPayrollSlip(record, companyName) {
  const page = window.open('', '_blank', 'width=850,height=750');
  if (!page) { showToast('Allow the print window and try again.', 'error'); return; }
  try { (await slipPdf(record, companyName)).print({}, page); } catch { page.close(); showToast('The slip could not be prepared. Please retry.', 'error'); }
}
export function PayrollSlipSheet({ record, companyName }) {
  const lines = slipLines(record);
  const facts = [...summary(record), ...(record.historical ? [] : [['Salary per day', rate(record.perDay)], ['Salary per hour', rate(record.perHour)], ['Salary per minute', rate(record.perMinute)]])];
  return <article className="payroll-slip-sheet">
    <header><div><h2>{record.company?.name || companyName || 'Company'}</h2><p>{record.company?.address || ''}</p></div>
      <div><h3>Salary slip</h3><p>{covers(record)}</p>{!record.historical && <span className="badge">{record.unsaved ? 'PREVIEW · NOT SAVED YET' : record.status === 'released' ? 'Released' : `${record.status || 'Preview'} · NOT RELEASED`}</span>}</div></header>
    <div className="payroll-person-grid">{info(record).map(([label, value]) => <div key={label}><span>{label}</span><b>{value || '—'}</b></div>)}</div>
    <section className="payroll-attendance"><h3>Attendance summary</h3><div>{facts.map(([label, value]) => <div key={label}><span>{label}</span><b>{value ?? '—'}</b></div>)}</div></section>
    <div className="payroll-sides">{[["EARNINGS", lines.earnings, 'Gross Earnings', record.gross], ['DEDUCTIONS', lines.deductions, 'Total Deductions', record.totalDeductions]].map(([heading, entries, totalLabel, total]) => <table className="crm-table" key={heading}><thead><tr><th>{heading}</th><th>AMOUNT</th></tr></thead><tbody>{entries.map(([label, value]) => <tr key={label}><td>{label}</td><td>{salaryMoney(value)}</td></tr>)}</tbody><tfoot><tr><td><b>{totalLabel}</b></td><td><b>{salaryMoney(total)}</b></td></tr></tfoot></table>)}</div>
    <div className="payroll-net"><div><b>NET SALARY PAYABLE</b><span>{amountInWords(record.net)}</span></div><strong>{salaryMoney(record.net)}</strong></div>
    {!!lines.employer.length && <section><h4>Paid by the employer, not deducted from salary</h4>{lines.employer.map(([label, amount]) => <p key={label}>{label}: {salaryMoney(amount)}</p>)}</section>}
    <footer>Employee signature <span>Authorized signatory</span></footer>
  </article>;
}
/** `preview` is the slip as it would be with a correction still being typed: shown, but never printed. */
export function PayrollSlipModal({ record, preview, companyName, onClose, children }) {
  const wait = preview ? { disabled: true, title: 'Save or cancel the correction first' } : {};
  return createPortal(<div className="payroll-modal" role="dialog" aria-modal="true" aria-label="Staff Salary Slip"><div className="payroll-modal-inner"><div className="payroll-slip-toolbar"><h3><Icon name="FileText" size={18} /> Staff Salary Slip</h3><button className="btn btn-outline" {...wait} onClick={() => printPayrollSlip(record, companyName)}><Icon name="Printer" size={16} /> Print</button><button className="btn btn-outline" {...wait} onClick={() => downloadPayrollSlip(record, companyName).catch(() => showToast('PDF could not be created. Please retry.', 'error'))}><Icon name="Download" size={16} /> Download PDF</button><button className="btn btn-ghost" aria-label="Close salary slip" onClick={onClose}><Icon name="X" size={18} /></button></div>{children}<PayrollSlipSheet record={preview || record} companyName={companyName} /></div></div>, document.body);
}

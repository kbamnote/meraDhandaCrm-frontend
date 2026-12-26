import { createPortal } from 'react-dom';
import Icon from './Icon';
import { amountInWords } from './amountInWords';
import './payrollWorkflow.css';
import { showToast } from './toast';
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
    earnings: [['Monthly Salary', record.base], ['Extra Day Payment', record.extraDayPay], ['Incentive / Other Income', record.incentive], ...(record.components || []).filter(item => item.kind === 'earning').map(item => [item.label, item.amount])],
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
export function printPayrollSlip(record, companyName) {
  const popup = window.open('', '_blank', 'width=850,height=750');
  if (!popup) { showToast('Allow the print window and try again.', 'error'); return; }
  const escape = value => String(value ?? '—').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lines = slipLines(record);
  const table = (title, entries, totalLabel, total) => `<h3>${escape(title)}</h3><table>${entries.map(([label, value]) => `<tr><td>${escape(label)}</td><td>${escape(salaryMoney(value))}</td></tr>`).join('')}${totalLabel ? `<tr><th>${escape(totalLabel)}</th><th>${escape(salaryMoney(total))}</th></tr>` : ''}</table>`;
  popup.document.write(`<!doctype html><html><head><title>Salary slip</title><style>@page{size:A4;margin:15mm}body{font:12px Arial;color:#19394e}header{text-align:center;border-bottom:2px solid #19394e;padding-bottom:15px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:20px 0}.attendance{background:#edf4f8;padding:15px}table{width:100%;border-collapse:collapse}td,th{padding:8px;border-bottom:1px solid #ddd;text-align:left}td:last-child,th:last-child{text-align:right}.net{background:#19394e;color:white;padding:16px;font-size:19px}footer{margin-top:40px}tr{break-inside:avoid}</style></head><body><header><h2>${escape(record.company?.name || companyName || 'Company')}</h2><p>${escape(record.company?.address || '')}</p><h3>SALARY SLIP / PAYSLIP</h3><p>${escape(covers(record))}</p><b>${standing(record)}</b></header><div class="grid">${info(record).map(([label, value]) => `<div>${escape(label)}<br><b>${escape(value)}</b></div>`).join('')}</div><section class="attendance"><h3>Attendance summary</h3><div class="grid">${summary(record).map(([label, value]) => `<div>${escape(label)}: <b>${escape(value)}</b></div>`).join('')}</div></section><p>Per day ${escape(salaryMoney(record.perDay))} · Per hour ${escape(salaryMoney(record.perHour))} · Per minute ${escape(salaryMoney(record.perMinute))}</p>${table('EARNINGS', lines.earnings, 'Gross earnings', record.gross)}${table('DEDUCTIONS', lines.deductions, 'Total deductions', record.totalDeductions)}<p class="net">NET SALARY PAYABLE: ${escape(salaryMoney(record.net))}</p><p>${escape(amountInWords(record.net))}</p>${lines.employer.length ? table('EMPLOYER PROVISIONS (separate from net salary)', lines.employer) : ''}<footer>Employee signature <span style="float:right">Authorized signatory</span></footer></body></html>`);
  popup.document.close(); popup.focus(); popup.print();
}
export async function downloadPayrollSlip(record, companyName) {
  const { loadPdfMake } = await import('./pdfMakeLoader');
  const pdf = await loadPdfMake(), lines = slipLines(record);
  const rows = (heading, entries, totalLabel, total, monetary = true) => ({ margin: [0, 10, 0, 4], table: { widths: ['*', 115], body: [[{ text: heading, bold: true, fillColor: '#edf3f7' }, { text: monetary ? 'AMOUNT' : 'VALUE', bold: true, alignment: 'right', fillColor: '#edf3f7' }], ...entries.map(([label, value]) => [label, { text: monetary ? salaryMoney(value) : String(value ?? '—'), alignment: 'right' }]), ...(totalLabel ? [[{ text: totalLabel, bold: true }, { text: salaryMoney(total), bold: true, alignment: 'right' }]] : [])] }, layout: 'lightHorizontalLines' });
  pdf.createPdf({ pageSize: 'A4', pageMargins: [38, 32, 38, 32], defaultStyle: { fontSize: 10, color: '#19394e' }, content: [
    { text: record.company?.name || companyName || 'Company', bold: true, fontSize: 19, alignment: 'center' },
    { text: record.company?.address || '', alignment: 'center', margin: [0, 6, 0, 6] },
    { text: 'SALARY SLIP / PAYSLIP', alignment: 'center', fontSize: 13, bold: true },
    { text: covers(record), alignment: 'center', margin: [0, 5, 0, 5] },
    { text: standing(record), color: '#8a5a00', alignment: 'center', margin: [0, 0, 0, 12] },
    { columns: [info(record).slice(0, 4), info(record).slice(4)].map(part => ({ stack: part.map(([label, value]) => ({ text: `${label}: ${value || '—'}`, margin: [0, 4, 0, 4] })) })) },
    rows('ATTENDANCE SUMMARY', summary(record), null, null, false),
    { text: `Per day ${rate(record.perDay)}    Per hour ${rate(record.perHour)}    Per minute ${rate(record.perMinute)}`, margin: [0, 10, 0, 4] },
    rows('EARNINGS', lines.earnings, 'Gross Earnings', record.gross), rows('DEDUCTIONS', lines.deductions, 'Total Deductions', record.totalDeductions),
    { table: { widths: ['*', 140], body: [[{ text: 'NET SALARY PAYABLE', bold: true, color: '#fff', fillColor: '#19394e', margin: [5, 8] }, { text: salaryMoney(record.net), bold: true, alignment: 'right', color: '#fff', fillColor: '#19394e', margin: [5, 8] }]] }, layout: 'noBorders', margin: [0, 12] },
    { text: amountInWords(record.net), italics: true },
    ...(lines.employer.length ? [rows('EMPLOYER PROVISIONS (not deducted from net salary)', lines.employer)] : []),
    { text: 'Employee signature                                      Authorized signatory', margin: [0, 32, 0, 0] },
  ] }).download(`Salary_${String(record.employeeId || record.userId).replace(/[^a-z0-9-]/gi, '_')}_${record.month}.pdf`);
}
export function PayrollSlipSheet({ record, companyName }) {
  const lines = slipLines(record);
  return <article className="payroll-slip-sheet">
    <header><h2>{record.company?.name || companyName || 'Company'}</h2><p>{record.company?.address || ''}</p><h3>SALARY SLIP / PAYSLIP</h3><p>{covers(record)}</p>{!record.historical && <span className="badge">{record.status === 'released' ? 'Released' : `${record.status || 'Preview'} · NOT RELEASED`}</span>}</header>
    <div className="payroll-person-grid">{info(record).map(([label, value]) => <div key={label}><span>{label}</span><b>{value || '—'}</b></div>)}</div>
    <section className="payroll-attendance"><h3>Attendance summary</h3><div>{summary(record).map(([label, value]) => <div key={label}><span>{label}</span><b>{value ?? '—'}</b></div>)}</div></section>
    <div className="payroll-rates">{[['Salary per day', record.perDay], ['Salary per hour', record.perHour], ['Salary per minute', record.perMinute]].map(([label, value]) => <div key={label}><span>{label}</span><b>{rate(value)}</b></div>)}</div>
    {[["EARNINGS", lines.earnings, 'Gross Earnings', record.gross], ['DEDUCTIONS', lines.deductions, 'Total Deductions', record.totalDeductions]].map(([heading, entries, totalLabel, total]) => <table className="crm-table" key={heading}><thead><tr><th>{heading}</th><th>AMOUNT</th></tr></thead><tbody>{entries.map(([label, value]) => <tr key={label}><td>{label}</td><td>{salaryMoney(value)}</td></tr>)}<tr><td><b>{totalLabel}</b></td><td><b>{salaryMoney(total)}</b></td></tr></tbody></table>)}
    <div className="payroll-net"><div><b>NET SALARY PAYABLE</b><span>After all adjustments</span></div><strong>{salaryMoney(record.net)}</strong></div><p>{amountInWords(record.net)}</p>
    {!!lines.employer.length && <section><h4>Employer provisions — separate from net salary</h4>{lines.employer.map(([label, amount]) => <p key={label}>{label}: {salaryMoney(amount)}</p>)}</section>}
    <footer>Employee signature <span>Authorized signatory</span></footer>
  </article>;
}
export function PayrollSlipModal({ record, companyName, onClose, children }) {
  return createPortal(<div className="payroll-modal" role="dialog" aria-modal="true" aria-label="Staff Salary Slip"><div className="payroll-modal-inner"><div className="payroll-slip-toolbar"><h3><Icon name="FileText" size={18} /> Staff Salary Slip</h3><button className="btn btn-outline" onClick={() => printPayrollSlip(record, companyName)}><Icon name="Printer" size={16} /> Print</button><button className="btn btn-outline" onClick={() => downloadPayrollSlip(record, companyName).catch(() => showToast('PDF could not be created. Please retry.', 'error'))}><Icon name="Download" size={16} /> Download PDF</button><button className="btn btn-ghost" aria-label="Close salary slip" onClick={onClose}><Icon name="X" size={18} /></button></div>{children}<PayrollSlipSheet record={record} companyName={companyName} /></div></div>, document.body);
}

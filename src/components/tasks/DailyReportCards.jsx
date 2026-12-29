import { useEffect, useState } from 'react';
import { prepareTaskReportDocument } from './taskReportFonts';
import { socket } from '../../services/realtime';
import { dailyTasksApi } from '../../services/api';
import { loadPdfMake } from '../common/pdfMakeLoader';
import { showToast } from '../common/toast';
import './reportCards.css';
export const labels = { todo: 'To do', completed: 'Completed', in_progress: 'In progress', pending: 'Pending / Blocked', on_hold: 'On Hold', not_completed: 'Not completed', cancelled: 'Cancelled', unknown: 'Historical status unavailable' };
export const facts = card => [["Yesterday's Carry Forward", card.incomingCarry], ["Today's Newly Assigned Tasks", card.newlyAssigned], ['Total Workload', card.totalWorkload ?? card.assigned], ['Completed Tasks', card.completed], ['Completed — newly assigned', card.completedNew ?? 0], ['Completed — carry-forward', card.completedCarry ?? 0], ['To Do', card.todo], ['In Progress', card.inProgress], ['Pending / Blocked', card.pending], ['On Hold', card.onHold ?? 0], ['Cancelled', card.cancelled], ['Closing Balance', card.closingBalance ?? card.balance], ['Not completed (legacy)', card.notCompleted], ['History unavailable', card.unknown ?? 0], ['Routine responsibilities (excluded)', card.routineResponsibilities ?? 0], ['Unfinished >3 days old', card.olderThan3Days], ['New task completion', pct(card.newTaskCompletionPercentage)], ['Backlog clearance', pct(card.backlogClearancePercentage)], ['Overdue open tasks', card.overdueOpen ?? 0], ['Completed after deadline', card.overdueCompleted ?? 0], ['Client / vendor dependency', card.externallyDependent ?? 0], ['Internal dependency', card.internallyDependent ?? 0], ['Management approval', card.managementApproval ?? 0], ['SOP / KPI performance', 'Scored separately']];
// The figures everybody reads. The rest are shown only when there is something in them.
const MAIN = ["Yesterday's Carry Forward", "Today's Newly Assigned Tasks", 'Total Workload', 'Completed Tasks', 'To Do', 'In Progress', 'Pending / Blocked', 'On Hold', 'Cancelled', 'Closing Balance', 'New task completion', 'Backlog clearance'];
export const mainFacts = card => { const all = new Map(facts(card)); return MAIN.map(name => [name, all.get(name) ?? 0]); };
export const moreFacts = card => facts(card).filter(([name, value]) => !MAIN.includes(name) && Number(value));
const stamp = value => value ? new Date(Number(value)).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Not recorded';
const dependency = value => ({ client: 'Client Dependency', vendor: 'Vendor Dependency', internal: 'Internal Dependency', management_approval: 'Management Approval', other: 'Other' }[value] || value || 'Not recorded');
export const taskFields = task => [['Original task ID', task.originalIdentityVerified === false ? `Not recorded; earliest available record: ${task.rootId || task.id}` : task.originalTaskId || task.rootId || task.id], ['Current record ID', task.id], ['Assignment date / time', `${task.assignmentDate || task.originDate} · ${stamp(task.assignmentAt)}`], ['Assigned by', task.assignedByName || task.assignedBy || 'Not recorded'], ['Original deadline', `${task.originalDeadlineDate || 'Not recorded'} ${task.originalDeadlineTime || ''}`], ['Revised deadline', `${task.revisedDeadlineDate || 'No revision recorded'} ${task.revisedDeadlineDate ? task.deadlineTime || '' : ''}`], ['Completion date / time', stamp(task.completedAt)], ['Dependency', dependency(task.dependencyReason)], ['Reason', task.reason || '—'], ['Remarks', task.remarks || '—'], ['Description', task.description || '—'], ['Status history', (task.history || []).map(event => `${stamp(event.at)} · ${event.byName || event.byId || 'System'} · ${event.label || event.field}: ${labels[event.from] || event.from || '—'} to ${labels[event.to] || event.to || '—'}${event.note ? ` · ${event.note}` : ''}`).join('\n') || 'No recorded changes'], ['Linked duplicate history', (task.linkedDuplicates || []).map(row => `${row.id}: ${row.title}\n${row.remarks}\n${(row.history || []).map(event => `${stamp(event.at)} ${event.field}: ${event.from ?? ''} to ${event.to ?? ''} ${event.note || ''}`).join('\n')}`).join('\n') || 'None']];
const details = task => [task.title, labels[task.status] || task.status, task.originDate, String(task.carriedDays), [task.description, task.reason, task.remarks, task.expectedDate && `Expected: ${task.expectedDate}`].filter(Boolean).join('\n') || '—'];
const SUMMED = ['assigned', 'totalWorkload', 'incomingCarry', 'newlyAssigned', 'completed', 'completedNew', 'completedCarry', 'todo', 'inProgress', 'pending', 'onHold', 'cancelled', 'balance', 'closingBalance', 'notCompleted', 'unknown', 'routineResponsibilities', 'olderThan3Days', 'overdueOpen', 'overdueCompleted', 'externallyDependent', 'internallyDependent', 'managementApproval'];
export const pct = value => (value == null ? 'N/A' : `${value}%`);
/** Several people's cards as one, by the server's own rule: no percentage where any task behind it has no recorded status. */
export function combineCards(cards) {
  const sum = Object.fromEntries(SUMMED.map(key => [key, cards.reduce((total, card) => total + (Number(card[key]) || 0), 0)]));
  const unknown = isNew => cards.some(card => (card.tasks || []).some(task => task.status === 'unknown' && !!task.isNewlyAssigned === isNew));
  const share = (done, all, isNew) => (all && !unknown(isNew) ? Math.round(done / all * 1000) / 10 : null);
  return { ...sum, newTaskCompletionPercentage: share(sum.completedNew, sum.newlyAssigned, true), backlogClearancePercentage: share(sum.completedCarry, sum.incomingCarry, false) };
}
// What the screen shows, in the order and short words of the Figma boxes. The
// PDF, Word and Excel reports keep their own full names from facts().
const TILES = [["Yesterday's Carry Forward", 'Carry forward'], ["Today's Newly Assigned Tasks", 'New today'], ['Total Workload', 'Total workload'],
  ['Completed Tasks', 'Completed'], ['Closing Balance', 'Balance'], ['Pending / Blocked', 'Pending'], ['To Do', 'To do'], ['In Progress', 'In progress'],
  ['Overdue open tasks', 'Overdue'], ['Unfinished >3 days old', 'Unfinished >3 days'], ['New task completion', 'New completion'], ['Backlog clearance', 'Backlog clearance']];
const TONE = { 'Carry forward': 'is-warn', Pending: 'is-warn', Overdue: 'is-warn', Completed: 'is-good' };
function Tiles({ rows }) {
  return <div className="daily-report-facts">{rows.map(([label, value]) => <div key={label}><span>{label}</span><b className={Number(value) ? TONE[label] : undefined}>{value}</b></div>)}</div>;
}
function FactTiles({ card }) {
  const all = new Map(facts(card));
  const shown = new Set(TILES.map(([name]) => name));
  const more = [...['On Hold', 'Cancelled'].map(name => [name, all.get(name) ?? 0]),
    ...moreFacts(card).filter(([name]) => !shown.has(name))];
  return <><Tiles rows={TILES.map(([name, short]) => [short, all.get(name) ?? 0])} />
    <p className="daily-report-more">{more.map(([label, value]) => <span key={label}>{label}: <b>{value}</b></span>)}</p></>;
}
/** The day's totals. `compact` is the Daily Tasks list, where TaskChart shows the main ones and the rest are one click away. */
export function LedgerTotals({ ledger, compact = false }) {
  if (!ledger?.cards) return null;
  const summary = combineCards(ledger.cards);
  const pdf = <button className="btn btn-sm dt-soft" onClick={() => downloadDailyReportCards(ledger, 'pdf').catch(() => showToast('Report export failed', 'error'))}>Download daily PDF</button>;
  if (!compact) return <section className="card"><h3>Daily workload · {ledger.date}</h3><FactTiles card={summary} />{pdf}</section>;
  const all = new Map(facts(summary));
  // Needed again if the six boxes below are brought back.
  // const box = (name, label) => [label, all.get(name) ?? 0];
  return <section aria-label={`Daily workload · ${ledger.date}`}>
    {/* The six boxes, replaced by the pie chart under the calendar (TaskChart).
    <Tiles rows={[box('Total Workload', 'All Tasks'), box("Yesterday's Carry Forward", 'Carry forward'), box("Today's Newly Assigned Tasks", 'New Today'), box('Completed Tasks', 'Completed'), box('Closing Balance', 'Balance'), box('Pending / Blocked', 'Pending')]} /> */}
    <div className="card dt-stats"><details><summary>Detailed workload statistics · {all.get('Unfinished >3 days old') ?? 0} unfinished &gt;3 days · {all.get('Overdue open tasks') ?? 0} overdue</summary><FactTiles card={summary} /></details>{pdf}</div>
  </section>;
}

const INK = '#172b3a', MUTED = '#64748b', LINE = '#dbe3ea', ACCENT = '#0f766e';
const niceDay = value => (/^\d{4}-\d{2}-\d{2}$/.test(value || '') ? new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'Not recorded');
const ruled = { hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0 : 0.5), vLineWidth: () => 0, hLineColor: () => LINE, paddingLeft: () => 4, paddingRight: () => 4, paddingTop: () => 3, paddingBottom: () => 3 };
const headed = { ...ruled, hLineWidth: i => (i === 1 ? 1 : 0.5), fillColor: i => (i === 0 ? '#eef4f6' : null) };
const SUMMARY_GROUPS = [
  [['Workload', ["Yesterday's Carry Forward", "Today's Newly Assigned Tasks", 'Total Workload', 'Completed Tasks', 'Cancelled', 'Closing Balance']],
    ['Open work by status', ['To Do', 'In Progress', 'Pending / Blocked', 'On Hold', 'Not completed (legacy)', 'History unavailable']]],
  [['Completion', ['Completed — newly assigned', 'New task completion', 'Completed — carry-forward', 'Backlog clearance']],
    ['Overdue and delays', ['Overdue open tasks', 'Completed after deadline', 'Unfinished >3 days old', 'Client / vendor dependency', 'Internal dependency', 'Management approval']],
    ['Kept separate', ['Routine responsibilities (excluded)', 'SOP / KPI performance']]],
];
// Rows only old records can fill. Printed when they hold something.
const ONLY_IF_ANY = new Set(['Not completed (legacy)', 'History unavailable']);
function summaryBlock(card) {
  const values = new Map(facts(card));
  const group = ([title, names]) => [{ text: title, bold: true, fontSize: 10, color: ACCENT, margin: [0, 8, 0, 3] },
    { table: { widths: ['*', 'auto'], body: names.filter(name => !ONLY_IF_ANY.has(name) || Number(values.get(name))).map(name => [name, { text: String(values.get(name) ?? 0), alignment: 'right' }]) }, layout: ruled, fontSize: 9 }];
  return { columnGap: 24, columns: SUMMARY_GROUPS.map(groups => ({ width: '*', stack: groups.flatMap(group) })) };
}
function filterText(data) {
  const f = data.filters || {}, first = data.cards.flatMap(card => card.tasks)[0] || {};
  return [f.assignedTo && `Employee: ${data.cards[0]?.name || 'Selected'}`, f.department && `Department: ${f.department}`, f.projectId && `Project: ${first.project || 'Selected'}`, f.brandId && `Brand: ${first.brandName || 'Selected'}`, f.status && `Status: ${labels[f.status] || f.status}`].filter(Boolean).join(' · ') || 'All tasks';
}

const ORDER = ['completed', 'in_progress', 'todo', 'pending', 'on_hold', 'not_completed', 'cancelled', 'unknown'];
const byStatus = tasks => [...tasks].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
const age = task => (task.isNewlyAssigned || !task.carriedDays ? 'New today' : `${task.carriedDays} day${task.carriedDays === 1 ? '' : 's'} old`);
const late = task => (task.overdue ? (task.status === 'completed' ? 'Completed late' : 'Overdue') : '');
const why = task => [task.dependencyReason && dependency(task.dependencyReason), task.reason, task.remarks, task.expectedDate && `Expected: ${niceDay(task.expectedDate)}`].filter(Boolean).join('\n') || '—';
const RULE = 'Total workload = carry forward + newly assigned. Closing balance = work still open at the end of the day. New task completion and backlog clearance are shown separately; N/A means there was nothing to measure.';

/** The daily report: one table of counts and one of tasks for each person. */
export function buildDailyReportPdf(data) {
  const many = data.cards.length > 1;
  const counts = card => {
    const rows = mainFacts(card), half = rows.length / 2;
    const extra = moreFacts(card);
    return [{ table: { widths: ['*', 45, '*', 45], body: rows.slice(0, half).map(([name, value], i) => [name, { text: String(value), bold: true, alignment: 'right' }, rows[i + half][0], { text: String(rows[i + half][1]), bold: true, alignment: 'right' }]) }, layout: ruled },
      ...(extra.length ? [{ text: extra.map(([name, value]) => `${name}: ${value}`).join('   |   '), fontSize: 8, color: MUTED, margin: [4, 5, 0, 0] }] : [])];
  };
  const top = (name, below, more) => [{ text: name, fontSize: 16, bold: true, ...more }, { text: below, fontSize: 9, color: MUTED, margin: [0, 3, 0, 8] }];
  const day = `${niceDay(data.date)}   |   ${filterText(data)}   |   Generated: ${stamp(data.generatedAt)}`;
  const content = [];
  if (many || !data.cards.length) {
    content.push(...top('Daily Task Report', `${data.cards.length} employees   |   ${day}`), ...counts(combineCards(data.cards)));
    if (many) content.push({ margin: [0, 12, 0, 0], table: { headerRows: 1, dontBreakRows: true, widths: ['*', 90, 50, 52, 44, 44, 38, 44], body: [['Employee', 'Department', 'Workload', 'Completed', 'Balance', 'Overdue', 'New', 'Backlog'],
      ...data.cards.map(card => [card.name, card.department || '—', card.totalWorkload ?? card.assigned, card.completed, card.closingBalance ?? card.balance, card.overdueOpen ?? 0, pct(card.newTaskCompletionPercentage), pct(card.backlogClearancePercentage)])] }, layout: headed, fontSize: 8 });
  }
  for (const card of data.cards) {
    // Somebody with no work that day is already complete in the staff table.
    if (many && !card.tasks.length && !card.routineResponsibilities) continue;
    content.push(...top(`${card.name} · Daily Task Report`, `${card.department || 'Staff'}   |   ${many ? niceDay(data.date) : day}`, many ? { pageBreak: 'before' } : {}), ...counts(card));
    content.push(card.tasks.length ? { margin: [0, 12, 0, 0], table: { headerRows: 1, dontBreakRows: true, widths: ['*', 62, 62, 62, 150], body: [['Task', 'Status', 'Assigned', 'Deadline', 'Reason / remarks'], ...byStatus(card.tasks).map(task => [
      task.title, labels[task.status] || task.status, `${niceDay(task.originDate)}\n${age(task)}`,
      [niceDay(task.dueDate || task.revisedDeadlineDate || task.deadlineDate || task.originalDeadlineDate), late(task)].filter(Boolean).join('\n'), why(task)])] }, layout: headed, fontSize: 8.5 }
      : { text: 'No tasks for this day.', color: MUTED, margin: [0, 12, 0, 0] });
    if (card.routineTasks?.length) content.push({ text: `Regular duties, not counted above: ${card.routineTasks.map(task => `${task.title} (${labels[task.status] || task.status})`).join(', ')}`, fontSize: 8, color: MUTED, margin: [0, 8, 0, 0] });
  }
  content.push({ text: RULE, fontSize: 7.5, color: MUTED, margin: [0, 10, 0, 0] });
  return { pageSize: 'A4', pageMargins: [30, 30, 30, 38], defaultStyle: { fontSize: 9, color: INK }, footer: reportFooter(data), content };
}
const reportFooter = data => (page, pages) => ({ columns: [{ text: `MeraDhanda · Daily Task Report · ${niceDay(data.date)}` }, { text: `Page ${page} of ${pages}`, alignment: 'right' }], color: MUTED, margin: [30, 10, 30, 0], fontSize: 8 });

/** Every recorded field and change of every task, for checking one closely. */
export function buildDetailedReportPdf(data) {
  const heading = (text, more = {}) => ({ text, fontSize: 12, bold: true, color: ACCENT, margin: [0, 12, 0, 5], headlineLevel: 1, ...more });
  const title = (text, more = {}) => ({ text, fontSize: 15, bold: true, margin: [0, 0, 0, 2], headlineLevel: 1, ...more });
  // Kept on one page while it is short enough to fit on one.
  const together = (short, ...stack) => (short ? [{ unbreakable: true, stack: stack.map(({ headlineLevel, ...node }) => node) }] : stack);
  const categories = [['completed', 'Completed Tasks'], ['todo', 'To Do'], ['in_progress', 'In Progress'], ['pending', 'Pending / Blocked'], ['on_hold', 'On Hold'], ['cancelled', 'Cancelled'], ['not_completed', 'Not completed (legacy)'], ['unknown', 'Historical status unavailable']];
  const many = data.cards.length > 1;
  const single = data.cards[0] || { name: 'No employee', department: '', tasks: [] };
  const content = [{ text: 'Daily Task Report', fontSize: 20, bold: true },
    { text: many || !data.cards.length ? `${data.cards.length} employees` : `${single.name} · ${single.department || 'Staff'}`, fontSize: 12, margin: [0, 3, 0, 0] },
    { text: `Work date: ${niceDay(data.date)}   |   ${filterText(data)}   |   Generated: ${stamp(data.generatedAt)}`, fontSize: 8, color: MUTED, margin: [0, 3, 0, 4] },
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 535, y2: 0, lineWidth: 1, lineColor: ACCENT }] },
    summaryBlock(many || !data.cards.length ? combineCards(data.cards) : single)];
  if (many) content.push(heading('Employees'), { table: { headerRows: 1, widths: ['*', 85, 'auto', 'auto', 'auto', 'auto', 'auto', 'auto'], body: [['Employee', 'Department', 'Workload', 'Completed', 'Closing', 'Overdue', 'New %', 'Backlog %'],
    ...data.cards.map(card => [card.name, card.department || '—', card.totalWorkload ?? card.assigned, card.completed, card.closingBalance ?? card.balance, card.overdueOpen ?? 0, pct(card.newTaskCompletionPercentage), pct(card.backlogClearancePercentage)])] }, layout: headed, fontSize: 8 });
  content.push({ stack: ['Total workload = carry forward + newly assigned. Closing balance = total workload − completed − cancelled.',
    'New task completion = new tasks completed ÷ new tasks assigned. Backlog clearance = old tasks completed ÷ carry forward. N/A means there was nothing to measure, or its history was not recorded.',
    'These figures do not make an overall employee rating. Work waiting on a client or vendor is shown apart from the employee’s own delay.',
    ...(data.asOf ? [data.asOf] : [])], fontSize: 7.5, color: MUTED, margin: [0, 12, 0, 0] });
  for (const card of data.cards) {
    // Somebody with no work that day is already complete in the table above.
    if (many && !card.tasks.length && !card.routineResponsibilities) continue;
    content.push(title(many ? `${card.name} · ${card.department || 'Staff'}` : 'Tasks by category', { pageBreak: 'before' }));
    if (many) content.push(summaryBlock(card));
    for (const [key, name] of categories) {
      const tasks = card.tasks.filter(task => task.status === key);
      if (!tasks.length && ['not_completed', 'unknown'].includes(key)) continue;
      if (!tasks.length) { content.push(...together(true, heading(`${name} (0)`), { text: 'No tasks in this category.', fontSize: 8, color: MUTED })); continue; }
      content.push(...together(tasks.length <= 8, heading(`${name} (${tasks.length})`), { table: { headerRows: 1, dontBreakRows: true, widths: ['*', 78, 78, 135], body: [['Task', 'Assigned', 'Deadline', 'Reason / remarks'], ...tasks.map(task => [
        task.title,
        `${niceDay(task.originDate)}\n${task.isNewlyAssigned || !task.carriedDays ? 'New today' : `Carried ${task.carriedDays} day${task.carriedDays === 1 ? '' : 's'}`}`,
        `${niceDay(task.dueDate || task.revisedDeadlineDate || task.deadlineDate || task.originalDeadlineDate)}${task.overdue ? (task.status === 'completed' ? '\nCompleted late' : '\nOverdue') : ''}`,
        [task.dependencyReason && dependency(task.dependencyReason), task.reason || task.remarks].filter(Boolean).join('\n') || '—'])] }, layout: headed, fontSize: 8 }));
    }
    if (card.routineTasks?.length) content.push(heading(`Routine responsibilities, not counted above (${card.routineTasks.length})`), { ul: card.routineTasks.map(task => `${task.title} · ${labels[task.status] || task.status}`), fontSize: 8 });
    if (card.tasks.length) content.push(heading(many ? `${card.name}: complete task details` : 'Complete task details', { fontSize: 15, color: INK, margin: [0, 20, 0, 0] }));
    for (const task of card.tasks) content.push(...together((task.history || []).length <= 12 && !task.linkedDuplicates?.length && `${task.description || ''}${task.remarks || ''}${task.reason || ''}`.length < 1500, heading(`${task.title} · ${labels[task.status] || task.status}`, { fontSize: 10 }), { table: { widths: [110, '*'], body: taskFields(task) }, layout: ruled, fontSize: 8 }));
  }
  return { pageSize: 'A4', pageMargins: [30, 30, 30, 38], defaultStyle: { fontSize: 9, color: INK },
    // A heading at the very foot of a page moves over with what it heads.
    pageBreakBefore: node => node.headlineLevel === 1 && node.startPosition?.verticalRatio > 0.86,
    footer: reportFooter(data), content };
}

/** `format`: pdf | detailed | word | print. A print goes to `page`, a window already open. */
export async function downloadDailyReportCards(data, format, page) {
  if (['pdf', 'print', 'detailed'].includes(format)) {
    const pdf = await loadPdfMake();
    const definition = format === 'detailed' ? buildDetailedReportPdf(data) : buildDailyReportPdf(data);
    const document = pdf.createPdf(await prepareTaskReportDocument(pdf, definition), undefined, pdf.fonts, pdf.vfs);
    if (format === 'print') document.print({}, page); else document.download(`Daily_Task_Report_${format === 'detailed' ? 'Detailed_' : ''}${data.date}.pdf`);
    return;
  }
  const { Document, Paragraph, Table, TableRow, TableCell, Packer } = await import('docx');
  const table = grid => new Table({ rows: grid.map(row => new TableRow({ children: row.map(value => new TableCell({ children: String(value ?? '').split('\n').map(line => new Paragraph(line)) })) })) });
  const document = new Document({ sections: data.cards.map(card => ({ children: [
    new Paragraph('EMPLOYEE DAILY TASK REPORT'), new Paragraph(`${card.name} · ${card.date}`),
    table([...mainFacts(card), ...moreFacts(card)]), new Paragraph(RULE),
    table([['Task', 'Status', 'Original date', 'Age (days)', 'Details / reason'], ...byStatus(card.tasks).map(details)]),
  ] })) });
  const url = URL.createObjectURL(await Packer.toBlob(document));
  const link = window.document.createElement('a'); link.href = url; link.download = `Daily_Task_Report_${data.date}.docx`; window.document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DailyReportCards({ initialDate, people = [], ownId, management, department = '' }) {
  const [date, setDate] = useState(initialDate), [who, setWho] = useState(management ? '' : ownId || ''), [data, setData] = useState(null), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true; setError(''); setData(null);
    dailyTasksApi.reportCards({ date, ...(who ? { assignedTo: who } : {}), ...(department ? { department } : {}) }).then(result => { if (live) setData(result); }).catch(failure => { if (live) setError(failure.response?.data?.error || 'Could not load report cards.'); });
    return () => { live = false; };
  }, [date, who, revision, department]);
  useEffect(() => {
    const refresh = () => setRevision(value => value + 1);
    const change = ({ path } = {}) => { if (/dailyTasks/.test(path || '')) refresh(); };
    socket.on('connect', refresh); socket.on('data:change', change);
    return () => { socket.off('connect', refresh); socket.off('data:change', change); };
  }, []);
  const download = async (format, cards = data.cards) => {
    // Opened before the wait: a browser blocks a window that appears later.
    const page = format === 'print' ? window.open('', '_blank') : null;
    if (format === 'print' && !page) { showToast('Allow pop-ups for this website, then press Print again.', 'error'); return; }
    try { await downloadDailyReportCards({ ...data, cards }, format, page); }
    catch { page?.close(); showToast('Report export failed. Try again.', 'error'); }
  };
  return <section className="crm-stack"><div className="card"><h3>Daily staff report cards</h3>{department && <p>Department: {department}</p>}<div className="flex gap-2" style={{ flexWrap: 'wrap', alignItems: 'end' }}><label>Report date<input className="input" type="date" max={new Date(Date.now() + 19800000).toISOString().slice(0, 10)} value={date} onChange={event => setDate(event.target.value)} /></label><label>Employee<select className="input" value={who} onChange={event => setWho(event.target.value)}>{management && <option value="">All staff</option>}<option value={ownId}>My report card</option>{people.filter(person => person.id !== ownId).map(person => <option value={person.id} key={person.id}>{person.name}</option>)}</select></label><button className="btn btn-outline btn-sm" onClick={() => setRevision(value => value + 1)}>Refresh</button><button className="btn btn-outline btn-sm" disabled={!data?.cards?.length} onClick={() => download('pdf')}>Download PDF</button><button className="btn btn-primary btn-sm" data-testid="daily-print" disabled={!data?.cards?.length} onClick={() => download('print')}>Print report</button><button className="btn btn-outline btn-sm" disabled={!data?.cards?.length} onClick={() => download('word')}>Word (.docx)</button><button className="btn btn-ghost btn-sm" disabled={!data?.cards?.length} onClick={() => download('detailed')}>Detailed PDF with history</button></div></div>
    {error ? <p role="alert">{error}</p> : !data ? <p>Loading report cards…</p> : <>{!data.cards.length && <p>No staff report cards found.</p>}{data.cards.map(card => <article className="card" key={card.userId}><div className="flex items-center justify-between" style={{ gap: 12, flexWrap: 'wrap' }}><h3>{card.name} · {card.date}</h3><strong>New tasks: {pct(card.newTaskCompletionPercentage)} · Backlog: {pct(card.backlogClearancePercentage)}</strong><button className="btn btn-ghost btn-sm" onClick={() => download('pdf', [card])}>Employee PDF</button><button className="btn btn-ghost btn-sm" onClick={() => download('print', [card])}>Print</button></div><FactTiles card={card} />{card.unknown > 0 && <p role="status">Some old changes were not recorded, so no percentage is shown for them.</p>}<div style={{ overflowX: 'auto' }}><table className="crm-table"><thead><tr><th>Task</th><th>Status</th><th>Original date</th><th>Age / carry-forward</th><th>Details / reason</th></tr></thead><tbody>{byStatus(card.tasks).map(task => <tr key={task.id}><td>{task.title}</td><td>{labels[task.status] || task.status}</td><td>{task.originDate}</td><td>{task.carriedDays} days{task.carriedDays > 3 && !['completed', 'cancelled'].includes(task.status) ? ' · >3 days' : ''}</td><td style={{ whiteSpace: 'pre-wrap' }}>{details(task)[4]}<details><summary>Full details</summary>{taskFields(task).map(([label, value]) => <p key={label}><b>{label}:</b> {value}</p>)}</details></td></tr>)}</tbody></table></div></article>)}</>}
  </section>;
}

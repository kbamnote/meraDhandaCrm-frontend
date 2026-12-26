/**
 * The full task report: one row per task, everything the task holds.
 * Plain rules with no screen in them; the website and the app carry the same file.
 */
const IST = 'Asia/Kolkata';
const STATUS = {
  todo: 'To do', in_progress: 'In progress', completed: 'Completed',
  pending: 'Pending / Blocked', on_hold: 'On Hold', not_completed: 'Not completed', cancelled: 'Cancelled',
};
const when = (ms) => (ms ? new Date(Number(ms)).toLocaleString('en-IN', {
  timeZone: IST, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true,
}) : '');

export const REPORT_COLUMNS = [
  ['Date', (x) => x.date],
  ['Original task ID', x => x.originalTaskId || x.rootId || x.id],
  ['Original assignment date', x => x.assignmentDate || x.originDate || x.originalDate || x.date],
  ['Assigned at', x => when(x.assignmentAt || x.originalAssignedAt || x.assignedAt || x.createdAt)],
  ['Age (days)', x => x.carriedDays ?? x.carryCount ?? 0],
  ['Original deadline', x => [x.originalDeadlineDate || x.deadlineDate, x.originalDeadlineTime || x.deadlineTime].filter(Boolean).join(' ')],
  ['Revised deadline', x => x.revisedDeadlineDate || ''],
  ['Dependency category', x => x.dependencyReason || ''],
  ['Status change history', x => (x.history || []).map(e => `${when(e.at)} ${e.byName || e.byId || 'System'} ${e.field}: ${e.from ?? ''} to ${e.to ?? ''} ${e.note || ''}`).join('\n')],
  ['Employee', (x) => x.assignedToName],
  ['Department', (x) => x.department],
  ['Task', (x) => x.title],
  ['Details', (x) => x.description],
  ['List', (x) => x.listTitle],
  ['Priority', (x) => (x.priority === 'urgent' ? 'Urgent' : 'Normal')],
  ['Status', (x) => STATUS[x.status] || x.status],
  ['Due', (x) => [x.deadlineDate || x.date, x.deadlineTime].filter(Boolean).join(' ')],
  ['Started', (x) => when(x.startedAt)],
  ['Finished', (x) => when(x.completedAt)],
  ['Minutes', (x) => x.actualMinutes],
  ['Steps done', (x) => ((x.subtasks || []).length ? `${x.subtasks.filter((s) => s.done).length} of ${x.subtasks.length}` : '')],
  ['Reason', (x) => x.reason],
  ['Expected by', (x) => x.expectedDate],
  ['Remarks', (x) => x.remarks],
  ['Photos and files', (x) => (x.attachments || []).map((a) => a.url).filter(Boolean).join('\n')],
  ['Passed to', (x) => x.delegatedToName],
  ['Assigned by', (x) => (x.selfAdded ? 'Added by self' : x.assignedByName)],
  ['Rating', (x) => x.qualityRating],
  ['Feedback', (x) => x.managementFeedback],
];

/** Newest day first, then by person, in the order each list was written. */
export function reportGrid(tasks) {
  const rows = (tasks || []).filter((x) => x && !x.cancelledAsDuplicateOf).slice().sort((a, b) => (
    String(b.date || '').localeCompare(String(a.date || ''))
    || String(a.assignedToName || '').localeCompare(String(b.assignedToName || ''))
    || (a.listOrder ?? 1e9) - (b.listOrder ?? 1e9)
  ));
  return {
    headers: REPORT_COLUMNS.map(([name]) => name),
    rows: rows.map((x) => REPORT_COLUMNS.map(([, read]) => read(x) ?? '')),
  };
}

/** The grid as CSV text that Excel opens with every language intact. */
export function gridCsv(grid) {
  // A cell starting with = + - or @ would be run as a formula by Excel.
  const cell = (v) => {
    const s = typeof v === 'string' && /^[=+\-@]/.test(v) ? `'${v}` : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `\ufeff${[grid.headers, ...grid.rows].map((r) => r.map(cell).join(',')).join('\r\n')}`;
}

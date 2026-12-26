/**
 * One employee's month on paper: how the work went, every task once however
 * many days it was carried, and their attendance where the reader may see it.
 */
import { useState } from 'react';
import { dailyTasksApi, describeError, employeesApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { loadPdfMake } from '../common/pdfMakeLoader';
import { downloadExcel } from '../common/reportExport';
import { showToast } from '../common/toast';
import Icon from '../common/Icon';
import { labels } from './DailyReportCards';
import { TASK_EXTRA_TEXT } from './extraText';
import { reportGrid } from './taskReport';
import { prepareTaskReportDocument } from './taskReportFonts';

const INK = '#172b3a', MUTED = '#64748b', LINE = '#dbe3ea', ACCENT = '#0f766e';
const layout = { hLineWidth: () => 0.5, vLineWidth: () => 0, hLineColor: () => LINE, fillColor: (i, node) => (i === 0 && node.table.headerRows ? '#eef4f6' : null), paddingTop: () => 4, paddingBottom: () => 4 };
const monthName = (month) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayOf = (at) => (at ? new Date(Number(at)).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' }) : '');
const thisMonth = () => new Date(Date.now() + 19800000).toISOString().slice(0, 7);

export function buildEmployeeMonthPdf({ person, month, stats, tasks, routine, attendance }) {
  const heading = (text) => ({ text, bold: true, fontSize: 12, color: ACCENT, margin: [0, 14, 0, 5], headlineLevel: 1 });
  const figures = (rows) => ({ table: { widths: ['*', 60], body: rows.map(([k, v]) => [k, { text: String(v ?? 0), alignment: 'right', bold: true }]) }, layout });
  const list = (rows) => ({
    table: { headerRows: 1, dontBreakRows: true, widths: [46, '*', 66, 56, 120], body: [['Given on', 'Task', 'Status', 'Finished', 'Reason / remarks'],
      ...rows.map((tk) => [tk.originalDate || tk.date || '—', tk.title || '—', `${labels[tk.status] || tk.status || '—'}${tk.qualityRating ? `\n${tk.qualityRating}/5` : ''}`,
        dayOf(tk.completedAt) || '—', tk.reason || tk.remarks || '—'])] }, layout, fontSize: 8,
  });
  const a = attendance;
  return {
    pageSize: 'A4', pageMargins: [30, 30, 30, 38], defaultStyle: { fontSize: 9, color: INK },
    pageBreakBefore: (node) => node.headlineLevel === 1 && node.startPosition?.verticalRatio > 0.86,
    footer: (page, pages) => ({ columns: [{ text: `Monthly report · ${person.name} · ${monthName(month)}` }, { text: `Page ${page} of ${pages}`, alignment: 'right' }], color: MUTED, margin: [30, 10, 30, 0], fontSize: 8 }),
    content: [
      { text: 'Monthly Employee Report', fontSize: 20, bold: true },
      { text: [person.name, person.designation, person.department, person.employeeId].filter(Boolean).join(' · '), fontSize: 12, margin: [0, 3, 0, 0] },
      { text: monthName(month), color: MUTED, margin: [0, 3, 0, 8] },
      { columnGap: 24, columns: [
        { stack: [heading('Tasks'), figures([['Total tasks', stats.total], ['Completed', stats.completed], ['Still open', stats.pending], ['Cancelled', stats.cancelled], ['Completion (cancelled left out)', `${stats.completionPct || 0}%`], ['Days with tasks', stats.daysWorked]])] },
        a ? { stack: [heading('Attendance'), figures([['Present (on time)', a.present], ['Late', a.late], ['Half day', a.halfDay], ['Leave', a.leave], ['Absent', a.absent], ['Hours worked', a.hours]])] } : { text: '' },
      ] },
      heading(`Every task (${tasks.length})`),
      tasks.length ? list(tasks) : { text: 'No tasks in this month.', color: MUTED },
      ...(routine.length ? [heading(`Routine responsibilities, not counted above (${routine.length})`), { ul: routine.map((tk) => `${tk.title} · ${labels[tk.status] || tk.status}`), fontSize: 8 }] : []),
      { text: 'A task carried over several days is counted once.', fontSize: 7.5, color: MUTED, margin: [0, 12, 0, 0] },
    ],
  };
}

/** `kind`: pdf | print | excel. `page` is the window a print was opened in. */
export async function employeeMonthReport(userId, month, kind, page) {
  const [data, more] = await Promise.all([
    dailyTasksApi.periodDraft({ period: 'month', date: `${month}-01`, userId, details: 1 }),
    employeesApi.month(userId, month).catch(() => null),
  ]);
  // An older server ignores `details`: say so instead of printing an empty month.
  if (!data.person || String(data.userId) !== String(userId)) throw new Error('This report is not available for this employee.');
  const name = `Monthly_Report_${String(data.person.name).replace(/[^\p{L}\p{N}]+/gu, '_')}_${month}`;
  if (kind === 'excel') { await downloadExcel(`${name}.xlsx`, reportGrid([...data.tasks, ...data.routine])); return; }
  const pdf = await loadPdfMake();
  const definition = buildEmployeeMonthPdf({ person: data.person, month, stats: data.draft.taskStats, tasks: data.tasks, routine: data.routine, attendance: more?.attendance?.totals });
  const document = pdf.createPdf(await prepareTaskReportDocument(pdf, definition), undefined, pdf.fonts, pdf.vfs);
  if (kind === 'print') document.print({}, page); else document.download(`${name}.pdf`);
}

export function MonthReportButtons({ userId, month }) {
  const t = useT(TASK_EXTRA_TEXT);
  const [busy, setBusy] = useState('');
  const get = async (kind) => {
    // Opened before the wait: a browser blocks a window that appears later.
    const page = kind === 'print' ? window.open('', '_blank') : null;
    if (kind === 'print' && !page) { showToast(t('allowPopup'), 'error'); return; }
    setBusy(kind);
    try { await employeeMonthReport(userId, month, kind, page); }
    catch (e) { page?.close(); showToast(describeError(e, t('failed')), 'error'); }
    finally { setBusy(''); }
  };
  return (
    <div className="flex" style={{ gap: 6, flexWrap: 'wrap' }}>
      {[['pdf', 'Download', t('downloadPdf')], ['excel', 'FileDown', 'Excel'], ['print', 'Printer', t('print')]].map(([kind, icon, label]) => (
        <button key={kind} type="button" className={`btn btn-sm ${kind === 'pdf' ? 'btn-primary' : 'btn-outline'}`} data-testid={`month-${kind}`}
          disabled={!!busy || !userId || !month} onClick={() => get(kind)}><Icon name={icon} size={14} /> {busy === kind ? '…' : label}</button>
      ))}
    </div>
  );
}

/** For a manager: choose the person and the month. */
export default function EmployeeMonthReport({ people }) {
  const t = useT(TASK_EXTRA_TEXT);
  const [who, setWho] = useState('');
  const [month, setMonth] = useState(thisMonth());
  return (
    <div className="card" data-testid="employee-month" style={{ marginBottom: 16 }}>
      <strong>{t('monthReport')}</strong>
      <p style={{ fontSize: 12.5, color: 'var(--text2)', margin: '4px 0 10px' }}>{t('monthReportHint')}</p>
      <div className="flex" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ fontSize: 13 }}>{t('employee')}
          <select className="input" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">{t('chooseEmployee')}</option>
            {people.map((p) => <option key={p.uid} value={p.uid}>{p.name || p.email}</option>)}
          </select>
        </label>
        <label style={{ fontSize: 13 }}>{t('month')}
          <input type="month" className="input" max={thisMonth()} value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
        <MonthReportButtons userId={who} month={month} />
      </div>
    </div>
  );
}

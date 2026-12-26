/** Downloads every task of the chosen period, not just the totals. */
import { useState } from 'react';
import { dailyTasksApi, describeError } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from '../common/toast';
import { downloadExcel, printReport } from '../common/reportExport';
import Icon from '../common/Icon';
import { TASK_EXTRA_TEXT, put } from './extraText';
import { gridCsv, reportGrid } from './taskReport';
import { downloadDailyReportCards } from './DailyReportCards';
import { niceDate } from './LeaveInfo';

function saveCsv(name, grid) {
  const url = URL.createObjectURL(new Blob([gridCsv(grid)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

export default function FullTaskReport({ from, to, filters }) {
  const t = useT(TASK_EXTRA_TEXT);
  const [busy, setBusy] = useState('');
  if (!from || !to) return null;

  const get = async (kind) => {
    // Opened before the wait: a browser blocks a window that appears later.
    const page = kind === 'print' ? window.open('', '_blank', 'width=1100,height=700') : null;
    setBusy(kind);
    try {
      const ledger = from === to ? await dailyTasksApi.reportCards({ date: from, ...filters }) : null;
      if (kind === 'print' && ledger) {
        if (page) await downloadDailyReportCards(ledger, 'print', page); else showToast(t('allowPopup'), 'error');
        return;
      }
      const { tasks, truncated } = ledger ? { tasks: ledger.cards.flatMap(card => card.tasks), truncated: false } : await dailyTasksApi.list({ from, to, report: 1, ...filters });
      const grid = reportGrid(tasks);
      if (!grid.rows.length) { page?.close(); showToast(t('reportEmpty'), 'error'); return; }
      if (truncated) showToast(t('reportCut'), 'error');
      const name = `daily-tasks-${from}-to-${to}`;
      if (kind === 'excel') await downloadExcel(`${name}.xlsx`, grid);
      else if (kind === 'csv') saveCsv(`${name}.csv`, grid);
      else if (page) printReport(`Daily tasks: ${niceDate(from)} to ${niceDate(to)}`, grid, page);
    } catch (e) {
      page?.close();
      showToast(describeError(e, t('failed')), 'error');
    } finally { setBusy(''); }
  };

  return (
    <div className="card flex items-center justify-between" data-testid="full-report" style={{ gap: 10, flexWrap: 'wrap' }}>
      <div>
        <b><Icon name="FileText" className="crm-icon-inline" /> {t('report')}</b>
        <div style={{ fontSize: 12.5, color: 'var(--text2)' }}>{put(t('reportHint'), { from: niceDate(from), to: niceDate(to) })}</div>
      </div>
      <div className="flex" style={{ gap: 6, flexWrap: 'wrap' }}>
        {[['excel', 'Excel'], ['csv', 'CSV'], ['print', t('printPdf')]].map(([kind, label]) => (
          <button key={kind} type="button" className={`btn btn-sm ${kind === 'excel' ? 'btn-primary' : 'btn-ghost'}`}
            disabled={!!busy} onClick={() => get(kind)}>{busy === kind ? '…' : label}</button>
        ))}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { dailyTasksApi } from '../../services/api';
import { loadPdfMake } from '../common/pdfMakeLoader';
import { showToast } from '../common/toast';
const labels = { todo: 'To do', completed: 'Completed', in_progress: 'In progress', pending: 'Pending / Blocked', not_completed: 'Not completed', cancelled: 'Cancelled', unknown: 'Historical status unavailable' };
const facts = card => [['Assigned / day workload', card.assigned], ['Newly assigned', card.newlyAssigned], ['Completed', card.completed], ['To do', card.todo], ['Balance', card.balance], ['Incoming carry-forward', card.incomingCarry], ['Carry-forward to next day', card.nextDayCarry], ['Unfinished >3 days old', card.olderThan3Days], ['Pending / Blocked', card.pending], ['In progress', card.inProgress], ['Not completed', card.notCompleted], ['Cancelled', card.cancelled], ['Daily task score', card.score == null ? 'Not available' : `${card.score} / 100`]];
const details = task => [task.title, labels[task.status] || task.status, task.originDate, String(task.carriedDays), [task.description, task.reason, task.remarks, task.expectedDate && `Expected: ${task.expectedDate}`].filter(Boolean).join('\n') || '—'];

export async function downloadDailyReportCards(data, format) {
  if (format === 'pdf') {
    const pdf = await loadPdfMake();
    pdf.createPdf({ pageSize: 'A4', pageMargins: [30, 30, 30, 30], defaultStyle: { fontSize: 9 }, content: data.cards.flatMap((card, i) => [
      { text: `${card.name} · Daily Task Report`, fontSize: 16, bold: true, ...(i ? { pageBreak: 'before' } : {}) },
      { text: `${card.date} · ${card.department || 'Staff'}`, margin: [0, 5, 0, 10] },
      { table: { widths: ['*', 110], body: facts(card) }, layout: 'lightHorizontalLines' },
      { text: data.scoreRule, fontSize: 8, margin: [0, 8, 0, 12] },
      ...(card.tasks.length ? [{ table: { headerRows: 1, widths: ['*', 75, 58, 28, '*'], body: [['Task', 'Status', 'Original date', 'Age', 'Details / reason'], ...card.tasks.map(details)] }, layout: 'lightHorizontalLines' }] : [{ text: 'No tasks recorded for this date.' }]),
    ]) }).download(`Daily_Task_Report_${data.date}.pdf`);
    return;
  }
  const { Document, Paragraph, Table, TableRow, TableCell, Packer } = await import('docx');
  const table = grid => new Table({ rows: grid.map(row => new TableRow({ children: row.map(value => new TableCell({ children: String(value ?? '').split('\n').map(line => new Paragraph(line)) })) })) });
  const document = new Document({ sections: data.cards.map(card => ({ children: [
    new Paragraph('EMPLOYEE DAILY TASK REPORT'), new Paragraph(`${card.name} · ${card.date}`),
    table(facts(card)), new Paragraph(data.scoreRule),
    table([['Task', 'Status', 'Original date', 'Age (days)', 'Details / reason'], ...card.tasks.map(details)]),
  ] })) });
  const url = URL.createObjectURL(await Packer.toBlob(document));
  const link = window.document.createElement('a'); link.href = url; link.download = `Daily_Task_Report_${data.date}.docx`; window.document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DailyReportCards({ initialDate, people = [], ownId, management }) {
  const [date, setDate] = useState(initialDate), [who, setWho] = useState(management ? '' : ownId || ''), [data, setData] = useState(null), [error, setError] = useState(''), [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true; setError(''); setData(null);
    dailyTasksApi.reportCards({ date, ...(who ? { assignedTo: who } : {}) }).then(result => { if (live) setData(result); }).catch(failure => { if (live) setError(failure.response?.data?.error || 'Could not load report cards.'); });
    return () => { live = false; };
  }, [date, who, revision]);
  const download = async format => { try { await downloadDailyReportCards(data, format); } catch { showToast('Report export failed. Try again.', 'error'); } };
  return <section className="crm-stack"><div className="card"><h3>Daily staff report cards</h3><div className="flex gap-2" style={{ flexWrap: 'wrap', alignItems: 'end' }}><label>Report date<input className="input" type="date" max={new Date(Date.now() + 19800000).toISOString().slice(0, 10)} value={date} onChange={event => setDate(event.target.value)} /></label><label>Employee<select className="input" value={who} onChange={event => setWho(event.target.value)}>{management && <option value="">All staff</option>}<option value={ownId}>My report card</option>{people.filter(person => person.id !== ownId).map(person => <option value={person.id} key={person.id}>{person.name}</option>)}</select></label><button className="btn btn-outline btn-sm" onClick={() => setRevision(value => value + 1)}>Refresh report cards</button><button className="btn btn-outline btn-sm" disabled={!data?.cards?.length} onClick={() => download('pdf')}>Download PDF</button><button className="btn btn-outline btn-sm" disabled={!data?.cards?.length} onClick={() => download('word')}>Download Word (.docx)</button></div></div>
    {error ? <p role="alert">{error}</p> : !data ? <p>Loading report cards…</p> : <><p style={{ fontSize: 12 }}>{data.scoreRule} {data.asOf}</p>{!data.cards.length && <p>No staff report cards found.</p>}{data.cards.map(card => <article className="card" key={card.userId}><div className="flex items-center justify-between" style={{ gap: 12, flexWrap: 'wrap' }}><h3>{card.name} · {card.date}</h3><strong>Daily task score: {card.score == null ? 'Not available' : `${card.score} / 100`}</strong><button className="btn btn-ghost btn-sm" onClick={() => downloadDailyReportCards({ ...data, cards: [card] }, 'pdf').catch(() => showToast('Export failed', 'error'))}>Employee PDF</button></div><div className="daily-report-facts">{facts(card).slice(0, -1).map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}</div>{card.unknown > 0 && <p role="status">Some historical changes have no complete timestamped evidence. A score is not invented for this date.</p>}<div style={{ overflowX: 'auto' }}><table className="crm-table"><thead><tr><th>Task</th><th>Status</th><th>Original date</th><th>Age / carry-forward</th><th>Details / reason</th></tr></thead><tbody>{card.tasks.map(task => <tr key={task.id}><td>{task.title}</td><td>{labels[task.status] || task.status}</td><td>{task.originDate}</td><td>{task.carriedDays} days{task.carriedDays > 3 && !['completed', 'cancelled'].includes(task.status) ? ' · >3 days' : ''}</td><td style={{ whiteSpace: 'pre-wrap' }}>{details(task)[4]}</td></tr>)}</tbody></table></div></article>)}</>}
  </section>;
}

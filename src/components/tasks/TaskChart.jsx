import { useState } from 'react';
import { combineCards } from './DailyReportCards';

const share = (n, total) => Math.round((n / total) * 100);

/**
 * The six boxes above the list, as a picture.
 *
 * The boxes overlap: Pending is part of Balance, and Carry forward and New Today
 * are the same tasks counted by where they came from. So the ring shows where
 * the work stands and the bar where it came from, each adding up to All Tasks.
 */
export default function TaskChart({ ledger }) {
  const [over, setOver] = useState(null);
  if (!ledger?.cards) return null;
  const day = combineCards(ledger.cards);
  const total = day.totalWorkload || day.assigned;
  const parts = [
    { key: 'completed', label: 'Completed', n: day.completed },
    { key: 'pending', label: 'Pending', n: day.pending },
    { key: 'open', label: 'Other open work', n: day.closingBalance - day.pending },
    { key: 'cancelled', label: 'Cancelled', n: day.cancelled },
  ].filter((p) => p.n > 0 || ['completed', 'pending', 'open'].includes(p.key));
  const drawn = parts.filter((p) => p.n > 0);
  const shown = parts.find((p) => p.key === over);
  let start = 0;

  return (
    <section className="card task-chart" aria-label="Task chart" data-testid="task-chart">
      <strong>Task summary</strong>
      <svg viewBox="0 0 120 120" role="img" aria-label={`All Tasks ${total}: ${parts.map((p) => `${p.label} ${p.n}`).join(', ')}`}>
        <circle className="task-chart-track" cx="60" cy="60" r="48" />
        {drawn.map((p) => {
          const size = (p.n / total) * 100;
          const from = start;
          start += size;
          // A sliver of background between neighbours, but never the whole of a small slice.
          const gap = drawn.length > 1 ? Math.min(0.7, size / 3) : 0;
          return (
            <circle key={p.key} data-testid={`slice-${p.key}`} className={`task-chart-slice is-${p.key}${over && over !== p.key ? ' is-dim' : ''}`}
              cx="60" cy="60" r="48" pathLength="100" strokeDasharray={`${size - gap} ${100 - size + gap}`} strokeDashoffset={-from}
              transform="rotate(-90 60 60)" onMouseEnter={() => setOver(p.key)} onMouseLeave={() => setOver(null)} />
          );
        })}
        <text x="60" y="62" className="task-chart-number">{shown ? shown.n : total}</text>
        <text x="60" y="77" className="task-chart-name">{shown ? shown.label : 'All Tasks'}</text>
      </svg>
      <ul>
        {parts.map((p) => (
          <li key={p.key} onMouseEnter={() => setOver(p.key)} onMouseLeave={() => setOver(null)}>
            <i className={`is-${p.key}`} /><span>{p.label}</span><b>{p.n}</b><small>{total ? `${share(p.n, total)}%` : '—'}</small>
          </li>
        ))}
      </ul>
      <p>Balance: <b>{day.closingBalance}</b> (Pending + other open work)</p>
      {total > 0 && (
        <div className="task-chart-bar" aria-hidden="true">
          {day.incomingCarry > 0 && <span className="is-carried" style={{ flexGrow: day.incomingCarry }} />}
          {day.newlyAssigned > 0 && <span className="is-new" style={{ flexGrow: day.newlyAssigned }} />}
        </div>
      )}
      <ul>
        <li><i className="is-carried" /><span>Carry forward</span><b>{day.incomingCarry}</b><small>{total ? `${share(day.incomingCarry, total)}%` : '—'}</small></li>
        <li><i className="is-new" /><span>New Today</span><b>{day.newlyAssigned}</b><small>{total ? `${share(day.newlyAssigned, total)}%` : '—'}</small></li>
      </ul>
    </section>
  );
}

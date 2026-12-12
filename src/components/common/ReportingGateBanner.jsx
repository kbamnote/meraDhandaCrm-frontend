/**
 * The banner somebody sees when their previous day's report is owed.
 *
 * The gate itself refuses writes on the server. This is what makes that
 * comprehensible: without it the app simply starts failing, and a person
 * who does not know why assumes it is broken and rings somebody.
 *
 * It is shown, never enforced here — a banner is not a security control,
 * and the server does not trust the client to draw it.
 */
import { useEffect, useState } from 'react';
import { dailyTasksApi } from '../../services/api';

export default function ReportingGateBanner({ onGoToReport }) {
  const [st, setSt] = useState(null);

  useEffect(() => {
    let alive = true;
    dailyTasksApi.reportingGate()
      .then((r) => { if (alive) setSt(r); })
      // Silent: a gate whose status cannot be read must not itself become
      // an error message on every screen.
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  if (!st || !st.blocked) return null;

  return (
    <div data-testid="gate-banner"
      style={{
        // The theme's own amber pair, which the midnight theme flips.
        // Hardcoded light colours here would be unreadable in dark mode.
        background: 'var(--amber-light)', color: 'var(--amber)',
        border: '1px solid var(--amber)', borderRadius: 9,
        padding: '10px 13px', marginBottom: 12, fontSize: 13.5,
      }}>
      <b>Your work report for {st.forDate} is still pending.</b>
      <div style={{ marginTop: 3 }}>
        You can carry on reading, and your attendance is recorded. Saving new
        work is held until that report is in. Ask a manager if today is an
        exception.
      </div>
      {onGoToReport && (
        <button type="button" className="btn btn-xs" data-testid="gate-goto"
          style={{ marginTop: 8 }} onClick={onGoToReport}>
          File it now
        </button>
      )}
    </div>
  );
}

/**
 * The popup that tells the accountant what needs chasing (#17).
 *
 * Deliberately restrained, because a popup that fires on every page load is
 * a popup people learn to dismiss without reading:
 *
 *  - off until a manager switches it on
 *  - only for people whose job this is
 *  - once per day per person, remembered locally
 *  - says nothing at all when there is nothing to chase
 *
 * It names the money and the worst case, then gets out of the way. The real
 * work happens on the Payment Follow-ups page.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { paymentRemindersApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const CHASE_ROLES = ['owner', 'admin', 'superadmin', 'manager', 'accountant', 'cashier'];
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });

/** One reminder per person per day. */
const seenKey = (uid) => `pr-popup-seen:${uid}:${new Date().toISOString().slice(0, 10)}`;

/*
 * Storage can be absent or refused — private browsing, a locked-down
 * device, an embedded webview. Losing the once-a-day memory is a small
 * annoyance; throwing here would take the whole layout down with it.
 */
const store = () => { try { return window.localStorage; } catch { return null; } };
const seen = (uid) => { try { return !!store()?.getItem(seenKey(uid)); } catch { return false; } };
const markSeen = (uid) => { try { store()?.setItem(seenKey(uid), '1'); } catch { /* not worth caring about */ } };

export default function PaymentReminderPopup() {
  const { profile, user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const uid = user?.uid;
    if (!uid || !CHASE_ROLES.includes(profile?.role)) return;
    if (seen(uid)) return;

    let alive = true;
    paymentRemindersApi.list()
      .then((d) => {
        if (!alive) return;
        // The manager's switch decides whether this appears at all.
        if (!d.settings?.popupEnabled) return;
        if (!d.todayCount) return;   // nothing to chase: stay silent
        setData(d);
        setShow(true);
      })
      .catch(() => {});   // a failed load must never block the app
    return () => { alive = false; };
  }, [profile, user]);

  const close = () => {
    if (user?.uid) markSeen(user.uid);
    setShow(false);
  };

  if (!show || !data) return null;

  const worst = data.rows.find((r) => !r.snoozedUntil && r.daysOverdue > 0);

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 80,
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
    }} data-testid="pr-popup">
      <div style={{
        background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 14,
        padding: 20, width: 'min(420px, 100%)',
      }}>
        <div style={{ fontSize: 28 }}>📞</div>
        <h3 style={{ margin: '6px 0 2px', fontSize: 17 }}>
          {data.todayCount} {data.todayCount === 1 ? 'bill needs' : 'bills need'} chasing
        </h3>
        <p style={{ fontSize: 13, color: 'var(--text3)', marginTop: 0 }}>
          <strong style={{ color: 'var(--red)' }}>{inr(data.summary.overdueDue)}</strong> is overdue
          across {data.summary.overdueCount} bills.
        </p>

        {worst && (
          <div style={{
            background: 'var(--surface2)', borderRadius: 8, padding: 10,
            fontSize: 12.5, marginBottom: 14,
          }} data-testid="pr-popup-worst">
            Oldest: <strong>{worst.clientName}</strong> — {inr(worst.due)}, {worst.daysOverdue} days late
            {worst.dueDateSource === 'assumed' && (
              <div style={{ color: 'var(--amber)', fontSize: 11, marginTop: 3 }}>
                No agreed due date on this bill — the date is our assumption.
              </div>
            )}
          </div>
        )}

        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn" data-testid="pr-popup-later" onClick={close}>Later</button>
          <button className="btn btn-primary" data-testid="pr-popup-open"
            onClick={() => { close(); navigate('/accounting/payment-reminders'); }}>
            Open the list
          </button>
        </div>
      </div>
    </div>
  );
}

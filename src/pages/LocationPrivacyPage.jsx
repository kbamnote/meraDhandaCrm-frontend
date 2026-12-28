import Icon from '../components/common/Icon';
/**
 * "Who has looked at where I was?" (#13)
 *
 * Two audiences on one page, because they are two sides of the same fact:
 *
 *  - Every tracked employee sees the notice, their own consent, and the
 *    full log of who opened their location and when. This is theirs by
 *    right and needs no permission.
 *
 *  - Management additionally sees who has accepted the notice, and can set
 *    the working hours and whether consent is required at all.
 *
 * Putting the employee's view first is deliberate. A privacy screen that
 * opens on the management controls tells you whose screen it really is.
 */
import { useEffect, useState, useCallback } from 'react';
import { locationPrivacyApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { showToast } from '../components/common/toast';

const ADMIN_ROLES = ['owner', 'admin', 'superadmin'];
const WATCH_ROLES = [...ADMIN_ROLES, 'manager', 'floor_manager'];

const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, padding: 16, marginBottom: 14 };
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export default function LocationPrivacyPage() {
  const { profile } = useAuth();
  const isAdmin = ADMIN_ROLES.includes(profile?.role);
  const canWatch = WATCH_ROLES.includes(profile?.role);

  const [notice, setNotice] = useState(null);
  const [log, setLog] = useState(null);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [n, l] = await Promise.all([locationPrivacyApi.notice(), locationPrivacyApi.accessLog()]);
      setNotice(n); setLog(l);
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not load', 'error');
    }
    if (canWatch) locationPrivacyApi.consentStatus().then(setStatus).catch(() => {});
  }, [canWatch]);

  useEffect(() => { load(); }, [load]);

  const setConsent = async (given) => {
    if (!given && !window.confirm(
      'Withdraw your consent?\n\n'
      + 'Where the shop requires consent, your location will stop being visible to management. '
      + 'Your manager will be able to see that you have withdrawn it.',
    )) return;
    setBusy(true);
    try {
      await locationPrivacyApi.setConsent(given);
      showToast(given ? 'Thank you — recorded' : 'Consent withdrawn', 'success');
      await load();
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not save', 'error');
    } finally { setBusy(false); }
  };

  const saveSetting = async (patch) => {
    try {
      const r = await locationPrivacyApi.saveSettings(patch);
      setStatus((s) => (s ? { ...s, settings: r.settings } : s));
      showToast('Saved', 'success');
      await load();
    } catch (e) { showToast(e.response?.data?.error || 'Could not save', 'error'); }
  };

  if (!notice) return <div style={{ padding: 24, color: 'var(--text3)' }}>Loading…</div>;

  return (
    <div style={{ padding: 16, maxWidth: 820, margin: '0 auto' }}>
      <div className="ui-head">
        <h1 className="crm-page-title"><Icon name="MapPin" className="crm-icon-inline" /> Location & Privacy</h1>
        <p style={{ fontSize: 13, color: 'var(--text3)', marginTop: 0 }}>
          What is recorded about where you are, and who has looked at it.
        </p>
      </div>

      {!notice.tracked && (
        <div style={{ ...card, background: 'var(--green-light)', borderColor: 'var(--border)', fontSize: 13 }} data-testid="not-tracked">
          <strong>Your location is not being recorded.</strong> This page is here so you can check that for yourself,
          and see straight away if it ever changes.
        </div>
      )}

      <div style={card}>
        <h3 style={{ fontSize: 15, marginTop: 0 }}>The notice</h3>
        <pre data-testid="notice-text" style={{
          whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 13,
          lineHeight: 1.65, color: 'var(--text)', margin: 0,
        }}>{notice.text}</pre>

        <div style={{ borderTop: '1px solid var(--border)', marginTop: 14, paddingTop: 12 }}>
          {notice.consent.current ? (
            <div className="flex" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 13, color: 'var(--green)' }} data-testid="consent-given">
                ✓ You accepted this on {when(notice.consent.at)}
              </span>
              <button className="btn" data-testid="withdraw-consent" onClick={() => setConsent(false)} disabled={busy}>
                Withdraw consent
              </button>
            </div>
          ) : (
            <div className="flex" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 13, color: notice.settings.requireConsent ? 'var(--amber)' : 'var(--text3)' }} data-testid="consent-pending">
                {notice.consent.given && !notice.consent.current
                  ? 'The wording has changed since you last accepted it.'
                  : 'You have not accepted this notice yet.'}
              </span>
              <button className="btn btn-primary" data-testid="give-consent" onClick={() => setConsent(true)} disabled={busy}>
                I have read and accept this
              </button>
            </div>
          )}
        </div>
      </div>

      <div style={card}>
        <h3 style={{ fontSize: 15, marginTop: 0 }}>
          Who has looked at your location{log ? ` (${log.count})` : ''}
        </h3>
        {!log || log.rows.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text3)' }} data-testid="log-empty">
            Nobody has looked at your location.
          </p>
        ) : (
          <div style={{ maxHeight: 340, overflowY: 'auto' }}>
            {log.rows.map((r, i) => (
              <div key={i} data-testid="log-row" style={{
                display: 'flex', justifyContent: 'space-between', gap: 10,
                padding: '7px 0', borderBottom: '1px solid var(--border)', fontSize: 13,
              }}>
                <span>
                  <strong>{r.watcherName}</strong>
                  <span style={{ color: 'var(--text3)' }}>
                    {r.kind === 'history'
                      ? ` opened your route${r.forDate ? ` for ${r.forDate}` : ''}`
                      : ' saw you on the map'}
                  </span>
                </span>
                <span style={{ color: 'var(--text3)', whiteSpace: 'nowrap' }}>{when(r.at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {canWatch && status && (
        <div style={card}>
          <h3 style={{ fontSize: 15, marginTop: 0 }}>Team — who has accepted</h3>
          {status.rows.length === 0 ? (
            <p style={{ fontSize: 13, color: 'var(--text3)' }}>Nobody is being tracked.</p>
          ) : status.rows.map((r) => (
            <div key={r.userId} data-testid="consent-row" style={{
              display: 'flex', justifyContent: 'space-between',
              padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13,
            }}>
              <span>{r.name} <span style={{ color: 'var(--text3)' }}>{r.role}</span></span>
              <span style={{ color: r.current ? 'var(--green)' : 'var(--amber)' }}>
                {r.current ? `✓ accepted ${when(r.at)}` : (r.given ? 'accepted an older notice' : 'not accepted')}
              </span>
            </div>
          ))}

          {isAdmin && (
            <div style={{ borderTop: '1px solid var(--border)', marginTop: 14, paddingTop: 12 }}>
              <strong style={{ fontSize: 13 }}>Settings</strong>
              <div className="flex" style={{ gap: 14, flexWrap: 'wrap', marginTop: 8, alignItems: 'flex-end' }}>
                <div>
                  <label style={{ fontSize: 11, color: 'var(--text3)', display: 'block' }}>Working hours from</label>
                  <input className="input" type="time" data-testid="work-start" defaultValue={status.settings.workStart}
                    style={{ width: 120 }} onBlur={(e) => saveSetting({ workStart: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: 11, color: 'var(--text3)', display: 'block' }}>to</label>
                  <input className="input" type="time" data-testid="work-end" defaultValue={status.settings.workEnd}
                    style={{ width: 120 }} onBlur={(e) => saveSetting({ workEnd: e.target.value })} />
                </div>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" data-testid="enforce-hours" checked={status.settings.enforceHours}
                    onChange={(e) => saveSetting({ enforceHours: e.target.checked })} />
                  Hide locations outside these hours
                </label>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" data-testid="require-consent" checked={status.settings.requireConsent}
                    onChange={(e) => saveSetting({ requireConsent: e.target.checked })} />
                  Require consent before showing anyone
                </label>
              </div>
              {status.settings.requireConsent && status.rows.some((r) => !r.current) && (
                <div style={{ fontSize: 12, color: 'var(--amber)', marginTop: 10 }} data-testid="consent-warning">
                  Consent is required, and {status.rows.filter((r) => !r.current).length} of {status.rows.length} have
                  not accepted — their locations are hidden from everyone until they do.
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

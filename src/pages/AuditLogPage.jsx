/**
 * Audit Log — read-only viewer of tenant audit events (auditApi.list).
 * Fetch-on-mount + a Refresh button + an Action filter (catalog + All) that
 * re-fetches. Renders a table: Time, Actor, Action (badge), Summary, Target.
 * Super Admin module — REST fetch only (no realtime).
 */
import { IconLabel } from '../components/common/Icon';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { auditApi } from '../services/api';
import { useT } from '../i18n/LanguageContext';

const ACTIONS = [
  'user.create', 'role.change', 'user.update',
  'apikey.create', 'apikey.revoke',
  'webhook.create', 'webhook.delete',
  'domain.set', 'domain.verify',
  'referral.signup',
  'invoice.create', 'invoice.payment', 'invoice.void',
  'credit_note.create', 'debit_note.create',
  'expense.create', 'expense.update', 'expense.delete',
  'purchase.receive',
  'voucher.create', 'voucher.delete', 'opening_balance.post',
  'recon.statement', 'recon.match', 'recon.unmatch', 'recon.automatch',
  'tds.create', 'tds.delete',
];

// badge tone per action group
const ACTION_TONE = {
  'user.create': 'badge-green',
  'role.change': 'badge-amber',
  'user.update': 'badge-blue',
  'apikey.create': 'badge-green',
  'apikey.revoke': 'badge-red',
  'webhook.create': 'badge-green',
  'webhook.delete': 'badge-red',
  'domain.set': 'badge-blue',
  'domain.verify': 'badge-green',
  'referral.signup': 'badge-amber',
  'invoice.create': 'badge-blue',
  'invoice.payment': 'badge-green',
  'invoice.void': 'badge-red',
  'credit_note.create': 'badge-amber',
  'debit_note.create': 'badge-amber',
  'expense.create': 'badge-blue',
  'expense.update': 'badge-amber',
  'expense.delete': 'badge-red',
  'purchase.receive': 'badge-green',
  'voucher.create': 'badge-blue',
  'voucher.delete': 'badge-red',
  'opening_balance.post': 'badge-green',
  'recon.statement': 'badge-blue',
  'recon.match': 'badge-green',
  'recon.unmatch': 'badge-amber',
  'recon.automatch': 'badge-green',
  'tds.create': 'badge-amber',
  'tds.delete': 'badge-red',
};

const S = {
  title:   { en: '📜 Audit Log', hi: '📜 ऑडिट लॉग', hinglish: '📜 Audit Log', gu: '📜 ઓડિટ લોગ', mr: '📜 ऑडिट लॉग', mwr: '📜 ऑडिट लॉग' },
  refresh: { en: 'Refresh', hi: 'रिफ्रेश', hinglish: 'Refresh', gu: 'રિફ્રેશ', mr: 'रिफ्रेश', mwr: 'रिफ्रेश' },
  all:     { en: 'All actions', hi: 'सभी एक्शन', hinglish: 'All actions', gu: 'બધી ક્રિયાઓ', mr: 'सर्व क्रिया', mwr: 'सगळी एक्शन' },
  time:    { en: 'Time', hi: 'समय', hinglish: 'Time', gu: 'સમય', mr: 'वेळ', mwr: 'टैम' },
  actor:   { en: 'Actor', hi: 'एक्टर', hinglish: 'Actor', gu: 'કર્તા', mr: 'कर्ता', mwr: 'एक्टर' },
  action:  { en: 'Action', hi: 'एक्शन', hinglish: 'Action', gu: 'ક્રિયા', mr: 'क्रिया', mwr: 'एक्शन' },
  summary: { en: 'Summary', hi: 'सारांश', hinglish: 'Summary', gu: 'સારાંશ', mr: 'सारांश', mwr: 'सारांश' },
  target:  { en: 'Target', hi: 'टारगेट', hinglish: 'Target', gu: 'લક્ષ્ય', mr: 'लक्ष्य', mwr: 'टारगेट' },
  none:    { en: 'No audit events yet.', hi: 'अभी कोई ऑडिट इवेंट नहीं।', hinglish: 'Abhi koi audit event nahi.', gu: 'હજુ કોઈ ઓડિટ ઇવેન્ટ નથી.', mr: 'अद्याप ऑडिट इव्हेंट नाही.', mwr: 'अजे कोई ऑडिट इवेंट कोनी।' },
};

export default function AuditLogPage() {
  const t = useT(S);
  const { profile } = useAuth();
  const allowed = ['owner', 'admin', 'superadmin'].includes(profile?.role);
  const [params, setParams] = useSearchParams();
  const actorId = params.get('actorId') || '';
  const [staff, setStaff] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [action, setAction] = useState('');
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => setRevision(value => value + 1);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    auditApi.staff().then(data => { if (active) setStaff(data.staff || []); }).catch(() => { if (active) setError('Could not load staff. Please retry.'); });
    return () => { active = false; };
  }, [allowed, revision]);
  useEffect(() => {
    if (!allowed || !actorId) { setRows(null); return; }
    let active = true;
    setBusy(true);
    setRows(null); setError('');
    auditApi.list({ limit: 200, action: action || undefined, actorId })
      .then(r => { if (active) setRows(Array.isArray(r) ? r : r?.rows || []); })
      .catch(() => { if (active) setError('Could not load this employee’s activity. Please retry.'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [allowed, action, actorId, revision]);
  const selectActor = id => setParams(previous => { const next = new URLSearchParams(previous); if (id) next.set('actorId', id); else next.delete('actorId'); return next; });
  if (!allowed) return <div className="card">Only authorized administrators can view staff activity.</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="crm-page-title"><IconLabel label={t('title')} /></h2>
        <div className="flex gap-2 items-center">
          <select className="input btn-sm" style={{ width: 'auto' }} value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">{t('all')}</option>
            {ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <button className="btn btn-ghost btn-sm" onClick={load} disabled={busy}>{busy ? '…' : t('refresh')}</button>
        </div>
      </div>
      {error && <div className="card" role="alert">{error} <button className="btn" onClick={load}>Retry</button></div>}
      {!actorId ? <>
        <p style={{ color: 'var(--text2)' }}>Choose a staff member to see only their recorded activity.</p>
        <input className="input" aria-label="Search staff activity" placeholder="Search staff or designation…" value={search} onChange={event => setSearch(event.target.value)} style={{ margin: '12px 0 18px', maxWidth: 420 }} />
        {!staff && !error && <p role="status">Loading staff…</p>}
        <div className="audit-staff-grid">
          {(staff || []).filter(person => `${person.name} ${person.customRole || ''} ${person.employeeId || ''}`.toLowerCase().includes(search.trim().toLowerCase())).map(person => <button className="card audit-staff-card" key={person.id} onClick={() => selectActor(person.id)}>
            <b style={{ fontSize: 16 }}>{person.name || person.employeeId || person.id}</b>
            <span>{person.customRole || person.role}</span>
            <span style={{ fontSize: 12, color: 'var(--text2)' }}>{person.employeeId || person.id}{person.active === false ? ' · Inactive' : ''}</span>
            <span style={{ color: 'var(--blue)' }}>View activity →</span>
          </button>)}
          <button className="card audit-staff-card" onClick={() => selectActor('system')}><b>System activity</b><span>Automated events without a staff actor</span></button>
        </div>
      </> : <>
      <div className="flex items-center gap-2" style={{ marginBottom: 16 }}><button className="btn btn-outline btn-sm" onClick={() => selectActor('')}>← All staff</button><b>{actorId === 'system' ? 'System activity' : staff?.find(person => person.id === actorId)?.name || 'Staff activity'}</b><span style={{ color: 'var(--text2)', fontSize: 12 }}>Latest 200 matching recorded events</span></div>
      {!rows && !error ? (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>…</div>
      ) : rows && !rows.length ? (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>{t('none')}</div>
      ) : rows ? (
        <div className="card" style={{ overflowX: 'auto', padding: 0 }}>
          <table className="crm-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>{t('time')}</th>
                <th>{t('actor')}</th>
                <th>{t('action')}</th>
                <th>{t('summary')}</th>
                <th>{t('target')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row._id || `${row.ts}-${row.action}`}>
                  <td style={{ whiteSpace: 'nowrap', fontSize: 12, color: 'var(--text2)' }}>
                    {row.ts ? new Date(row.ts).toLocaleString() : '—'}
                  </td>
                  <td style={{ fontSize: 13 }}>{row.actorName || row.actorId || '—'}</td>
                  <td><span className={`badge ${ACTION_TONE[row.action] || 'badge-blue'}`}>{row.action || '—'}</span></td>
                  <td style={{ fontSize: 13, color: 'var(--text2)' }}>{row.summary || '—'}</td>
                  <td style={{ fontSize: 12, color: 'var(--text3)' }}>
                    {row.targetType ? `${row.targetType}${row.targetId ? ` · ${row.targetId}` : ''}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      </>}
    </div>
  );
}

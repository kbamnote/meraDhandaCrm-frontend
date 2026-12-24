/**
 * Machine History: a block for every machine, and inside each block only that
 * machine's own history and its QR code.
 *
 * The QR is drawn IN THE BROWSER. Asking an outside site for the picture would
 * hand it the code that opens this machine's service form.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { machineAdminApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useT } from '../i18n/LanguageContext';
import { showToast } from '../components/common/toast';
import Icon from '../components/common/Icon';
import MachineEntryForm from '../components/machines/MachineEntryForm';
import MachineRecord from '../components/machines/MachineRecord';
import { KINDS, MACHINE_TEXT, statusKey } from '../components/machines/text';

const STATUS_TONE = { down: 'badge-red', maintenance: 'badge-amber', idle: 'badge-gray' };
const escapeHtml = (s) => String(s || '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const detailLine = (m) => [m.number, m.type, m.model, m.location || m.dept].filter(Boolean).join(' · ');

function Status({ value }) {
  const t = useT(MACHINE_TEXT);
  return <span className={`badge ${STATUS_TONE[value] || 'badge-green'}`}>{t(statusKey(value))}</span>;
}

function Box({ label, value, note, color }) {
  return (
    <div className="card" style={{ padding: 14 }}>
      <div className="crm-stat-label">{label}</div>
      <div className="crm-stat-value" style={{ marginTop: 4, color: color || 'var(--text)' }}>{value}</div>
      {note ? <div style={{ fontSize: 12, color, marginTop: 4 }}>{note}</div> : null}
    </div>
  );
}

function Failed({ onRetry }) {
  const t = useT(MACHINE_TEXT);
  return <div className="card" role="alert"><p style={{ marginBottom: 12 }}>{t('failed')}</p><button className="btn btn-outline btn-sm" onClick={onRetry}>{t('retry')}</button></div>;
}

/** Codes for outside engineers, read out by the office while no SMS is set up. */
function EngineerCodes() {
  const t = useT(MACHINE_TEXT);
  const [codes, setCodes] = useState(null);
  const load = () => machineAdminApi.otpOutbox().then((r) => setCodes(r.codes || [])).catch(() => showToast(t('failed'), 'error'));
  return (
    <>
      <button className="btn btn-outline btn-sm" data-testid="engineer-codes" onClick={load}><Icon name="KeyRound" /> {t('codes')}</button>
      {codes ? (
        <div className="card" style={{ flexBasis: '100%' }}>
          <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 8 }}>{t('codesHelp')}</p>
          {codes.length ? codes.map((c) => (
            <div key={c.id} data-testid="outbox-row" style={{ padding: '4px 0' }}><strong>{c.code}</strong> · {c.vendorName || c.mobile} · {c.machineName}</div>
          )) : t('codesNone')}
        </div>
      ) : null}
    </>
  );
}

function MachineQr({ machine, onChanged }) {
  const t = useT(MACHINE_TEXT);
  const [svg, setSvg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setSvg('');
    if (machine.hasQr) {
      machineAdminApi.getQr(machine.id)
        .then((r) => QRCode.toString(`${window.location.origin}/service/${r.token}`, { type: 'svg', margin: 1, width: 220 }))
        .then((s) => { if (live) setSvg(s); })
        .catch(() => {});
    }
    return () => { live = false; };
  }, [machine]);

  const act = async (ask, work, done) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(true);
    try { await work(machine.id); showToast(done, 'success'); await onChanged(); } catch (e) {
      showToast(e.response?.data?.error || t('saveFailed'), 'error');
    } finally { setBusy(false); }
  };
  const print = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<html><head><title>${escapeHtml(machine.name)}</title></head>
      <body style="font-family:system-ui;text-align:center;padding:30px">
        <h2 style="margin:0 0 4px">${escapeHtml(machine.name)}</h2>
        <div style="font-size:14px;margin-bottom:14px">${escapeHtml(machine.number)}</div>
        ${svg}
        <p style="font-size:14px;max-width:300px;margin:14px auto 0">${escapeHtml(t('qrScanLine'))}</p>
      </body></html>`);
    w.document.close();
    w.print();
  };
  return (
    <div className="card machine-qr" data-testid="machine-qr">
      {svg ? <div className="machine-qr-code" data-testid="qr-image" dangerouslySetInnerHTML={{ __html: svg }} /> : null}
      <div style={{ flex: 1, minWidth: 220 }}>
        <h3 style={{ marginBottom: 6 }}>{t('qrTitle')}</h3>
        <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 12 }}>{t('qrHelp')}</p>
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
          {machine.hasQr ? (
            <>
              <button className="btn btn-primary btn-sm" data-testid="print-qr" disabled={!svg} onClick={print}><Icon name="Printer" /> {t('qrPrint')}</button>
              <button className="btn btn-outline btn-sm" data-testid="new-qr" disabled={busy} onClick={() => act(t('qrNewAsk'), machineAdminApi.issueQr, t('qrDone'))}>{t('qrNew')}</button>
              <button className="btn btn-ghost btn-sm" data-testid="stop-qr" disabled={busy} onClick={() => act(t('qrStopAsk'), machineAdminApi.revokeQr, t('qrStopped'))}>{t('qrStop')}</button>
            </>
          ) : (
            <button className="btn btn-primary btn-sm" data-testid="make-qr" disabled={busy} onClick={() => act('', machineAdminApi.issueQr, t('qrDone'))}>{t('qrMake')}</button>
          )}
        </div>
      </div>
    </div>
  );
}

function OneMachine({ id, onBack }) {
  const t = useT(MACHINE_TEXT);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState('all');
  const [adding, setAdding] = useState('');
  const load = useCallback(() => {
    setFailed(false);
    return machineAdminApi.history(id).then(setData).catch(() => setFailed(true));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const back = <button className="btn btn-ghost btn-sm" data-testid="back" onClick={onBack}><Icon name="ArrowLeft" /> {t('back')}</button>;
  if (failed) return <div className="crm-stack">{back}<Failed onRetry={load} /></div>;
  if (!data) return <div className="crm-stack">{back}<div>{t('loading')}</div></div>;
  const { machine: m, records } = data;
  const count = (k) => (k === 'all' ? records.length : records.filter((r) => r.kind === k).length);
  const shown = kind === 'all' ? records : records.filter((r) => r.kind === kind);
  const kinds = ['all', ...KINDS, ...(count('note') ? ['note'] : [])];
  return (
    <div className="crm-stack">
      <div>{back}</div>
      <div className="flex" style={{ justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <h1 className="crm-page-title" data-testid="machine-title">{m.name}</h1>
          <div style={{ color: 'var(--text2)', marginTop: 4 }}>{detailLine(m)}</div>
        </div>
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-outline" data-testid="report-breakdown" onClick={() => setAdding('breakdown')}><Icon name="TriangleAlert" /> {t('report')}</button>
          <button className="btn btn-primary" data-testid="add-entry" onClick={() => setAdding('maintenance')}><Icon name="Plus" /> {t('add')}</button>
        </div>
      </div>
      <div className="crm-box-grid">
        <Box label={t('status')} value={t(statusKey(m.status))} color={m.status === 'down' ? 'var(--red)' : undefined} />
        <Box label={t('last')} value={m.lastDate || '—'} />
        <Box label={t('next')} value={m.nextDate || '—'} note={m.overdue ? t('overdue') : ''} color={m.overdue ? 'var(--red)' : undefined} />
        <Box label={t('breakdowns')} value={count('breakdown')} />
      </div>
      {data.canManageQr ? <MachineQr machine={m} onChanged={load} /> : null}
      <div className="card">
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
          {kinds.map((k) => (
            <button key={k} className={`btn btn-sm ${k === kind ? 'btn-primary' : 'btn-outline'}`} aria-pressed={k === kind} data-testid={`show-${k}`} onClick={() => setKind(k)}>
              {t(`k_${k}`)} ({count(k)})
            </button>
          ))}
        </div>
        {shown.length ? shown.map((r) => <MachineRecord key={r.id} r={r} />) : <p style={{ color: 'var(--text2)', marginTop: 12 }}>{t('emptyKind')}</p>}
      </div>
      {adding ? (
        <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 900, display: 'flex' }}>
          <div className="card" role="dialog" aria-label={m.name} style={{ width: '100%', maxWidth: 560 }}>
            <h3 style={{ marginBottom: 14 }}>{m.name}</h3>
            <MachineEntryForm machine={m} kind={adding} onCancel={() => setAdding('')}
              onSaved={() => { setAdding(''); showToast(t('saved'), 'success'); load(); }} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AllMachines({ onOpen }) {
  const t = useT(MACHINE_TEXT);
  const { profile, hasRole } = useAuth();
  const canEdit = hasRole('admin', 'superadmin', 'owner') || !!profile?.permissions?.['machines.write'];
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const load = useCallback(() => {
    setFailed(false);
    machineAdminApi.list().then(setData).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  const find = q.trim().toLowerCase();
  const machines = (data?.machines || []).filter((m) => !find || `${m.name} ${detailLine(m)}`.toLowerCase().includes(find));
  return (
    <div className="crm-stack">
      <div className="flex" style={{ justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <h1 className="crm-page-title">{t('title')}</h1>
          <p style={{ color: 'var(--text2)', marginTop: 4 }}>{t('intro')}</p>
        </div>
        {canEdit ? <Link className="btn btn-outline" to="/machines"><Icon name="Settings" /> {t('manage')}</Link> : null}
      </div>
      <div className="flex" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="input" style={{ maxWidth: 320 }} type="search" placeholder={t('search')} aria-label={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        {data?.canManageQr ? <EngineerCodes /> : null}
      </div>
      {failed ? <Failed onRetry={load} /> : !data ? <div>{t('loading')}</div> : (
        <>
          {machines.length ? (
            <div className="crm-box-grid" style={{ '--box-min': '270px' }}>
              {machines.map((m) => (
                <button key={m.id} type="button" className="card machine-block" data-testid="machine-block" onClick={() => onOpen(m.id)}>
                  <span className="flex" style={{ justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                    <span style={{ fontSize: 16, fontWeight: 700 }}>{m.name}</span><Status value={m.status} />
                  </span>
                  <span style={{ color: 'var(--text2)', fontSize: 13, minHeight: 18 }}>{detailLine(m)}</span>
                  <span className="machine-facts">
                    <span><span>{t('last')}</span><b>{m.lastDate || '—'}</b></span>
                    <span><span>{t('next')}</span><b style={m.overdue ? { color: 'var(--red)' } : undefined}>{m.nextDate || '—'}{m.overdue ? ` · ${t('overdue')}` : ''}</b></span>
                    <span><span>{t('breakdowns')}</span><b>{m.breakdowns}</b></span>
                    <span><span>{t('entries')}</span><b>{m.entries}</b></span>
                  </span>
                  <span style={{ fontSize: 12, color: m.hasQr ? 'var(--green)' : 'var(--text3)' }}>{t(m.hasQr ? 'qrReady' : 'qrMissing')}</span>
                </button>
              ))}
            </div>
          ) : <div className="card">{t(find ? 'noMatch' : 'none')}</div>}
          {data.older?.length && !find ? (
            <details className="card" data-testid="older">
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t('older')} ({data.older.length})</summary>
              {data.older.map((r) => <MachineRecord key={r.id} r={r} showMachine />)}
            </details>
          ) : null}
        </>
      )}
    </div>
  );
}

export default function MachineHistoryPage() {
  const [params, setParams] = useSearchParams();
  const id = params.get('machine');
  return id
    ? <OneMachine key={id} id={id} onBack={() => setParams({})} />
    : <AllMachines onOpen={(m) => setParams({ machine: m })} />;
}

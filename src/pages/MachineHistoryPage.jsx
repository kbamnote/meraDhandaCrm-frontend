/**
 * Machine History: a block for every machine, and inside each block only that
 * machine's own history and its QR code.
 *
 * The QR is drawn IN THE BROWSER. Asking an outside site for the picture would
 * hand it the code that opens this machine's service form.
 */
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { machineAdminApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useT } from '../i18n/LanguageContext';
import { showToast } from '../components/common/toast';
import Icon from '../components/common/Icon';
import MachineEntryForm from '../components/machines/MachineEntryForm';
import MachineRecord from '../components/machines/MachineRecord';
import { KINDS, MACHINE_TEXT, fill, statusKey } from '../components/machines/text';
import MachineAssetForm, { ANYONE } from '../components/machines/MachineAssetForm';
import { CategoryFilter, MaintenanceTabs, inCategory, maintenanceOf, useCategoryName, useMaintenanceTab } from '../components/machines/Category';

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
  const [delivery, setDelivery] = useState(null);
  const load = () => machineAdminApi.otpOutbox()
    .then((r) => { setCodes(r.codes || []); setDelivery(r.delivery || null); })
    .catch(() => showToast(t('failed'), 'error'));
  return (
    <>
      <button className="btn btn-outline btn-sm" data-testid="engineer-codes" onClick={load}><Icon name="KeyRound" /> {t('codes')}</button>
      {codes ? (
        <div className="card" style={{ flexBasis: '100%' }}>
          <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 8 }}>{t('codesHelp')}</p>
          {/*
            * Said once, at the top: whether codes are being emailed at all.
            * Without it a short list looks like a quiet system rather than an
            * unconfigured one, and nobody goes looking for the setting.
            */}
          {delivery ? (
            <p data-testid="delivery-note" style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 10 }}>{delivery.note}</p>
          ) : null}
          {codes.length ? codes.map((c) => (
            <div key={c.id} data-testid="outbox-row" style={{ padding: '4px 0' }}>
              <strong>{c.code}</strong> · {c.vendorName || c.mobile} · {c.machineName}
              {/*
                * An emailed code needs nothing from the office; one that fell
                * through to the outbox needs a phone call. Showing which is
                * which is the difference between a list and a to-do list.
                */}
              {c.channel === 'whatsapp' ? (
                <span data-testid="sent-wa" style={{ marginLeft: 8, fontSize: 11, color: 'var(--text3)' }}>
                  {t('codeSentWa')}{c.sentTo ? ` · ${c.sentTo}` : ''}
                </span>
              ) : (
                <span data-testid="needs-call" style={{ marginLeft: 8, fontSize: 11, color: 'var(--amber, #B45309)', fontWeight: 600 }}>
                  {t('codeReadOut')}
                </span>
              )}
            </div>
          )) : t('codesNone')}
        </div>
      ) : null}
    </>
  );
}

/**
 * Every sticker the shop needs, on one sheet.
 *
 * The server issues a token for any machine that has none and hands back
 * the lot; it never rotates a token that already exists, because that would
 * kill a sticker already glued to a machine. So this is safe to press twice
 * — the second press reprints rather than invalidating the first print.
 *
 * Drawn into a new window rather than the page because that is what printing
 * a sheet of labels means, and it matches how the single label already
 * prints.
 */
async function printLabelSheet(t) {
  const r = await machineAdminApi.qrSheet();
  if (!r.labels?.length) { showToast(t('labelsNone'), 'error'); return; }

  const svgs = await Promise.all(r.labels.map((l) => QRCode.toString(
    `${window.location.origin}/service/${l.token}`,
    { type: 'svg', margin: 1, width: 220 },
  )));

  const w = window.open('', '_blank');
  if (!w) return;
  const cells = r.labels.map((l, i) => `<div class="label">
      <h2>${escapeHtml(l.name)}</h2>
      <div class="num">${escapeHtml(l.number)}</div>
      ${svgs[i]}
      <p>${escapeHtml(t('qrScanLine'))}</p>
    </div>`).join('');
  w.document.write(`<html><head><title>${escapeHtml(t('labelsSheet'))}</title><style>
      @page { margin: 10mm; }
      body { font-family: system-ui, sans-serif; margin: 0; }
      .note { font-size: 10pt; color: #444; margin: 0 0 6mm; }
      .sheet { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8mm; }
      .label { border: 1px dashed #999; padding: 6mm; text-align: center; break-inside: avoid; page-break-inside: avoid; }
      .label h2 { margin: 0 0 1mm; font-size: 13pt; }
      .label .num { font-size: 10pt; color: #444; margin-bottom: 3mm; min-height: 12pt; }
      .label svg { width: 42mm; height: 42mm; }
      .label p { font-size: 9pt; margin: 3mm 0 0; }
    </style></head><body>
      <p class="note">${escapeHtml(t('labelsCut'))}</p>
      <div class="sheet">${cells}</div>
    </body></html>`);
  w.document.close();
  w.print();
  if (r.issued) showToast(`${t('labelsMade')}: ${r.issued}`, 'success');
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

/** The asset form is tall; on a laptop it has to scroll inside the dialog. */
function PrintAllLabels() {
  const t = useT(MACHINE_TEXT);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await printLabelSheet(t); } catch (e) {
      showToast(e.response?.data?.error || t('saveFailed'), 'error');
    } finally { setBusy(false); }
  };
  return (
    <button className="btn btn-outline btn-sm" data-testid="print-all-labels" disabled={busy} onClick={go}>
      <Icon name="Printer" /> {t('printAll')}
    </button>
  );
}

function AssetDialog({ title, machine, category, categories, onClose, onSaved }) {
  return (
    <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 900, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 16, overflow: 'auto' }}>
      <div className="card" role="dialog" aria-label={title} style={{ width: '100%', maxWidth: 760, margin: 'auto' }}>
        <h3 style={{ marginBottom: 14 }}>{title}</h3>
        <MachineAssetForm machine={machine} category={category} categories={categories} onCancel={onClose} onSaved={onSaved} />
      </div>
    </div>
  );
}

/**
 * What the shop knows about the machine itself.
 *
 * Cover that has lapsed, or is about to, goes FIRST and in colour. The whole
 * reason for recording an AMC date is to be told before it runs out, and a
 * date sitting quietly in a list of twenty fields does not do that.
 */
function AssetDetails({ m, t, onEdit, onDelete }) {
  const categoryName = useCategoryName();
  const rows = [
    ['fCategory', m.category ? categoryName(m.category) : null],
    ['fBrand', m.brand], ['fModel', m.model], ['fSerial', m.serial], ['fManufacturer', m.manufacturer],
    ['fNumber', m.number], ['fDept', m.dept], ['fLocation', m.location],
    ['fResponsible', m.responsibleStaff], ['fBackup', m.backupStaff === ANYONE ? t('any') : m.backupStaff],
    ['fPurchaseDate', m.purchaseDate], ['fInstalled', m.installedDate],
    ['fSupplier', m.supplier], ['fInvoice', m.invoiceNumber],
    ['fAmount', m.amount == null ? null : `₹${Number(m.amount).toLocaleString('en-IN')}`],
    ['fWarrantyStart', m.warrantyStart], ['fWarrantyEnd', m.warrantyEnd],
    ['fAmcProvider', m.amcProvider], ['fAmcStart', m.amcStart], ['fAmcEnd', m.amcEnd], ['fAmcContact', m.amcContact],
    ['fIp', m.ipAddress], ['fMac', m.macAddress],
  ].filter(([, v]) => v);

  return (
    <div className="card" data-testid="asset-details">
      <div className="flex" style={{ justifyContent: 'space-between', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <h3 style={{ margin: 0, fontSize: 14 }}>{t('assetDetails')}</h3>
        <div className="flex" style={{ gap: 8 }}>
          {onEdit ? <button className="btn btn-outline btn-sm" data-testid="edit-asset" onClick={onEdit}><Icon name="Pencil" /> {t('editDetails')}</button> : null}
          {onDelete ? <button className="btn btn-danger btn-sm" data-testid="delete-asset" onClick={onDelete}><Icon name="Trash2" /> {t('del')}</button> : null}
        </div>
      </div>
      {(m.cover || []).map((c) => (
        <div key={c.kind} role="status" data-testid="cover-warning"
          style={{ color: c.expired ? 'var(--red)' : 'var(--amber, #B45309)', fontWeight: 600, marginBottom: 8 }}>
          {t(c.kind === 'amcEnd' ? 'amcWord' : 'warrantyWord')}{' '}
          {c.expired ? `${t('coverExpired')} (${c.endsOn})` : `${t('coverEndsIn')} ${c.daysLeft} ${t('daysLeft')} (${c.endsOn})`}
        </div>
      ))}
      {rows.length ? (
        <dl className="asset-grid">
          {rows.map(([k, v]) => (
            <div key={k}><dt>{t(k)}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      ) : <p style={{ color: 'var(--text2)', margin: 0 }}>{t('notFilled')}</p>}
      {m.missing?.length ? (
        <p style={{ color: 'var(--text3)', fontSize: 12, marginTop: 10, marginBottom: 0 }} data-testid="asset-missing">
          {t('missingSome')}: {m.missing.map((k) => t(`f${k[0].toUpperCase()}${k.slice(1)}`)).join(', ')}
        </p>
      ) : null}
    </div>
  );
}

function OneMachine({ id, onBack }) {
  const t = useT(MACHINE_TEXT);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [kind, setKind] = useState('all');
  const [adding, setAdding] = useState('');
  const [editing, setEditing] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    return machineAdminApi.history(id).then(setData).catch(() => setFailed(true));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const remove = async () => {
    if (!window.confirm(fill(t('delAsk'), { name: data.machine.name }))) return;
    try { await machineAdminApi.remove(id); showToast(t('deleted'), 'success'); onBack(); } catch (e) {
      showToast(e.response?.data?.error || t('saveFailed'), 'error');
    }
  };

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
      <AssetDetails m={m} t={t} onEdit={data.canManageQr ? () => setEditing(true) : null} onDelete={data.canDelete ? remove : null} />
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
      {editing ? (
        <AssetDialog title={m.name} machine={m} categories={data.categories} onClose={() => setEditing(false)}
          onSaved={(r) => {
            setEditing(false);
            showToast(r?.duplicateSerial ? `${t('dupSerial')}: ${r.duplicateSerial}` : t('saved'), r?.duplicateSerial ? 'error' : 'success');
            load();
          }} />
      ) : null}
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
  const [kind, setKind] = useMaintenanceTab();
  const [category, setCategory] = useState('');
  const categoryName = useCategoryName();
  const [creating, setCreating] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    machineAdminApi.list().then(setData).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  const find = q.trim().toLowerCase();
  const matching = (data?.machines || []).filter((m) => !find || `${m.name} ${detailLine(m)} ${categoryName(m.category)}`.toLowerCase().includes(find));
  const found = matching.filter((m) => maintenanceOf(m.category) === kind);
  const machines = inCategory(found, category);
  return (
    <div className="crm-stack">
      <div className="flex" style={{ justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <h1 className="crm-page-title">{t('title')}</h1>
          <p style={{ color: 'var(--text2)', marginTop: 4 }}>{t('intro')}</p>
        </div>
        {canEdit ? <button className="btn btn-primary" data-testid="add-machine" onClick={() => setCreating(true)}><Icon name="Plus" /> {t(`add_${kind}`)}</button> : null}
      </div>
      <MaintenanceTabs value={kind} rows={data ? matching : null} onChange={(k) => { setKind(k); setCategory(''); }} />
      <div className="flex" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="input" style={{ maxWidth: 320 }} type="search" placeholder={t('search')} aria-label={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        {data?.canManageQr ? <PrintAllLabels /> : null}
        {data?.canManageQr ? <EngineerCodes /> : null}
      </div>
      {failed ? <Failed onRetry={load} /> : !data ? <div>{t('loading')}</div> : (
        <>
          <CategoryFilter rows={found} value={category} onChange={setCategory} />
          {machines.length ? (
            <div className="crm-box-grid" style={{ '--box-min': '270px' }}>
              {machines.map((m) => (
                <button key={m.id} type="button" className="card machine-block" data-testid="machine-block" onClick={() => onOpen(m.id)}>
                  <span className="flex" style={{ justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                    <span style={{ fontSize: 16, fontWeight: 700 }}>{m.name}</span><Status value={m.status} />
                  </span>
                  <span style={{ color: 'var(--text2)', fontSize: 13, minHeight: 18 }}>{[categoryName(m.category), detailLine(m)].filter(Boolean).join(' · ')}</span>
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
          ) : <div className="card">{t(find ? 'noMatch' : `none_${kind}`)}</div>}
          {creating ? (
            <AssetDialog title={t(`new_${kind}`)} machine={null} category={kind} categories={data.categories} onClose={() => setCreating(false)}
              onSaved={(r) => {
                setCreating(false);
                showToast(r?.duplicateSerial ? `${t('dupSerial')}: ${r.duplicateSerial}` : t('saved'), r?.duplicateSerial ? 'error' : 'success');
                load();
              }} />
          ) : null}
          {data.older?.length && !find && kind === 'machine' ? (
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
    ? <OneMachine key={id} id={id} onBack={() => setParams((p) => { const next = new URLSearchParams(p); next.delete('machine'); return next; })} />
    : <AllMachines onOpen={(m) => setParams((p) => { const next = new URLSearchParams(p); next.set('machine', m); return next; })} />;
}

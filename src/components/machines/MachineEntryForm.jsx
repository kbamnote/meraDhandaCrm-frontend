/**
 * One form for everything our own staff record on a machine: regular
 * maintenance, a breakdown, a repair or a service. Used from the machine's
 * history and from the page its QR code opens.
 */
import { useState } from 'react';
import { machineAdminApi, uploadApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import Icon from '../common/Icon';
import { KINDS, MACHINE_TEXT, shopToday } from './text';

export default function MachineEntryForm({ machine, kind: first = 'maintenance', viaQr = false, onSaved, onCancel }) {
  const t = useT(MACHINE_TEXT);
  const [kind, setKind] = useState(first);
  const [f, setF] = useState({ serviceDate: shopToday(), complaint: '', workDone: '', cost: '', remarks: '', nextServiceDate: '' });
  const [parts, setParts] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [fixed, setFixed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const broken = kind === 'breakdown';
  const set = (key) => (e) => setF((x) => ({ ...x, [key]: e.target.value }));
  const setPart = (i, patch) => setParts((all) => all.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  const addPhoto = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setErr(''); setBusy(true);
    try {
      const r = await uploadApi.upload(file, 'photo');
      setPhotos((p) => p.concat(r.url).slice(0, 6));
    } catch (x) { setErr(x.response?.data?.error || t('photoFailed')); } finally { setBusy(false); }
  };

  const save = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      await machineAdminApi.addRecord(machine.id, {
        ...f, kind, viaQr, photos, fixed: !broken && fixed,
        partsReplaced: broken ? [] : parts.filter((p) => p.name.trim()),
      });
      onSaved();
    } catch (x) {
      setErr(x.response?.data?.error || t('saveFailed'));
      setBusy(false);
    }
  };

  const area = (key, label, required) => (
    <div className="form-group">
      <label htmlFor={`me-${key}`}>{label}{required ? ' *' : ''}</label>
      <textarea id={`me-${key}`} className="input" rows={3} maxLength={2000} required={required} value={f[key]} onChange={set(key)} />
    </div>
  );
  return (
    <form onSubmit={save} data-testid="machine-entry-form">
      <div className="form-group">
        <label>{t('kind')}</label>
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
          {KINDS.map((k) => (
            <button key={k} type="button" className={`btn btn-sm ${k === kind ? 'btn-primary' : 'btn-outline'}`}
              aria-pressed={k === kind} data-testid={`kind-${k}`} onClick={() => setKind(k)}>{t(`k_${k}`)}</button>
          ))}
        </div>
      </div>
      <div className="form-group">
        <label htmlFor="me-date">{t('date')}</label>
        <input id="me-date" className="input" type="date" required max={shopToday()} value={f.serviceDate} onChange={set('serviceDate')} />
      </div>
      {area('complaint', broken ? t('problemAsk') : t('problem'), broken)}
      {!broken && area('workDone', t('workAsk'), true)}
      {!broken && (
        <>
          <div className="form-group">
            <label>{t('parts')}</label>
            {parts.map((p, i) => (
              <div key={i} className="flex" style={{ gap: 6, marginBottom: 6 }}>
                <input className="input" style={{ flex: 1 }} aria-label={t('partName')} placeholder={t('partName')} value={p.name} onChange={(e) => setPart(i, { name: e.target.value })} />
                <input className="input" style={{ width: 76 }} type="number" min="1" aria-label="Qty" value={p.qty} onChange={(e) => setPart(i, { qty: e.target.value })} />
                <button type="button" className="btn btn-ghost btn-sm" aria-label={t('remove')} onClick={() => setParts((all) => all.filter((_, j) => j !== i))}><Icon name="X" /></button>
              </div>
            ))}
            {parts.length < 20 && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setParts((p) => p.concat({ name: '', qty: 1 }))}><Icon name="Plus" /> {t('addPart')}</button>
            )}
          </div>
          <div className="crm-box-grid" style={{ '--box-min': '180px' }}>
            <div className="form-group">
              <label htmlFor="me-cost">{t('cost')} (₹)</label>
              <input id="me-cost" className="input" type="number" min="0" step="0.01" value={f.cost} onChange={set('cost')} />
            </div>
            <div className="form-group">
              <label htmlFor="me-next">{t('nextDue')}</label>
              <input id="me-next" className="input" type="date" min={f.serviceDate} value={f.nextServiceDate} onChange={set('nextServiceDate')} />
            </div>
          </div>
        </>
      )}
      <div className="form-group">
        <div className="flex" style={{ gap: 6, flexWrap: 'wrap', marginBottom: photos.length ? 6 : 0 }}>
          {photos.map((u) => <img key={u} src={u} alt="" className="machine-photo" />)}
        </div>
        {photos.length < 6 && (
          <label className="btn btn-outline btn-sm" style={{ display: 'inline-flex', cursor: 'pointer' }}>
            <Icon name="Camera" /> {t('photo')}
            <input type="file" accept="image/*" hidden disabled={busy} onChange={addPhoto} />
          </label>
        )}
      </div>
      {!broken && machine.status === 'down' && (
        <label className="flex" style={{ gap: 8, alignItems: 'center', marginBottom: 14, fontWeight: 600 }}>
          <input type="checkbox" data-testid="fixed" checked={fixed} onChange={(e) => setFixed(e.target.checked)} /> {t('fixedAsk')}
        </label>
      )}
      {err ? <div role="alert" data-testid="entry-error" style={{ color: 'var(--red)', marginBottom: 12 }}>{err}</div> : null}
      <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
        {onCancel ? <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('cancel')}</button> : null}
        <button type="submit" className="btn btn-primary" data-testid="save-entry" disabled={busy}>{t('save')}</button>
      </div>
    </form>
  );
}

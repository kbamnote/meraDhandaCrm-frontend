/**
 * The asset register form — the one place a machine's own details are set.
 *
 * Until this existed there was no way to add a machine or correct one from
 * the CRM at all. The sixteen in the database arrived with the data, and the
 * only editor was the generic resource page, which wrote a DIFFERENT set of
 * field names into the same records (`ip` for `ipAddress`, `lastService` for
 * `lastDate`, a status of `operational` where the rest of the app says `ok`).
 * That page is retired; this is its replacement.
 *
 * The field list is data, not markup, so adding a field is one line here and
 * one label in text.js rather than another twenty lines of near-identical
 * JSX.
 *
 * On an edit only the fields that actually CHANGED are sent. The API treats
 * an absent field as "leave it alone" and an empty one as "clear it", so
 * sending the whole form back would be harmless but sending only the diff
 * makes the audit line — which names the fields touched — actually mean
 * something.
 */
import { useEffect, useMemo, useState } from 'react';
import { machineAdminApi } from '../../services/api';
import { ref, onValue, db } from '../../services/realtime';
import { isInactive } from '../../utils/chatPeople';
import { useT } from '../../i18n/LanguageContext';
import { MACHINE_TEXT } from './text';
import { CategoryPick } from './Category';

// [field, label key, input type, extras]
const GROUPS = [
  ['gIdentity', [
    ['name', 'fName', 'text', { required: true, maxLength: 120 }],
    ['category', 'fCategory', 'category'],
    ['status', 'status', 'status'],
    ['number', 'fNumber', 'text', { maxLength: 60 }],
    ['brand', 'fBrand', 'text', { maxLength: 80 }],
    ['model', 'fModel', 'text', { maxLength: 80 }],
    ['serial', 'fSerial', 'text', { maxLength: 80 }],
    ['manufacturer', 'fManufacturer', 'text', { maxLength: 120 }],
  ]],
  ['gPlace', [
    ['dept', 'fDept', 'text', { maxLength: 80 }],
    ['location', 'fLocation', 'text', { maxLength: 120 }],
    ['responsibleStaff', 'fResponsible', 'staff', { newRequired: true }],
    ['backupStaff', 'fBackup', 'staff', { any: true }],
  ]],
  ['gPurchase', [
    ['purchaseDate', 'fPurchaseDate', 'date'],
    ['installedDate', 'fInstalled', 'date'],
    ['supplier', 'fSupplier', 'text', { maxLength: 120 }],
    ['invoiceNumber', 'fInvoice', 'text', { maxLength: 60 }],
    ['amount', 'fAmount', 'money'],
  ]],
  ['gCover', [
    ['warrantyStart', 'fWarrantyStart', 'date'],
    ['warrantyEnd', 'fWarrantyEnd', 'date'],
    ['amcProvider', 'fAmcProvider', 'text', { maxLength: 120 }],
    ['amcStart', 'fAmcStart', 'date'],
    ['amcEnd', 'fAmcEnd', 'date'],
    ['amcContact', 'fAmcContact', 'tel', { maxLength: 60 }],
  ]],
  ['gNetwork', [
    ['ipAddress', 'fIp', 'text', { maxLength: 45, placeholder: '192.168.1.10' }],
    ['macAddress', 'fMac', 'text', { maxLength: 17, placeholder: '00:1B:44:11:3A:B7' }],
  ]],
];

const STATUSES = [['ok', 'operational'], ['partial', 'partial'], ['down', 'down'], ['retired', 'retired']];

const ALL_FIELDS = GROUPS.flatMap(([, fs]) => fs.map(([k]) => k));

/** Blank rather than undefined, so every input stays controlled from the start. */
function initial(machine, category = 'machine') {
  const f = {};
  for (const k of ALL_FIELDS) f[k] = machine && machine[k] != null ? String(machine[k]) : '';
  if (!machine) { f.category = category; f.status = 'ok'; }
  return f;
}

/** The names of everybody working here now, or null until they have arrived. */
function useStaffNames() {
  const [users, setUsers] = useState(null);
  useEffect(() => onValue(ref(db, 'mpw/users'), (snap) => setUsers(snap.val())), []);
  return useMemo(() => users && [...new Set(Object.values(users)
    .filter((u) => u.role !== 'pending' && !isInactive(u))
    // The record keeps the name, at most 80 letters of it.
    .map((u) => String(u.name || '').trim().slice(0, 80)).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [users]);
}

/** Saved in place of a name when anybody may run the machine. */
export const ANYONE = 'Any';

/** Pick one of the staff. A name saved before this was a list stays until somebody changes it. */
function StaffPick({ id, names, saved, value, required, any, onChange }) {
  const t = useT(MACHINE_TEXT);
  const known = !names || names.some((n) => n.toLowerCase() === saved.trim().toLowerCase());
  return (
    <select id={id} data-testid={id} className="input" value={value} required={required} onChange={onChange}>
      <option value="">{t('pickStaff')}</option>
      {any ? <option value={ANYONE}>{t('any')}</option> : null}
      {saved && !names?.includes(saved) && !(any && saved === ANYONE) ? <option value={saved}>{known ? saved : `${saved} (${t('notStaff')})`}</option> : null}
      {(names || []).map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );
}

export default function MachineAssetForm({ machine = null, category, categories = [], onSaved, onCancel }) {
  const t = useT(MACHINE_TEXT);
  const creating = !machine;
  const [f, setF] = useState(() => initial(machine, category));
  const staff = useStaffNames();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  // The network pair is noise on a printing press. It stays hidden unless
  // this is a computer, or something already put an address there.
  const showNetwork = f.category === 'computer' || !!(f.ipAddress || f.macAddress);

  const save = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      let body;
      if (creating) {
        body = {};
        for (const k of ALL_FIELDS) if (f[k] !== '') body[k] = f[k];
      } else {
        body = {};
        const was = initial(machine);
        for (const k of ALL_FIELDS) if (f[k] !== was[k]) body[k] = f[k];
        if (!Object.keys(body).length) { onCancel(); return; }
      }
      const r = creating
        ? await machineAdminApi.create(body)
        : await machineAdminApi.update(machine.id, body);
      onSaved(r);
    } catch (x) {
      setErr(x.response?.data?.error || t('saveFailed'));
      setBusy(false);
    }
  };

  const field = ([key, labelKey, type, extra = {}]) => {
    const id = `asset-${key}`;
    const required = extra.required || (creating && extra.newRequired);
    const label = <label htmlFor={id}>{t(labelKey)}{required ? ' *' : ''}</label>;
    if (type === 'category') {
      return (
        <div className="form-group" key={key}>
          {label}
          <CategoryPick id={id} value={f.category} known={categories} onChange={(category) => setF((x) => ({ ...x, category }))} />
        </div>
      );
    }
    if (type === 'staff') {
      return (
        <div className="form-group" key={key}>
          {label}
          <StaffPick id={id} names={staff} saved={initial(machine)[key]} value={f[key]} required={required} any={extra.any} onChange={set(key)} />
        </div>
      );
    }
    if (type === 'status') {
      return (
        <div className="form-group" key={key}>
          {label}
          <select id={id} className="input" value={f[key]} onChange={set(key)} data-testid={id}>
            {STATUSES.map(([v, lk]) => <option key={v} value={v}>{t(lk)}</option>)}
          </select>
        </div>
      );
    }
    return (
      <div className="form-group" key={key}>
        {label}
        <input
          id={id} data-testid={id} className="input"
          type={type === 'money' ? 'number' : type}
          {...(type === 'money' ? { min: '0', step: '0.01' } : {})}
          maxLength={extra.maxLength} placeholder={extra.placeholder}
          required={required} value={f[key]} onChange={set(key)}
        />
      </div>
    );
  };

  return (
    <form onSubmit={save} data-testid="machine-asset-form">
      {GROUPS.map(([groupKey, fields]) => {
        if (groupKey === 'gNetwork' && !showNetwork) return null;
        return (
          <fieldset key={groupKey} style={{ border: 0, padding: 0, margin: '0 0 18px' }}>
            <legend style={{ fontSize: 13, fontWeight: 700, color: 'var(--text2)', padding: 0, marginBottom: 8 }}>
              {t(groupKey)}
            </legend>
            <div className="crm-box-grid" style={{ '--box-min': '200px' }}>
              {fields.map(field)}
            </div>
          </fieldset>
        );
      })}
      {err ? <div role="alert" data-testid="asset-error" style={{ color: 'var(--red)', marginBottom: 12 }}>{err}</div> : null}
      <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
        {onCancel ? <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('cancel')}</button> : null}
        <button type="submit" className="btn btn-primary" data-testid="save-asset" disabled={busy}>{t('save')}</button>
      </div>
    </form>
  );
}

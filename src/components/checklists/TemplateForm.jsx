/**
 * Writing a checklist.
 *
 * No checklist content ships with this. The items are the shop's own, off
 * the OEM service schedules — a CO2 laser's weekly round and an Epson's are
 * different documents, and inventing plausible-looking ones would be worse
 * than leaving the list empty, because a wrong checklist still gets ticked.
 *
 * Two fields are easy to confuse and are worded apart on purpose. "Must be
 * answered" means the round cannot be filed while it is blank. "Safety"
 * means a problem here stops the machine. A daily oil check is usually the
 * first and not the second; a guard interlock is both.
 */
import { useState } from 'react';
import { checklistApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import Icon from '../common/Icon';
import { CHECK_TEXT } from './text';

const FREQ = [['daily', 'freqDaily'], ['weekly', 'freqWeekly'], ['monthly', 'freqMonthly'], ['quarterly', 'freqQuarterly'], ['custom', 'freqCustom']];
const CATS = [['machine', 'catMachine'], ['computer', 'catComputer'], ['other', 'catOther']];
const TYPES = [['ok_issue', 'typeOkIssue'], ['numeric', 'typeNumeric'], ['text', 'typeText']];
const EVID = [['none', 'evNone'], ['optional', 'evOptional'], ['required', 'evRequired']];

const blankItem = (n) => ({
  id: `i${n}`, label: '', instructions: '', type: 'ok_issue',
  unit: '', min: '', max: '', mandatory: true, critical: false, evidence: 'none',
});

export default function TemplateForm({ template = null, machines = [], onCancel, onSaved }) {
  const t = useT(CHECK_TEXT);
  const creating = !template;
  const [f, setF] = useState(() => ({
    name: template?.name || '',
    appliesTo: template?.appliesTo || 'category',
    category: template?.category || 'machine',
    machineId: template?.machineId || (machines[0]?.id || ''),
    frequency: template?.frequency || 'monthly',
    everyDays: String(template?.everyDays || 30),
    active: template ? template.active !== false : true,
  }));
  const [items, setItems] = useState(() => (
    template?.items?.length
      ? template.items.map((i) => ({
        ...i,
        instructions: i.instructions || '',
        unit: i.unit || '', min: i.min ?? '', max: i.max ?? '',
      }))
      : [blankItem(1)]
  ));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setItem = (i, patch) => setItems((all) => all.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const body = {
        name: f.name,
        appliesTo: f.appliesTo,
        category: f.appliesTo === 'category' ? f.category : null,
        machineId: f.appliesTo === 'machine' ? f.machineId : null,
        frequency: f.frequency,
        active: f.active,
        items: items.map((i) => ({
          id: i.id,
          label: i.label,
          instructions: i.instructions,
          type: i.type,
          unit: i.type === 'numeric' ? i.unit : null,
          min: i.type === 'numeric' ? i.min : null,
          max: i.type === 'numeric' ? i.max : null,
          mandatory: i.mandatory,
          critical: i.critical,
          evidence: i.evidence,
        })),
      };
      if (f.frequency === 'custom') body.everyDays = Number(f.everyDays);
      const r = creating
        ? await checklistApi.create(body)
        : await checklistApi.update(template.id, body);
      onSaved(r);
    } catch (x) {
      setErr(x.response?.data?.error || t('saveFailed'));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} data-testid="template-form">
      <div className="crm-box-grid" style={{ '--box-min': '200px' }}>
        <div className="form-group">
          <label htmlFor="tpl-name">{t('fName')} *</label>
          <input id="tpl-name" data-testid="tpl-name" className="input" required maxLength={120} value={f.name} onChange={set('name')} />
        </div>
        <div className="form-group">
          <label htmlFor="tpl-applies">{t('fApplies')}</label>
          <select id="tpl-applies" data-testid="tpl-applies" className="input" value={f.appliesTo} onChange={set('appliesTo')}>
            <option value="category">{t('appliesCategory')}</option>
            <option value="machine">{t('appliesMachine')}</option>
          </select>
        </div>
        {f.appliesTo === 'category' ? (
          <div className="form-group">
            <label htmlFor="tpl-cat">{t('fCategory')}</label>
            <select id="tpl-cat" data-testid="tpl-cat" className="input" value={f.category} onChange={set('category')}>
              {CATS.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}
            </select>
          </div>
        ) : (
          <div className="form-group">
            <label htmlFor="tpl-machine">{t('fMachine')}</label>
            <select id="tpl-machine" data-testid="tpl-machine" className="input" value={f.machineId} onChange={set('machineId')}>
              {machines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
        )}
        <div className="form-group">
          <label htmlFor="tpl-freq">{t('fFrequency')}</label>
          <select id="tpl-freq" data-testid="tpl-freq" className="input" value={f.frequency} onChange={set('frequency')}>
            {FREQ.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}
          </select>
        </div>
        {f.frequency === 'custom' ? (
          <div className="form-group">
            <label htmlFor="tpl-days">{t('fEveryDays')} *</label>
            <input id="tpl-days" data-testid="tpl-days" className="input" type="number" min="1" max="730" required value={f.everyDays} onChange={set('everyDays')} />
          </div>
        ) : null}
      </div>

      <h4 style={{ margin: '8px 0 10px', fontSize: 13, color: 'var(--text2)' }}>{t('itemsHead')}</h4>
      {items.map((item, i) => (
        <div key={i} className="card" style={{ marginBottom: 10, padding: 12 }} data-testid={`tpl-item-${i}`}>
          <div className="flex" style={{ gap: 8, alignItems: 'flex-start' }}>
            <div className="form-group" style={{ flex: 1, marginBottom: 8 }}>
              <label htmlFor={`it-${i}`}>{t('itemLabel')} *</label>
              <input id={`it-${i}`} data-testid={`item-label-${i}`} className="input" required maxLength={200}
                value={item.label} onChange={(e) => setItem(i, { label: e.target.value })} />
            </div>
            {items.length > 1 ? (
              <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 22 }}
                aria-label={t('removeItem')} data-testid={`remove-item-${i}`}
                onClick={() => setItems((all) => all.filter((_, j) => j !== i))}><Icon name="X" size={14} /></button>
            ) : null}
          </div>
          <div className="form-group" style={{ marginBottom: 8 }}>
            <label htmlFor={`ins-${i}`}>{t('itemInstructions')}</label>
            <input id={`ins-${i}`} className="input" maxLength={1000}
              value={item.instructions} onChange={(e) => setItem(i, { instructions: e.target.value })} />
          </div>
          <div className="crm-box-grid" style={{ '--box-min': '140px' }}>
            <div className="form-group">
              <label htmlFor={`ty-${i}`}>{t('itemType')}</label>
              <select id={`ty-${i}`} data-testid={`item-type-${i}`} className="input" value={item.type} onChange={(e) => setItem(i, { type: e.target.value })}>
                {TYPES.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}
              </select>
            </div>
            {item.type === 'numeric' ? (
              <>
                <div className="form-group">
                  <label htmlFor={`un-${i}`}>{t('itemUnit')}</label>
                  <input id={`un-${i}`} className="input" maxLength={20} value={item.unit} onChange={(e) => setItem(i, { unit: e.target.value })} />
                </div>
                <div className="form-group">
                  <label htmlFor={`mn-${i}`}>{t('itemMin')}</label>
                  <input id={`mn-${i}`} data-testid={`item-min-${i}`} className="input" type="number" step="any" value={item.min} onChange={(e) => setItem(i, { min: e.target.value })} />
                </div>
                <div className="form-group">
                  <label htmlFor={`mx-${i}`}>{t('itemMax')}</label>
                  <input id={`mx-${i}`} data-testid={`item-max-${i}`} className="input" type="number" step="any" value={item.max} onChange={(e) => setItem(i, { max: e.target.value })} />
                </div>
              </>
            ) : null}
            <div className="form-group">
              <label htmlFor={`ev-${i}`}>{t('itemEvidence')}</label>
              <select id={`ev-${i}`} className="input" value={item.evidence} onChange={(e) => setItem(i, { evidence: e.target.value })}>
                {EVID.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}
              </select>
            </div>
          </div>
          <div className="flex" style={{ gap: 16, flexWrap: 'wrap' }}>
            <label className="flex" style={{ gap: 6, alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" checked={item.mandatory} data-testid={`item-mandatory-${i}`}
                onChange={(e) => setItem(i, { mandatory: e.target.checked })} /> {t('itemMandatory')}
            </label>
            <label className="flex" style={{ gap: 6, alignItems: 'center', fontSize: 13, color: item.critical ? 'var(--red)' : undefined, fontWeight: item.critical ? 700 : undefined }}>
              <input type="checkbox" checked={item.critical} data-testid={`item-critical-${i}`}
                onChange={(e) => setItem(i, { critical: e.target.checked })} /> {t('itemCritical')}
            </label>
          </div>
        </div>
      ))}
      <button type="button" className="btn btn-outline btn-sm" data-testid="add-item"
        onClick={() => setItems((all) => all.concat(blankItem(all.length + 1)))}>
        <Icon name="Plus" /> {t('addItem')}
      </button>

      {!creating ? (
        <p style={{ color: 'var(--text3)', fontSize: 12, marginTop: 12 }}>{t('versionNote')}</p>
      ) : null}
      {err ? <div role="alert" data-testid="template-error" style={{ color: 'var(--red)', margin: '12px 0' }}>{err}</div> : null}
      <div className="flex" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('cancel')}</button>
        <button type="submit" className="btn btn-primary" data-testid="save-template" disabled={busy}>{t('save')}</button>
      </div>
    </form>
  );
}

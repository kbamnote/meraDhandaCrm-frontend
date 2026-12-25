/**
 * Filling in one round, item by item.
 *
 * Deliberately plain and large: this is filled in standing beside a running
 * press, often on a phone, often by somebody who would rather be doing the
 * next job. Three big buttons beat a dropdown there.
 *
 * The form does not decide anything. It collects answers and the server
 * judges them, so the rule about what a clear sheet means lives in one
 * place rather than being half-implemented here as well.
 */
import { useState } from 'react';
import { checklistApi, uploadApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import Icon from '../common/Icon';
import { CHECK_TEXT } from './text';

const RESULTS = [['ok', 'rOk'], ['issue', 'rIssue'], ['na', 'rNa']];

export default function RoundForm({ machineId, template, onCancel, onFiled }) {
  const t = useT(CHECK_TEXT);
  const [answers, setAnswers] = useState({});
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const set = (id, patch) => setAnswers((a) => ({ ...a, [id]: { ...(a[id] || {}), ...patch } }));

  const addPhoto = async (id, e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setErr(''); setBusy(true);
    try {
      const r = await uploadApi.upload(file, 'photo');
      set(id, { photos: [...((answers[id] || {}).photos || []), r.url].slice(0, 6) });
    } catch (x) { setErr(x.response?.data?.error || t('saveFailed')); } finally { setBusy(false); }
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const payload = template.items
        .map((i) => ({ itemId: i.id, ...(answers[i.id] || {}) }))
        .filter((a) => a.result !== undefined && a.result !== '');
      const r = await checklistApi.file(machineId, {
        templateId: template.templateId,
        answers: payload,
        remarks,
      });
      onFiled(r);
    } catch (x) {
      // The server's refusals name the item ("Say why X does not apply"),
      // so they are shown as they come rather than flattened to "invalid".
      setErr(x.response?.data?.error || t('saveFailed'));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} data-testid="round-form">
      {template.items.map((item) => {
        const a = answers[item.id] || {};
        const numeric = item.type === 'numeric';
        const free = item.type === 'text';
        return (
          <div key={item.id} className="card" style={{ marginBottom: 12, padding: 14 }} data-testid={`item-${item.id}`}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              {item.label}
              {item.critical ? (
                <span style={{ color: 'var(--red)', fontSize: 11, fontWeight: 700, marginLeft: 8 }}>
                  <Icon name="TriangleAlert" size={12} /> {t('criticalItem')}
                </span>
              ) : null}
            </div>
            {item.instructions ? (
              <p style={{ color: 'var(--text2)', fontSize: 13, margin: '4px 0 8px' }}>{item.instructions}</p>
            ) : null}

            {numeric ? (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor={`v-${item.id}`}>
                  {t('reading')}{item.unit ? ` (${item.unit})` : ''}
                  {item.min != null && item.max != null
                    ? ` — ${t('range')} ${item.min} ${item.max}` : ''}
                </label>
                <input id={`v-${item.id}`} data-testid={`value-${item.id}`} className="input"
                  type="number" step="any" inputMode="decimal"
                  value={a.result ?? ''} onChange={(e) => set(item.id, { result: e.target.value })} />
              </div>
            ) : free ? (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <textarea data-testid={`text-${item.id}`} className="input" rows={2} maxLength={2000}
                  aria-label={item.label}
                  value={a.result ?? ''} onChange={(e) => set(item.id, { result: e.target.value })} />
              </div>
            ) : (
              <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
                {RESULTS.map(([v, k]) => (
                  <button key={v} type="button"
                    data-testid={`${v}-${item.id}`}
                    aria-pressed={a.result === v}
                    className={`btn btn-sm ${a.result === v ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => set(item.id, { result: v })}>{t(k)}</button>
                ))}
              </div>
            )}

            {/* A reason is asked for the moment it is owed, not at submit. */}
            {(a.result === 'na' || a.result === 'issue') && !numeric && !free ? (
              <div className="form-group" style={{ marginTop: 10, marginBottom: 0 }}>
                <label htmlFor={`n-${item.id}`}>{t(a.result === 'na' ? 'whyNa' : 'whatWrong')} *</label>
                <textarea id={`n-${item.id}`} data-testid={`note-${item.id}`} className="input" rows={2} maxLength={1000}
                  value={a.note ?? ''} onChange={(e) => set(item.id, { note: e.target.value })} />
              </div>
            ) : null}

            {item.evidence !== 'none' ? (
              <div style={{ marginTop: 10 }}>
                <div className="flex" style={{ gap: 6, flexWrap: 'wrap', marginBottom: (a.photos || []).length ? 6 : 0 }}>
                  {(a.photos || []).map((u) => <img key={u} src={u} alt="" className="machine-photo" />)}
                </div>
                <label className="btn btn-outline btn-sm" style={{ display: 'inline-flex', cursor: 'pointer' }}>
                  <Icon name="Camera" /> {t('photo')}{item.evidence === 'required' ? ' *' : ''}
                  <input type="file" accept="image/*" hidden disabled={busy}
                    data-testid={`photo-${item.id}`} onChange={(e) => addPhoto(item.id, e)} />
                </label>
                {item.evidence === 'required' && !(a.photos || []).length ? (
                  <span style={{ color: 'var(--text3)', fontSize: 12, marginLeft: 8 }}>{t('photoNeeded')}</span>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}

      <div className="form-group">
        <label htmlFor="round-remarks">{t('remarks')}</label>
        <textarea id="round-remarks" className="input" rows={2} maxLength={2000}
          value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </div>

      {err ? <div role="alert" data-testid="round-error" style={{ color: 'var(--red)', marginBottom: 12 }}>{err}</div> : null}
      <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('cancel')}</button>
        <button type="submit" className="btn btn-primary" data-testid="file-round" disabled={busy}>{t('fileRound')}</button>
      </div>
    </form>
  );
}

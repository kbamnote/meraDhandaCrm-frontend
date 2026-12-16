import Icon from '../components/common/Icon';
/**
 * Work Calendar — weekly offs, festival holidays and paid leave limits.
 *
 * One screen for the three things that decide whether a day is payable.
 * They were nowhere before: the working-day count excluded Sunday and
 * nothing else, hardcoded, so a month with Diwali in it was paid as though
 * everybody worked through it.
 *
 * The working-day preview is the point of the page. An admin changing the
 * weekly offs wants to see what it does to this month before saving, not
 * after payroll has run.
 */
import { useEffect, useState, useCallback } from 'react';
import { hrApi } from '../services/api';
import { showToast } from '../components/common/toast';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const todayStr = () => new Date().toISOString().slice(0, 10);
const monthStart = () => `${todayStr().slice(0, 7)}-01`;

export default function WorkCalendarPage() {
  const [cal, setCal] = useState(null);
  const [offs, setOffs] = useState([]);
  const [entitlement, setEntitlement] = useState({});
  const [holidays, setHolidays] = useState([]);
  const [year, setYear] = useState(todayStr().slice(0, 4));
  const [newDate, setNewDate] = useState('');
  const [newName, setNewName] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const c = await hrApi.workCalendar();
      setCal(c);
      setOffs(c.weeklyOffs || []);
      const ent = {};
      (c.leaveTypes || []).forEach((t) => { if (t.perYear !== null) ent[t.key] = t.perYear; });
      setEntitlement(ent);
    } catch (e) {
      showToast('Could not load the work calendar', 'error');
    } finally { setLoading(false); }
  }, []);

  const loadHolidays = useCallback(async () => {
    try { setHolidays((await hrApi.holidays(year)).holidays || []); } catch { setHolidays([]); }
  }, [year]);

  // The preview follows whatever is on screen, saved or not — seeing the
  // effect before committing is the whole reason it is here.
  const loadPreview = useCallback(async () => {
    try { setPreview(await hrApi.workingDays(monthStart(), todayStr())); } catch { setPreview(null); }
  }, []);

  useEffect(() => { load(); loadPreview(); }, [load, loadPreview]);
  useEffect(() => { loadHolidays(); }, [loadHolidays]);

  const toggleOff = (d) => setOffs((p) => (p.includes(d) ? p.filter((x) => x !== d) : p.concat([d]).sort((a, b) => a - b)));

  const save = async () => {
    if (!offs.length) { showToast('A week needs at least one day off', 'error'); return; }
    if (offs.length > 6) { showToast('A week needs at least one working day', 'error'); return; }
    setBusy(true);
    try {
      await hrApi.saveWorkCalendar({ weeklyOffs: offs, leaveEntitlement: entitlement });
      showToast('Work calendar saved', 'success');
      load(); loadPreview();
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not save', 'error');
    } finally { setBusy(false); }
  };

  const addHoliday = async () => {
    if (!newDate || !newName.trim()) { showToast('A holiday needs a date and a name', 'error'); return; }
    setBusy(true);
    try {
      await hrApi.addHoliday({ date: newDate, name: newName.trim() });
      showToast('Holiday added', 'success');
      setNewDate(''); setNewName('');
      loadHolidays(); loadPreview();
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not add', 'error');
    } finally { setBusy(false); }
  };

  const removeHoliday = async (h) => {
    if (!window.confirm(`Remove "${h.name}" on ${h.date}?\n\nThe day becomes payable again.`)) return;
    setBusy(true);
    try {
      await hrApi.removeHoliday(h.id);
      showToast('Holiday removed', 'success');
      loadHolidays(); loadPreview();
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not remove', 'error');
    } finally { setBusy(false); }
  };

  if (loading) return <div className="card" style={{ padding: 18 }}>Loading…</div>;

  const dirty = cal && JSON.stringify(offs) !== JSON.stringify(cal.weeklyOffs || []);

  return (
    <div data-legacy-id="page-work-calendar">
      <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 4 }}><Icon name="CalendarDays" className="crm-icon-inline" /> Work Calendar</h2>
      <div style={{ color: 'var(--text2)', fontSize: 13, marginBottom: 18 }}>
        Which days the shop is shut, which festivals it closes for, and how much paid leave each type carries.
        These decide what counts as a payable day.
      </div>

      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <h3 style={{ fontSize: 15, marginTop: 0, marginBottom: 4 }}>Weekly offs</h3>
        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 10 }}>
          Days the shop is closed every week. These are not counted as working days and no leave is
          deducted for them.
        </div>
        <div className="flex" style={{ gap: 6, flexWrap: 'wrap' }}>
          {WEEKDAYS.map((name, d) => (
            <button key={name} type="button"
              data-testid={`weekly-off-${d}`}
              className={`btn btn-sm ${offs.includes(d) ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => toggleOff(d)}
              style={{ border: offs.includes(d) ? 'none' : '1px solid var(--border)' }}>
              {name}
            </button>
          ))}
        </div>
        {offs.length === 0 && (
          <div data-testid="no-offs-warning" style={{ marginTop: 8, fontSize: 12, color: 'var(--red)' }}>
            With no weekly off every day is payable. Pick at least one.
          </div>
        )}
      </div>

      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <h3 style={{ fontSize: 15, marginTop: 0, marginBottom: 4 }}>Paid leave per year</h3>
        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 10 }}>
          How many days of each type a person is entitled to in a year. Unpaid leave has no limit,
          so it has no figure.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))', gap: 10 }}>
          {(cal?.leaveTypes || []).map((t) => (
            <div key={t.key}>
              <label style={{ fontSize: 12, display: 'block', marginBottom: 3 }}>
                {t.label} {t.paid ? '' : <span style={{ color: 'var(--text3)' }}>(unpaid)</span>}
              </label>
              {t.perYear === null ? (
                <div style={{ fontSize: 12, color: 'var(--text3)', padding: '6px 0' }}>No limit</div>
              ) : (
                <input className="input" type="number" min="0" max="365"
                  data-testid={`entitlement-${t.key}`}
                  value={entitlement[t.key] ?? ''}
                  onChange={(e) => setEntitlement((p) => ({ ...p, [t.key]: e.target.value === '' ? '' : Number(e.target.value) }))} />
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="flex" style={{ gap: 8, marginBottom: 18, alignItems: 'center' }}>
        <button className="btn btn-primary" data-testid="save-calendar" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save weekly offs & leave limits'}
        </button>
        {dirty && <span style={{ fontSize: 12, color: 'var(--amber)' }}>Unsaved changes</span>}
      </div>

      {/* The preview: what the current calendar does to this month. */}
      {preview && (
        <div className="card" style={{ padding: 16, marginBottom: 14, background: 'var(--surface2)' }}>
          <h3 style={{ fontSize: 15, marginTop: 0, marginBottom: 8 }}>This month so far</h3>
          <div data-testid="working-days-preview" style={{ fontSize: 13, lineHeight: 1.8 }}>
            <strong>{preview.workingDays}</strong> working days out of {preview.totalDays} —
            {' '}{preview.weeklyOffs} weekly off{preview.weeklyOffs === 1 ? '' : 's'},
            {' '}{preview.holidays} holiday{preview.holidays === 1 ? '' : 's'}.
            {preview.holidayOnWeeklyOff > 0 && (
              <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                {preview.holidayOnWeeklyOff} holiday{preview.holidayOnWeeklyOff === 1 ? ' falls' : 's fall'} on
                a weekly off and {preview.holidayOnWeeklyOff === 1 ? 'is' : 'are'} not counted twice.
              </div>
            )}
          </div>
        </div>
      )}

      <div className="card" style={{ padding: 16 }}>
        <div className="flex items-center" style={{ justifyContent: 'space-between', marginBottom: 4, flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ fontSize: 15, margin: 0 }}>Festival holidays</h3>
          <input className="input" type="number" min="2020" max="2100" value={year}
            data-testid="holiday-year"
            onChange={(e) => setYear(e.target.value)} style={{ width: 100 }} />
        </div>
        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 12 }}>
          Days the shop closes for a festival. Adding the same date twice replaces it rather than
          subtracting the day from the month twice.
        </div>

        <div className="flex" style={{ gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
          <input className="input" type="date" data-testid="holiday-date"
            value={newDate} onChange={(e) => setNewDate(e.target.value)} style={{ maxWidth: 170 }} />
          <input className="input" placeholder="Diwali, Holi, Independence Day…"
            data-testid="holiday-name" value={newName}
            onChange={(e) => setNewName(e.target.value)} style={{ flex: '1 1 200px' }} />
          <button className="btn btn-sm btn-primary" data-testid="add-holiday"
            onClick={addHoliday} disabled={busy}>Add</button>
        </div>

        {holidays.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text3)' }}>No holidays set for {year}.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              {holidays.map((h) => (
                <tr key={h.id} data-testid="holiday-row" style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '8px 4px', fontSize: 13, width: 120 }}>{h.date}</td>
                  <td style={{ padding: '8px 4px', fontSize: 13, fontWeight: 600 }}>{h.name}</td>
                  <td style={{ padding: '8px 4px', textAlign: 'right' }}>
                    <button type="button" className="btn btn-xs btn-ghost" data-testid="remove-holiday"
                      onClick={() => removeHoliday(h)} disabled={busy}
                      style={{ border: '1px solid var(--border)' }}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

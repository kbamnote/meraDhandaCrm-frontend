/**
 * What KIND of work a line is — the first column of the shop's job sheet.
 *
 * The built-in production types cover most of it, but no two print shops
 * carve the work up the same way: this one wants CNC Cutting split into 2D
 * and 3D, and a catch-all called Job Work. The production types cannot be
 * extended — each one carries a department and a set of steps behind it —
 * so a shop's own categories live beside them.
 *
 * Adding one is small but shop-wide, so it is permissioned: the server says
 * whether this person may (`canAdd`), and the "+ Add" only appears if so.
 * The client never decides that for itself; it asks, and a POST from
 * somebody without the grant is refused anyway.
 *
 * The list is fetched ONCE per page, not once per line — a bill with twenty
 * lines would otherwise fire twenty identical requests on open. Every
 * mounted picker subscribes to the one copy, so a category added on line 3
 * appears on line 11 without a reload.
 */
import { useEffect, useState } from 'react';
import { ordersApi, describeError } from '../../services/api';
import { showToast } from './toast';

const ADD_NEW = '__add_category__';

// ── The one shared copy ────────────────────────────────────────────────────
let cache = null;          // { names: string[], canAdd: boolean }
let inFlight = null;
const listeners = new Set();

const publish = (next) => {
  cache = next;
  listeners.forEach((fn) => fn(next));
};

const EMPTY = { names: [], canAdd: false };

function loadCategories() {
  if (cache) return Promise.resolve(cache);
  if (!inFlight) {
    inFlight = ordersApi.jobCategories()
      .then((r) => {
        publish({
          names: (r && Array.isArray(r.categories) ? r.categories : [])
            .map((c) => String((c && c.name) || '').trim())
            .filter(Boolean),
          canAdd: !!(r && r.canAdd),
        });
        return cache;
      })
      .catch(() => {
        // Not fatal and not worth a toast on every line: the box still
        // takes a category, it just cannot suggest one.
        publish(EMPTY);
        return cache;
      })
      .finally(() => { inFlight = null; });
  }
  return inFlight;
}

/** Forget the shared copy. Exported for tests, which mount many of these. */
export function resetCategoryCache() {
  cache = null;
  inFlight = null;
  listeners.clear();
}

export default function JobCategorySelect({ value, onChange, testId = 'category-select', style }) {
  const [state, setState] = useState(cache || EMPTY);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listeners.add(setState);
    loadCategories();
    return () => listeners.delete(setState);
  }, []);

  // A category already on the line but not on the list — a document written
  // before it was removed, or on another device. Offered rather than
  // silently blanked, which would change what the line says it is.
  const current = String(value || '').trim();
  const known = state.names.some((c) => c.toLowerCase() === current.toLowerCase());
  const options = current && !known ? [current, ...state.names] : state.names;

  const save = async () => {
    const name = draft.trim();
    if (!name) { setAdding(false); setDraft(''); return; }
    setSaving(true);
    try {
      const r = await ordersApi.addJobCategory(name);
      const saved = (r && r.name) || name;
      if (!cache || !cache.names.some((c) => c.toLowerCase() === saved.toLowerCase())) {
        publish({ ...(cache || EMPTY), names: [...((cache || EMPTY).names), saved] });
      }
      onChange(saved);
      setAdding(false);
      setDraft('');
    } catch (e) {
      showToast(describeError(e, 'Could not add that category'), 'error');
    } finally { setSaving(false); }
  };

  if (adding) {
    return (
      <input
        className="input" data-testid={`${testId}-new`} autoFocus disabled={saving}
        style={{ fontSize: 12, ...style }}
        placeholder="e.g. CNC Cutting 2D"
        title="Added to this shop's job categories, and offered from now on"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); save(); }
          if (e.key === 'Escape') { setAdding(false); setDraft(''); }
        }}
        onBlur={save}
      />
    );
  }

  return (
    <select
      className="input" data-testid={testId} style={{ fontSize: 12, ...style }}
      title="What kind of work this line is"
      value={current}
      onChange={(e) => {
        if (e.target.value === ADD_NEW) { setAdding(true); setDraft(''); return; }
        onChange(e.target.value);
      }}
    >
      <option value="">Category</option>
      {options.map((c) => <option key={c} value={c}>{c}</option>)}
      {/* Only for somebody an admin has granted it. */}
      {state.canAdd && <option value={ADD_NEW}>+ Add category…</option>}
    </select>
  );
}

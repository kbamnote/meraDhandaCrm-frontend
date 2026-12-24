/**
 * Labels people make up themselves ("Paper", "Transport") and put on a record.
 * There is no separate list to manage: a label exists while something wears
 * it. The same rules on the website and in the app.
 */
export const MAX_LABELS = 12;
export const NO_LABEL = '\u0000none';
const key = (s) => s.toLowerCase();
const listOf = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : []);

export const cleanLabel = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 30).trim();

/** Every label in use with how many records wear it, in alphabetical order. */
export function labelsInUse(rows, field = 'labels') {
  const seen = new Map();
  for (const row of rows) {
    for (const k of new Set(listOf(row[field]).map(key))) {
      if (!seen.has(k)) seen.set(k, { label: listOf(row[field]).find((l) => key(l) === k), count: 0 });
      seen.get(k).count += 1;
    }
  }
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** Adds one or several (comma-separated) labels, spelled the way they already are. */
export function addLabels(current, typed, known = []) {
  const out = listOf(current);
  for (const part of String(typed || '').split(',')) {
    const label = cleanLabel(part);
    if (label && out.length < MAX_LABELS && !out.some((l) => key(l) === key(label))) {
      out.push(known.find((l) => key(l) === key(label)) || label);
    }
  }
  return out;
}

/** Records wearing EVERY picked label; NO_LABEL finds the ones wearing none. */
export function withLabels(rows, picked, field = 'labels') {
  if (!picked.length) return rows;
  return rows.filter((row) => {
    const mine = listOf(row[field]).map(key);
    return picked.every((p) => (p === NO_LABEL ? !mine.length : mine.includes(key(p))));
  });
}

/** What the filter becomes when one of its buttons is pressed. */
export function togglePicked(picked, label) {
  if (picked.includes(label)) return picked.filter((p) => p !== label);
  return label === NO_LABEL ? [NO_LABEL] : picked.filter((p) => p !== NO_LABEL).concat(label);
}

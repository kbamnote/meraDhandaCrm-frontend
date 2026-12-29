/** Turning a GST number lookup into the party form's boxes. */
export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const plain = (v) => String(v || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
const ONE_CITY = ['delhi', 'chandigarh'];

/**
 * The lookup gives one address line, narrowest part first and ending
 * "…, city, state, pincode". The form keeps those in boxes of their own and
 * joins them again on save, so nothing may be left in two places.
 */
export function splitAddress(line, state = '', pincode = '') {
  const pin = String(pincode || (String(line || '').match(/\b[1-9]\d{5}\b/g) || []).pop() || '');
  const parts = String(line || '').split(',').map((p) => p.trim()).filter(Boolean);
  const isState = (p) => !!state && plain(p) === plain(state);
  const trimmed = (p) => (pin ? p.replace(pin, '') : p).replace(/^[\s.-]+|[\s.-]+$/g, '');
  while (parts.length) {
    const last = trimmed(parts[parts.length - 1]);
    if (last && plain(last) !== 'india' && !isState(last)) { parts[parts.length - 1] = last; break; }
    parts.pop();
  }
  let city = '';
  const last = parts[parts.length - 1] || '';
  if (ONE_CITY.includes(plain(state))) {
    city = plain(last).endsWith(plain(state)) && parts.length ? parts.pop() : state;
  } else if (parts.length > 1 && !/\d/.test(last)) city = parts.pop();
  return { billingStreet: parts.join(', '), billingCity: city, billingState: state || '', billingPincode: pin };
}

/** The form boxes a lookup can fill. Boxes it knows nothing about are left out. */
export function partyFromGstin(gstin, d = {}, state = '') {
  const found = {
    name: d.tradeName || d.legalName || '', pan: gstin.slice(2, 12),
    ...(d.address ? splitAddress(d.address, state || d.state, d.pincode) : {}),
  };
  return Object.fromEntries(Object.entries(found).filter(([, v]) => v));
}

/**
 * Fills only boxes that are empty, or that still hold what an earlier GST
 * number put there; anything typed by hand stays. The address goes in whole or
 * not at all, so half of one is never joined to half of another.
 */
export function fillParty(form, found, before = {}) {
  const free = (k) => !String(form[k] || '').trim() || form[k] === before[k];
  const ADDRESS = ['billingStreet', 'billingCity', 'billingState', 'billingPincode'];
  const next = { ...form };
  for (const k of ['name', 'pan']) if (free(k)) next[k] = found[k] || '';
  if (ADDRESS.every(free)) for (const k of ADDRESS) next[k] = found[k] || '';
  return next;
}

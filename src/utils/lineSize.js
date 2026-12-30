/**
 * The size rule shared by every document that carries priced lines — the
 * invoice, the purchase bill and the job card.
 *
 * A print shop quotes some work by the piece and some by the area it covers,
 * so a line carries both: length x width x qty is the area, and `rateOn` says
 * which of the two the rate multiplies. One copy, because three copies drift
 * and a job card that priced a line differently from the invoice raised off
 * it would be a bug nobody could see.
 *
 * Mirrors sizeOf()/priceLines() in the server's accounting routes.
 */
export const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;

/**
 * The area a line covers, in whatever unit the line names.
 *
 * Nothing is converted: an 8 x 5 inch offset job and a 4 x 8 foot flex job
 * each multiply out in their own unit, which is the one shown beside the
 * figure. Converting would quietly restate a size the customer agreed to.
 *
 * Both sides must be known to derive the area — one of them alone is a
 * measurement, not an area. When neither side pair is complete, a manually
 * entered `area` (total area for the line) is respected as-is.
 */
export const lineArea = (it) => {
  const l = Math.max(0, Number(it && it.length) || 0);
  const w = Math.max(0, Number(it && it.width) || 0);
  const q = Math.max(0, Number(it && it.qty) || 0);
  if (l > 0 && w > 0) return round2(l * w * q);
  const manual = Math.max(0, Number(it && it.area) || 0);
  return manual > 0 ? round2(manual) : 0;
};

/**
 * What the line comes to before any discount — the rate times whichever
 * basis it is charged on.
 *
 * Falls back to qty when there is no area to charge against, so a line set to
 * "rate per area" before its size was filled in prices at the qty rather than
 * at zero.
 */
export const lineGross = (it) => {
  const rate = Math.max(0, Number(it && it.rate) || 0);
  return round2(lineBasis(it) * rate);
};

/** What the rate multiplies on this line: its area or its quantity. */
export const lineBasis = (it) => {
  const area = lineArea(it);
  return it && it.rateOn === 'area' && area > 0 ? area : Math.max(0, Number(it && it.qty) || 0);
};

/**
 * The same line for another quantity, as when part of it is returned. An area
 * made of length x width follows by itself; one typed whole is shared out.
 */
export const lineForQty = (it, qty) => {
  const from = Number(it.qty) || 0;
  const typedArea = !(Number(it.length) > 0 && Number(it.width) > 0) && Number(it.area) > 0;
  return { ...it, qty, ...(typedArea && from > 0 && Number(qty) > 0 && { area: round2((Number(it.area) * Number(qty)) / from) }) };
};

/**
 * The line with its Amount typed: the rate becomes amount / area, or amount /
 * qty for work sold by the piece. A sized line with no rate yet is priced by
 * its area.
 *
 * Only the rate is stored, with as many decimals as it takes to give the typed
 * amount back exactly, so every document, return and report that multiplies
 * the rate out again arrives at the same figure.
 */
export const withLineAmount = (it, typed) => {
  const next = { ...it };
  if (!(Number(it.rate) > 0) && lineArea(it) > 0) next.rateOn = 'area';
  if (typed === '' || typed == null) { next.rate = ''; return next; }
  const basis = lineBasis(next);
  if (!(basis > 0)) return it;
  const amount = round2(Math.max(0, Number(typed) || 0));
  let rate = amount / basis;
  for (let d = 2; d <= 10; d++) {
    const short = Number((amount / basis).toFixed(d));
    // Well inside the paisa, so that no way of rounding tips it over.
    if (Math.abs(basis * short - amount) < 0.004) { rate = short; break; }
  }
  next.rate = String(rate);
  return next;
};

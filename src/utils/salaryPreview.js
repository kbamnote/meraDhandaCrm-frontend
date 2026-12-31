/**
 * What a salary slip will say once the correction being typed is saved.
 *
 * The same sum as `calculate` in the server's services/payrollWorkflow.js,
 * which still has the last word when the correction is saved: change one,
 * change the other.
 */
const money = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const LIMITS = {
  base: ['Monthly salary', 0, 1e9], calculationDays: ['Salary calculation days', 1, 31], dailyHours: ['Daily working hours', 1, 24],
  unpaidDays: ['Unpaid days', 0, 1e9], extraPaidDays: ['Extra paid days', 0, 31], lateMinutes: ['Late minutes', 0, 1e9],
  overtimeHours: ['Overtime hours', 0, 744], incentive: ['Incentive', 0, 1e9], otherIncome: ['Other income', 0, 1e9],
  advanceDeduction: ['Advance recovery', 0, 1e9], otherDeduction: ['Other deductions', 0, 1e9],
};

/** Whether anything typed differs from what is saved. */
export const salaryChanged = (record, draft) => !!draft && Object.keys(LIMITS).some(key => draft[key] === '' || Number(draft[key]) !== Number(record[key] ?? 0));

/** `{ record }` with the new figures, or `{ error }` saying what to put right. */
export function salaryPreview(record, draft) {
  const settings = record.settingsSnapshot;
  if (!settings) return {};
  const v = {};
  for (const [key, [label, min, most]] of Object.entries(LIMITS)) {
    const max = key === 'unpaidDays' ? v.calculationDays : key === 'lateMinutes' ? v.calculationDays * v.dailyHours * 60 : most;
    const typed = draft[key];
    if (typed === '' || typed == null) return { error: `Enter ${label}.` };
    if (!Number.isFinite(Number(typed)) || Number(typed) < min || Number(typed) > max) return { error: max === 1e9 ? `${label} cannot be less than ${min}.` : `${label} must be between ${min} and ${max}.` };
    v[key] = Number(typed);
  }
  const daily = v.base / v.calculationDays, hourly = daily / v.dailyHours, minute = hourly / 60;
  const extraDayPay = money(v.extraPaidDays * daily), deduction = money(v.unpaidDays * daily);
  const lateDeduction = settings.deductLateMinutes === true ? money(v.lateMinutes * minute) : 0;
  const components = (settings.components || []).filter(item => item.enabled).map(item => ({ ...item,
    amount: money(item.mode === 'percent' ? v.base * item.value / 100 : item.mode === 'hourly' ? v.overtimeHours * item.value : item.value) }));
  const sum = kind => components.filter(item => item.kind === kind).reduce((total, item) => total + item.amount, 0);
  const gross = money(v.base + extraDayPay + v.incentive + v.otherIncome + sum('earning'));
  const totalDeductions = money(deduction + lateDeduction + v.advanceDeduction + v.otherDeduction + sum('deduction'));
  if (totalDeductions > gross) return { error: 'Deductions are more than the earnings.' };
  return { record: { ...record, ...v, workingDays: v.calculationDays, absent: v.unpaidDays, paidEligibleDays: v.calculationDays - v.unpaidDays,
    perDay: money(daily), perHour: money(hourly), perMinute: money(minute), extraDayPay, deduction, lateDeduction, components,
    gross, totalDeductions, net: money(gross - totalDeductions), unsaved: true } };
}

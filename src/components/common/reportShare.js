/**
 * Turning a filed report into something that leaves the screen.
 *
 * The shop's reports get forwarded on WhatsApp, printed for a file, and
 * pasted into messages. Before this they could only be looked at, so
 * people retyped them — which is both slow and how numbers drift away
 * from what was actually filed.
 *
 * The formatting lives in one pure function so copy, share, print and
 * download all produce the SAME text. Four buttons that each formatted
 * their own version would quietly disagree, and the printed copy would
 * stop matching the forwarded one.
 */

/** dd/mm/yyyy, which is how dates are read here. */
function human(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return String(iso || '');
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

const PERIOD_NAME = { week: 'Weekly', month: 'Monthly' };

/**
 * The plain-text report, as it is copied, shared, printed and downloaded.
 *
 * Empty sections are left out rather than printed as headings with
 * nothing under them: a report with "Blockers:" and a blank line reads as
 * though something is missing.
 */
export function reportText(r, tenantName) {
  if (!r) return '';
  const stats = r.taskStats || {};
  const lines = [];

  lines.push(`${PERIOD_NAME[r.period] || 'Work'} Report`);
  if (tenantName) lines.push(tenantName);
  lines.push(`${human(r.from)} to ${human(r.to)}`);
  lines.push(`${r.userName || 'Staff'}${r.department ? ` · ${r.department}` : ''}`);
  lines.push('');

  const bits = [];
  if (stats.total != null) bits.push(`${stats.total} tasks`);
  if (stats.completed != null) bits.push(`${stats.completed} completed`);
  if (stats.pending) bits.push(`${stats.pending} outstanding`);
  if (stats.cancelled) bits.push(`${stats.cancelled} cancelled`);
  if (stats.completionPct != null) bits.push(`${stats.completionPct}% done`);
  if (bits.length) { lines.push(bits.join(' · ')); lines.push(''); }

  const section = (heading, body) => {
    const text = String(body || '').trim();
    if (!text) return;
    lines.push(heading);
    lines.push(text);
    lines.push('');
  };
  section('COMPLETED', r.completedTasks);
  section('STILL OUTSTANDING', r.blockers);
  section('CANCELLED', r.cancelled);
  section('NEXT PERIOD', r.planNext);

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** A filename somebody can find again in six months. */
export function reportFileName(r) {
  const who = String((r && r.userName) || 'staff').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${(r && r.period) || 'work'}-report-${who}-${(r && r.to) || ''}.txt`.toLowerCase();
}

/**
 * Copy to the clipboard.
 *
 * The fallback matters: the async clipboard API needs a secure context,
 * and the shop reaches this over plain http on the LAN often enough that
 * a button which silently did nothing there would be reported as broken.
 */
export async function copyReport(r, tenantName) {
  const text = reportText(r, tenantName);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* fall through to the old way */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand && document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch (e) { return false; }
}

/**
 * Hand it to whatever the phone or desktop uses for sharing.
 *
 * Returns 'shared', 'copied' or false, so the caller can tell the user
 * what actually happened instead of claiming it was shared when it was
 * put on the clipboard.
 */
export async function shareReport(r, tenantName) {
  const text = reportText(r, tenantName);
  if (navigator.share) {
    try {
      await navigator.share({ title: reportFileName(r), text });
      return 'shared';
    } catch (e) {
      // A cancelled share is not a failure and must not be reported as
      // one; only a real error falls through to copying.
      if (e && e.name === 'AbortError') return false;
    }
  }
  return (await copyReport(r, tenantName)) ? 'copied' : false;
}

/** Download as a text file. */
export function downloadReport(r, tenantName) {
  const blob = new Blob([reportText(r, tenantName)], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = reportFileName(r);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoked on a later tick: revoking immediately can cancel the download
  // in some browsers before it has started.
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

/**
 * Print it.
 *
 * Its own window rather than window.print() on the page, so the app's
 * navigation, filters and buttons do not come out on the paper. The text
 * goes in as a text node, never as HTML, so a report containing < or &
 * prints correctly and nothing from a report body can execute.
 */
export function printReport(r, tenantName) {
  const w = window.open('', '_blank', 'width=800,height=900');
  if (!w) return false;                     // a pop-up blocker said no
  const pre = w.document.createElement('pre');
  pre.textContent = reportText(r, tenantName);
  pre.style.cssText = 'font: 13px/1.5 ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; margin: 24px;';
  w.document.title = reportFileName(r);
  w.document.body.appendChild(pre);
  w.focus();
  w.print();
  return true;
}

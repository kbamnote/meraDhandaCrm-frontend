/**
 * Getting a report off the screen.
 *
 * Copy, share, print and download all format through one function, so the
 * printed copy cannot drift from the one forwarded on WhatsApp. These
 * tests are mostly about that single formatter.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  reportText, reportFileName, copyReport, shareReport, downloadReport, printReport,
} from '../src/components/common/reportShare';

const REPORT = {
  period: 'week',
  from: '2026-12-06',
  to: '2026-12-12',
  userName: 'Ravi Kumar',
  department: 'Production',
  completedTasks: '✓ Cut acrylic\n✓ Wedding board',
  blockers: '• Vinyl order [pending] — not in',
  cancelled: '✕ Call Krishna — customer postponed',
  planNext: 'Finish the Jayaswal job',
  taskStats: { total: 6, completed: 2, pending: 1, cancelled: 3, completionPct: 67 },
};

describe('the report text', () => {
  it('names the period, the window and the person', () => {
    const t = reportText(REPORT, 'Mr Print World');
    expect(t).toContain('Weekly Report');
    expect(t).toContain('Mr Print World');
    expect(t).toContain('Ravi Kumar');
    expect(t).toContain('Production');
  });

  it('writes dates the way they are read here', () => {
    // dd/mm/yyyy, not the ISO the API speaks.
    expect(reportText(REPORT)).toContain('06/12/2026 to 12/12/2026');
  });

  it('carries every section that has something in it', () => {
    const t = reportText(REPORT);
    expect(t).toContain('COMPLETED');
    expect(t).toContain('STILL OUTSTANDING');
    expect(t).toContain('CANCELLED');
    expect(t).toContain('NEXT PERIOD');
  });

  it('leaves out an empty section rather than printing a bare heading', () => {
    // "Blockers:" followed by a blank line reads as though something is
    // missing from the report.
    const t = reportText({ ...REPORT, blockers: '', cancelled: '   ', planNext: '' });
    expect(t).toContain('COMPLETED');
    expect(t).not.toContain('STILL OUTSTANDING');
    expect(t).not.toContain('CANCELLED');
    expect(t).not.toContain('NEXT PERIOD');
  });

  it('reports the cancelled count without hiding it', () => {
    expect(reportText(REPORT)).toContain('3 cancelled');
  });

  it('survives a report with nothing in it', () => {
    expect(reportText(null)).toBe('');
    expect(() => reportText({})).not.toThrow();
  });

  it('names the file so it can be found again', () => {
    expect(reportFileName(REPORT)).toBe('week-report-ravi-kumar-2026-12-12.txt');
  });
});

describe('copying', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('uses the clipboard when there is one', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await copyReport(REPORT)).toBe(true);
    expect(writeText.mock.calls[0][0]).toContain('Weekly Report');
  });

  it('falls back when the clipboard API is missing', async () => {
    // The shop reaches this over plain http on the LAN, where the async
    // clipboard API is not available — a button that silently did nothing
    // there would be reported as broken.
    vi.stubGlobal('navigator', {});
    document.execCommand = vi.fn(() => true);
    expect(await copyReport(REPORT)).toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('copy');
  });

  it('falls back when the clipboard throws', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    document.execCommand = vi.fn(() => true);
    expect(await copyReport(REPORT)).toBe(true);
  });
});

describe('sharing', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('hands it to the system share sheet', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    expect(await shareReport(REPORT)).toBe('shared');
  });

  it('reports copying as copying, not as sharing', async () => {
    // Claiming it was shared when it went to the clipboard means the user
    // never pastes it.
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await shareReport(REPORT)).toBe('copied');
  });

  it('treats a cancelled share as neither, and does not copy behind the user\u2019s back', async () => {
    const err = new Error('cancelled');
    err.name = 'AbortError';
    const writeText = vi.fn();
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(err), clipboard: { writeText } });
    expect(await shareReport(REPORT)).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies when the share genuinely fails', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(new Error('no handler')), clipboard: { writeText } });
    expect(await shareReport(REPORT)).toBe('copied');
  });
});

describe('download and print', () => {
  beforeEach(() => {
    global.URL.createObjectURL = vi.fn(() => 'blob:x');
    global.URL.revokeObjectURL = vi.fn();
  });

  it('downloads under the report\u2019s own name', () => {
    const click = vi.fn();
    const orig = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      const el = orig(tag);
      if (tag === 'a') el.click = click;
      return el;
    });
    expect(downloadReport(REPORT)).toBe(true);
    expect(click).toHaveBeenCalled();
    document.createElement.mockRestore();
  });

  it('prints into its own window, so the app chrome stays off the paper', () => {
    const doc = document.implementation.createHTMLDocument('');
    const w = { document: doc, focus: vi.fn(), print: vi.fn() };
    vi.stubGlobal('open', vi.fn(() => w));
    expect(printReport(REPORT, 'Mr Print World')).toBe(true);
    expect(w.print).toHaveBeenCalled();
    // A text node, never HTML: a report containing < or & must print
    // correctly, and nothing in a report body can execute.
    const pre = doc.querySelector('pre');
    expect(pre).toBeTruthy();
    expect(pre.textContent).toContain('Weekly Report');
    vi.unstubAllGlobals();
  });

  it('says so when a pop-up blocker refuses the print window', () => {
    vi.stubGlobal('open', vi.fn(() => null));
    expect(printReport(REPORT)).toBe(false);
    vi.unstubAllGlobals();
  });

  it('does not render report text as markup', () => {
    const doc = document.implementation.createHTMLDocument('');
    const w = { document: doc, focus: vi.fn(), print: vi.fn() };
    vi.stubGlobal('open', vi.fn(() => w));
    printReport({ ...REPORT, completedTasks: '<img src=x onerror=alert(1)>' });
    expect(doc.querySelector('img')).toBeNull();
    expect(doc.querySelector('pre').textContent).toContain('<img');
    vi.unstubAllGlobals();
  });
});

#!/usr/bin/env node
/**
 * Find the untranslated UI strings, and put them back once translated (#33).
 *
 *   node scripts/i18n-gaps.cjs                 what is missing, by language
 *   node scripts/i18n-gaps.cjs --export a.csv  the strings to translate
 *   node scripts/i18n-gaps.cjs --import a.csv  put the translations back
 *   node scripts/i18n-gaps.cjs --import a.csv --apply   actually write
 *
 * Deliberately service-agnostic. The CSV can be filled by Google Translate,
 * by a paid service, or by a person who speaks the language — the shop is
 * not locked into whichever one is tried first.
 *
 * WHY A CSV AND NOT A DIRECT API CALL
 *
 * The missing languages are Gujarati, Marathi and Marwari, and the strings
 * are accounting words: Credit, Debit, Against Invoice, Reverse Charge. A
 * machine will translate "Credit" as praise rather than as the accounting
 * term often enough to matter, and nobody reading the screen later can tell
 * which ones were guessed. A CSV is a thing somebody can read down, correct,
 * and sign off on before it reaches the app.
 *
 * Missing translations are NOT broken: useT falls back to English, so an
 * untranslated label shows in English rather than showing a raw key.
 */
const fs = require('fs');
const path = require('path');

const LANGS = ['hi', 'hinglish', 'gu', 'mr', 'mwr'];
const SRC = path.join(__dirname, '..', 'src');

const walk = (d, out = []) => {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) { if (!/node_modules|dist/.test(f.name)) walk(p, out); }
    else if (/\.(jsx|js)$/.test(f.name)) out.push(p);
  }
  return out;
};

// A dictionary entry: { en: '...', hi: '...', ... }
const ENTRY = /\{\s*en\s*:\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1[^{}]*\}/g;
const hasLang = (entry, l) => new RegExp(`[{,]\\s*${l}\\s*:`).test(entry);

function scan() {
  const rows = [];
  for (const file of walk(SRC)) {
    const s = fs.readFileSync(file, 'utf8');
    let m;
    ENTRY.lastIndex = 0;
    while ((m = ENTRY.exec(s))) {
      const missing = LANGS.filter((l) => !hasLang(m[0], l));
      if (missing.length) {
        rows.push({ file: path.relative(path.join(__dirname, '..'), file), en: m[2], missing });
      }
    }
  }
  return rows;
}

const csvCell = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
// Handles quoted cells containing commas and escaped quotes.
function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x !== ''));
}


/* ── Groq: drafting translations (#33) ─────────────────────────────────
 *
 * Fills the gu/mr columns of the CSV by asking Groq, so a person reviews
 * and corrects rather than types from scratch.
 *
 * Three things here are deliberate, and all three come from testing the
 * model on this shop's own accounting labels on 14 Dec 2026:
 *
 *  1. MARWARI IS REFUSED. Asked for Marwari it returns Hindi — "Save"
 *     came back as सहेजें — without ever saying so. A column of confident
 *     Hindi labelled Marwari is worse than an empty column, so the
 *     column stays empty and says why.
 *
 *  2. NOTHING IS MARKED REVIEWED. Told to answer UNSURE when unsure, the
 *     model did so zero times in 24 calls, including every row it was
 *     inventing. It cannot flag its own guesses, so the tool will not
 *     import a row until a human ticks it.
 *
 *  3. A GLOSSARY IS PINNED. Left alone it translated Credit (જમા) but
 *     transliterated Debit (ડેબિટ) — the two columns of a ledger, one in
 *     Gujarati and one in English letters. Terms that must agree with
 *     each other are fixed here instead of being asked for.
 */

// Terms whose translation is a decision, not a lookup. Dr/Cr and the GST
// words must be internally consistent, so they are not left to the model.
// Reviewed wording replaces these; they are a starting point, not gospel.
const GLOSSARY = {
  gu: {
    Credit: 'જમા', Debit: 'ઉધાર', 'Opening Balance': 'શરૂઆતની બાકી',
    'Closing Balance': 'આખરી બાકી', 'Sundry Debtors': 'દેવાદાર',
    'Sundry Creditors': 'લેણદાર', 'Reverse Charge': 'રિવર્સ ચાર્જ',
    Narration: 'વિગત', Invoice: 'ઇન્વોઇસ', Ledger: 'ખાતાવહી',
  },
  mr: {
    Credit: 'जमा', Debit: 'नावे', 'Opening Balance': 'सुरुवातीची शिल्लक',
    'Closing Balance': 'अखेरची शिल्लक', 'Sundry Debtors': 'देणेकरी',
    'Sundry Creditors': 'घेणेकरी', 'Reverse Charge': 'रिव्हर्स चार्ज',
    Narration: 'तपशील', Invoice: 'बीजक', Ledger: 'खतावणी',
  },
};

// Groq is asked for these. Marwari is not in this list on purpose.
const DRAFTABLE = { gu: 'Gujarati', mr: 'Marathi' };
const REFUSED = {
  mwr: 'Marwari — the model returns Hindi for it, so it is left blank',
  hinglish: 'Hinglish — romanised Hindi, written by hand, already complete',
  hi: 'Hindi — nearly complete already, not worth machine drafting',
};

/** Find GROQ_API_KEY: the environment first, then the backend's .env. */
function groqEnv() {
  const out = { key: process.env.GROQ_API_KEY, model: process.env.GROQ_MODEL };
  if (!out.key) {
    const envPath = path.join(__dirname, '..', '..', 'meraDhandaCrm-backend', '.env');
    if (fs.existsSync(envPath)) {
      for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
        const m = /^\s*(GROQ_API_KEY|GROQ_MODEL)\s*=\s*(.*)$/.exec(line);
        if (m) {
          const v = m[2].trim().replace(/^['"]|['"]$/g, '');
          if (v && !out[m[1] === 'GROQ_API_KEY' ? 'key' : 'model']) {
            out[m[1] === 'GROQ_API_KEY' ? 'key' : 'model'] = v;
          }
        }
      }
    }
  }
  out.model = out.model || 'openai/gpt-oss-120b';
  return out;
}

/*
 * A sense hint, so the model translates the accounting meaning. Without
 * this it reads "Credit" as praise often enough to matter.
 */
const SENSE = [
  [/^(dr|debit)$/i, 'the left-hand column of a double-entry ledger'],
  [/^(cr|credit)$/i, 'the right-hand column of a double-entry ledger, NOT praise'],
  [/balance/i, 'a money balance on an account'],
  [/invoice|bill/i, 'a sales bill given to a customer'],
  [/party|parties/i, 'a customer or supplier the shop trades with'],
  [/challan/i, 'a delivery challan document'],
  [/entry|entries|voucher/i, 'an accounting entry'],
  [/gst|tax|tds/i, 'an Indian tax term'],
  [/stock|item/i, 'printing stock held in the shop'],
];
const senseOf = (s) => {
  for (const [re, hint] of SENSE) if (re.test(s)) return hint;
  return 'a button or label in a print shop accounting app';
};

async function askGroq({ key, model }, term, langName) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    let r;
    try {
      r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0,
          // gpt-oss is a reasoning model: with a small budget the whole
          // allowance goes to thinking and content comes back empty.
          max_tokens: 400,
          reasoning_effort: 'low',
          messages: [
            {
              role: 'system',
              content: 'You translate short UI labels for an Indian print shop accounting app. '
                + 'Reply with ONLY the translated label. No quotes, no explanation, no English in brackets. '
                + 'Keep it short enough to fit a button. Keep any leading emoji or punctuation as it is.',
            },
            { role: 'user', content: `Translate to ${langName}: "${term}"\nMeaning: ${senseOf(term)}` },
          ],
        }),
      });
    } catch (e) {
      if (attempt === 3) return { error: e.message };
      await new Promise((z) => { setTimeout(z, 1000 * (attempt + 1)); });
      continue;
    }
    if (r.status === 429 || r.status >= 500) {
      // Rate limited or a wobble: back off and try again.
      const wait = Number(r.headers.get('retry-after')) * 1000 || 2000 * (attempt + 1);
      if (attempt === 3) return { error: `HTTP ${r.status}` };
      await new Promise((z) => { setTimeout(z, wait); });
      continue;
    }
    if (!r.ok) return { error: `HTTP ${r.status}: ${(await r.text()).slice(0, 90)}` };
    const j = await r.json();
    const text = (j.choices?.[0]?.message?.content || '').trim();
    if (!text) return { error: 'empty answer' };
    return { text: text.replace(/^["'`]|["'`]$/g, '').replace(/\s+/g, ' ').trim() };
  }
  return { error: 'gave up' };
}

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? (args[i + 1] || true) : null; };

const rows = scan();

async function runTranslate() {
  const out = String(flag('--translate'));
  const env = groqEnv();
  if (!env.key) {
    console.error('No GROQ_API_KEY. Put it in the environment or in');
    console.error('meraDhandaCrm-backend/.env, then run this again.');
    process.exit(1);
  }
  const only = flag('--langs') ? String(flag('--langs')).split(',') : Object.keys(DRAFTABLE);
  const langs = only.filter((l) => DRAFTABLE[l]);
  const limit = Number(flag('--limit')) || Infinity;

  only.filter((l) => !DRAFTABLE[l]).forEach((l) => {
    console.log(`skipping ${l}: ${REFUSED[l] || 'not a language this drafts'}`);
  });
  if (!langs.length) { console.error('Nothing left to draft.'); process.exit(1); }

  // One row per distinct string, so "Save" is asked once, not eleven times.
  const byEn = new Map();
  rows.forEach((r) => {
    const e = byEn.get(r.en) || { en: r.en, missing: new Set(), files: new Set() };
    r.missing.forEach((l) => e.missing.add(l));
    e.files.add(r.file);
    byEn.set(r.en, e);
  });
  // Resume: keep anything already filled in an existing file.
  const existing = new Map();
  if (fs.existsSync(out)) {
    const t = parseCsv(fs.readFileSync(out, 'utf8'));
    const h = t.shift().map((x) => x.trim().toLowerCase());
    const ei = h.indexOf('english');
    t.forEach((r) => {
      if (r[ei]) {
        const got = {};
        LANGS.forEach((l) => { const i = h.indexOf(l); if (i >= 0 && r[i]) got[l] = r[i]; });
        const ri = h.indexOf('reviewed');
        existing.set(r[ei], { got, reviewed: ri >= 0 ? r[ri] : '' });
      }
    });
    console.log(`resuming: ${existing.size} row(s) already in ${out}`);
  }

  const todo = [...byEn.values()]
    .filter((e) => langs.some((l) => e.missing.has(l) && !(existing.get(e.en)?.got || {})[l]))
    .slice(0, limit);
  console.log(`${todo.length} string(s) to draft into ${langs.join(', ')}  (model ${env.model})\n`);

  const result = new Map(existing);
  let done = 0; let failed = 0; let fromGlossary = 0;
  const started = Date.now();

  // Small batches: fast enough, and gentle on the rate limit.
  const BATCH = 6;
  for (let i = 0; i < todo.length; i += BATCH) {
    const slice = todo.slice(i, i + BATCH);
    await Promise.all(slice.map(async (e) => {
      const got = { ...(result.get(e.en)?.got || {}) };
      for (const l of langs) {
        if (!e.missing.has(l) || got[l]) continue;
        // A pinned term is used as-is: these have to agree with each other.
        const pinned = GLOSSARY[l] && GLOSSARY[l][e.en];
        if (pinned) { got[l] = pinned; fromGlossary += 1; continue; }
        const r = await askGroq(env, e.en, DRAFTABLE[l]);
        if (r.error) { failed += 1; } else { got[l] = r.text; }
      }
      result.set(e.en, { got, reviewed: result.get(e.en)?.reviewed || '' });
      done += 1;
      if (done % 25 === 0 || done === todo.length) {
        const rate = done / ((Date.now() - started) / 1000);
        process.stdout.write(`  ${done}/${todo.length} strings  (${rate.toFixed(1)}/s)\r`);
      }
    }));
  }
  console.log('');

  // Write every gap row, drafted or not, so the file is the whole job.
  const lines = [['english', ...LANGS, 'reviewed', 'needed', 'seen_in'].map(csvCell).join(',')];
  [...byEn.values()].sort((a, b) => a.en.localeCompare(b.en)).forEach((e) => {
    const got = result.get(e.en)?.got || {};
    lines.push([
      csvCell(e.en),
      ...LANGS.map((l) => csvCell(got[l] || '')),
      csvCell(result.get(e.en)?.reviewed || ''),
      csvCell([...e.missing].join(' ')),
      csvCell([...e.files].slice(0, 3).join(' ')),
    ].join(','));
  });
  fs.writeFileSync(out, lines.join('\n'), 'utf8');

  console.log(`\nWrote ${byEn.size} row(s) to ${out}`);
  console.log(`  ${fromGlossary} from the pinned glossary, ${done - failed} drafted, ${failed} failed`);
  console.log('\nNOTHING IS MARKED REVIEWED, and --import will not take a row until it is.');
  console.log('Read down the file, fix what is wrong, then put yes in the "reviewed" column.');
  if (Object.keys(REFUSED).some((l) => rows.some((r) => r.missing.includes(l)))) {
    console.log('\nMarwari was left blank on purpose — the model answers Hindi for it.');
  }
  process.exit(0);
}

if (flag('--translate')) {
  // Top-level return is legal in CommonJS: the module is already a function.
  runTranslate().catch((e) => { console.error(e.stack); process.exit(1); });
  return;
}


if (flag('--export')) {
  const out = String(flag('--export'));
  // One line per distinct English string: translating "Save" five times is
  // five chances to translate it five different ways.
  const byEn = new Map();
  rows.forEach((r) => {
    const e = byEn.get(r.en) || { en: r.en, missing: new Set(), files: new Set() };
    r.missing.forEach((l) => e.missing.add(l));
    e.files.add(r.file);
    byEn.set(r.en, e);
  });
  const lines = [['english', ...LANGS, 'needed', 'seen_in'].map(csvCell).join(',')];
  [...byEn.values()].sort((a, b) => a.en.localeCompare(b.en)).forEach((e) => {
    lines.push([
      csvCell(e.en), ...LANGS.map(() => csvCell('')),
      csvCell([...e.missing].join(' ')),
      csvCell([...e.files].slice(0, 3).join(' ')),
    ].join(','));
  });
  fs.writeFileSync(out, lines.join('\n'), 'utf8');
  console.log(`Wrote ${byEn.size} distinct strings to ${out}`);
  console.log('Fill the language columns you need and run --import. Leave a cell blank to skip it.');
  process.exit(0);
}

if (flag('--import')) {
  const file = String(flag('--import'));
  const apply = args.includes('--apply');
  const table = parseCsv(fs.readFileSync(file, 'utf8'));
  const head = table.shift().map((h) => h.trim().toLowerCase());
  const col = {}; LANGS.forEach((l) => { col[l] = head.indexOf(l); });
  const enCol = head.indexOf('english');
  if (enCol < 0) { console.error('No "english" column in ' + file); process.exit(1); }

  /*
   * A row only counts once somebody has ticked it.
   *
   * Machine output cannot flag its own guesses — asked to answer UNSURE
   * when unsure, the model did so zero times in 24 calls while inventing
   * Marwari. So the tick is the only thing standing between a draft and
   * a customer-facing label, and it is enforced here rather than left to
   * whoever runs the command.
   */
  const reviewedCol = head.indexOf('reviewed');
  const isReviewed = (r) => (reviewedCol < 0 ? false : /^(y|yes|true|ok|1|done)$/i.test((r[reviewedCol] || '').trim()));

  const tr = new Map();
  let unreviewed = 0;
  table.forEach((r) => {
    const en = r[enCol];
    if (!en) return;
    const got = {};
    LANGS.forEach((l) => { if (col[l] >= 0 && (r[col[l]] || '').trim()) got[l] = r[col[l]].trim(); });
    if (!Object.keys(got).length) return;
    if (!isReviewed(r)) { unreviewed += 1; return; }
    tr.set(en, got);
  });

  if (reviewedCol < 0) {
    console.error(`No "reviewed" column in ${file}.`);
    console.error("Add one and put yes on each row a speaker has checked.");
    process.exit(1);
  }
  console.log(`${tr.size} reviewed string(s) in ${file}`);
  if (unreviewed) console.log(`${unreviewed} translated but NOT reviewed — skipped.`);
  if (!tr.size) {
    console.error("\nNothing is marked reviewed, so nothing will be imported.");
    console.error('Put yes in the "reviewed" column for the rows a speaker has checked.');
    process.exit(1);
  }

  let touched = 0; let added = 0;
  const q = (s) => (s.includes("'") ? `"${s.replace(/"/g, '\\"')}"` : `'${s}'`);
  for (const file2 of walk(SRC)) {
    const full = path.join(__dirname, '..', path.relative(path.join(__dirname, '..'), file2));
    let s = fs.readFileSync(full, 'utf8');
    const before = s;
    s = s.replace(ENTRY, (entry, _qt, en) => {
      const got = tr.get(en);
      if (!got) return entry;
      const add = LANGS.filter((l) => got[l] && !hasLang(entry, l));
      if (!add.length) return entry;
      added += add.length;
      // Insert before the closing brace, keeping whatever is already there.
      const extra = add.map((l) => `${l}: ${q(got[l])}`).join(', ');
      return entry.replace(/\s*\}$/, (tail) => `, ${extra}${tail}`);
    });
    if (s !== before) { touched += 1; if (apply) fs.writeFileSync(full, s, 'utf8'); }
  }
  console.log(`${added} translation(s) would go into ${touched} file(s)`);
  if (!apply) console.log('Dry run. Re-run with --apply to write.');
  else console.log('Written. Run `npm run verify` and `npx vite build` before committing.');
  process.exit(0);
}

// Default: the report.
const byLang = {}; LANGS.forEach((l) => { byLang[l] = 0; });
rows.forEach((r) => r.missing.forEach((l) => { byLang[l] += 1; }));
const distinct = new Set(rows.map((r) => r.en));
let chars = 0;
rows.forEach((r) => { chars += r.en.length * r.missing.length; });

console.log('Untranslated UI strings\n');
console.log(`  entries with a gap : ${rows.length}`);
console.log(`  distinct strings   : ${distinct.size}`);
console.log(`  characters to send : ${chars.toLocaleString()}\n`);
console.log('  missing by language:');
LANGS.forEach((l) => { if (byLang[l]) console.log(`    ${l.padEnd(10)}${String(byLang[l]).padStart(5)}`); });
console.log('\n  worst files:');
const byFile = {};
rows.forEach((r) => { byFile[r.file] = (byFile[r.file] || 0) + 1; });
Object.entries(byFile).sort((a, b) => b[1] - a[1]).slice(0, 8)
  .forEach(([f, n]) => console.log(`    ${String(n).padStart(4)}  ${f.replace(/\\/g, '/')}`));
console.log('\n  Nothing here is broken: an untranslated label falls back to English.');
console.log('  Run with --export <file.csv> to get the strings out.');

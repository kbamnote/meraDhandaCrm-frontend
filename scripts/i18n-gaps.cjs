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

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? (args[i + 1] || true) : null; };

const rows = scan();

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

  const tr = new Map();
  table.forEach((r) => {
    const en = r[enCol];
    if (!en) return;
    const got = {};
    LANGS.forEach((l) => { if (col[l] >= 0 && (r[col[l]] || '').trim()) got[l] = r[col[l]].trim(); });
    if (Object.keys(got).length) tr.set(en, got);
  });
  console.log(`${tr.size} string(s) have at least one translation in ${file}`);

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

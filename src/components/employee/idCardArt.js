/**
 * The staff ID card: 56 × 88 mm, front and back, in Mr Print World's design.
 *
 * public/id-card/template.pdf holds the artwork in three layers: 1 the front
 * behind the person, 2 the front over the person, 3 the back. Everything below
 * is measured in the card's own points, from the bottom left.
 */
export const CARD = { w: 158.74, h: 249.45 };
/** Where the person stands: from under the logo to behind the green panel. */
export const PHOTO_BOX = { x: 0, y: 55, w: 158.74, h: 160 };
export const PHOTO_PX = { w: 1000, h: Math.round((1000 * 160) / 158.74) };
const FILES = '/id-card/';
const WHITE = 'white', SOFT = 'soft';

/** The design belongs to one company, so only that company is offered it. */
export const hasIdCard = (companyName) => /^mr\.?\s*print\s*world\b/i.test(String(companyName || '').trim());

export function cardDetails(data, year = new Date().getFullYear()) {
  const p = data.person || {};
  return {
    name: String(p.name || '').trim(), designation: String(p.designation || '').trim(), employeeNo: String(p.employeeId || '').trim(),
    blood: data.personal?.bloodGroup || '', issue: String(year), expire: String(year + 1), photo: data.personal?.idPhotoUrl || '',
  };
}

/** What still has to be filled in before the card is complete. */
export const missingDetails = (d) => [['photo', 'ID card photo'], ['designation', 'Designation'], ['employeeNo', 'Employee ID'], ['blood', 'Blood group']].filter(([k]) => !d[k]).map(([, label]) => label);

/** The card's fonts hold English letters only. */
export const canPrint = (text) => /^[\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019]*$/.test(text);

/** The words on each side. `measure(font, text, size)` gives a width in points. */
export function cardText(d, measure) {
  const fit = (font, text, size, max) => { const w = measure(font, text, size); return w > max ? (size * max) / w : size; };
  const middle = (font, text, size, y) => { const s = fit(font, text, size, 138); return { font, text, size: s, x: 79.4 - measure(font, text, s) / 2, y, ink: WHITE }; };
  const right = (text, y) => { const s = fit('poppins', text, 8.8, 42.5); return { font: 'poppins', text, size: s, x: 137.5 - measure('poppins', text, s), y: y + (8.8 - s) * 0.33, ink: SOFT }; };
  const used = (rows) => rows.filter((r) => r.text);
  return {
    front: used([middle('bold', d.name, 18.6, 36.4), middle('regular', d.designation, 11.4, 14)]),
    back: used([right(d.employeeNo, 197.1), right(d.blood, 186.6), right(d.issue, 176.1), right(d.expire, 165.7)]),
  };
}

const FONTS = { bold: 'RobotoCondensed-Bold.ttf', regular: 'RobotoCondensed-Regular.ttf', poppins: 'Poppins-Bold.ttf' };
const once = (make) => { let p; return () => { p ||= make().catch((e) => { p = null; throw e; }); return p; }; };
async function bytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url}`);
  return r.arrayBuffer();
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img); img.onerror = () => reject(new Error('Could not open the picture')); img.src = src;
  });
}

// ---- On screen --------------------------------------------------------------
const artwork = once(async () => {
  const [under, over, back] = await Promise.all(['front-under.png', 'front-over.png', 'back.png'].map((f) => loadImage(FILES + f)));
  await Promise.all(Object.entries(FONTS).map(async ([name, file]) => { const f = new window.FontFace(`idcard-${name}`, `url(${FILES}${file})`); await f.load(); document.fonts.add(f); }));
  return { under, over, back };
});

/** Draws both sides. `photo` is a picture already shaped to PHOTO_BOX, or null. */
export async function drawCard(front, back, details, photo) {
  const art = await artwork();
  const k = art.under.width / CARD.w;
  const canvases = { front, back };
  for (const c of [front, back]) { c.width = art.under.width; c.height = art.under.height; }
  const ctx = front.getContext('2d');
  ctx.drawImage(art.under, 0, 0, front.width, front.height);
  if (photo) ctx.drawImage(photo, PHOTO_BOX.x * k, (CARD.h - PHOTO_BOX.y - PHOTO_BOX.h) * k, PHOTO_BOX.w * k, PHOTO_BOX.h * k);
  ctx.drawImage(art.over, 0, 0, front.width, front.height);
  back.getContext('2d').drawImage(art.back, 0, 0, back.width, back.height);
  const measure = (font, text, size) => { ctx.font = `100px idcard-${font}`; return (ctx.measureText(text).width / 100) * size; };
  for (const [side, rows] of Object.entries(cardText(details, measure))) {
    const c = canvases[side].getContext('2d');
    for (const r of rows) { c.font = `${r.size * k}px idcard-${r.font}`; c.fillStyle = r.ink === WHITE ? '#fff' : '#ececec'; c.fillText(r.text, r.x * k, (CARD.h - r.y) * k); }
  }
}

// ---- For print --------------------------------------------------------------
/** An empty document with the artwork and fonts in it, and a way to add one card. */
async function cardSheet() {
  const [{ PDFDocument, cmyk }, { default: fontkit }, template, ...fonts] = await Promise.all([
    import('pdf-lib'), import('@pdf-lib/fontkit'), bytes(`${FILES}template.pdf`),
    ...Object.values(FONTS).map((f) => bytes(FILES + f)),
  ]);
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = Object.fromEntries(await Promise.all(Object.keys(FONTS).map(async (name, i) => [name, await pdf.embedFont(fonts[i], { subset: true })])));
  // Each layer is cut to its own page box: the back sits beside the front in the
  // artwork, and pdf-lib would otherwise take every layer from the corner.
  const layers = (await PDFDocument.load(template)).getPages();
  const [under, over, back] = await pdf.embedPages(layers, layers.map((page) => { const b = page.getMediaBox(); return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height }; }));
  const whole = { x: 0, y: 0, width: CARD.w, height: CARD.h };
  const write = (page, rows) => rows.forEach((r) => page.drawText(r.text, { x: r.x, y: r.y, size: r.size, font: font[r.font], color: r.ink === WHITE ? cmyk(0, 0, 0, 0) : cmyk(0.06, 0.05, 0.05, 0) }));
  const add = async (details, photo) => {
    const picture = photo ? await pdf.embedPng(photo) : null;
    const text = cardText(details, (f, t, s) => font[f].widthOfTextAtSize(t, s));
    const one = pdf.addPage([CARD.w, CARD.h]);
    one.drawPage(under, whole);
    if (picture) one.drawImage(picture, { x: PHOTO_BOX.x, y: PHOTO_BOX.y, width: PHOTO_BOX.w, height: PHOTO_BOX.h });
    one.drawPage(over, whole);
    write(one, text.front);
    const two = pdf.addPage([CARD.w, CARD.h]);
    two.drawPage(back, whole);
    write(two, text.back);
  };
  return { pdf, add };
}

export async function idCardPdf(details) {
  const [{ pdf, add }, photo] = await Promise.all([cardSheet(), details.photo ? bytes(details.photo) : null]);
  await add(details, photo);
  pdf.setTitle(`ID card - ${details.name}`);
  return pdf.save();
}

/** Many people's cards in one file, in the order given. Somebody whose photo
 *  will not load is left out and named, so one bad photo never stops the rest. */
export async function idCardsPdf(people, onEach = () => {}) {
  const { pdf, add } = await cardSheet();
  const failed = [];
  for (let i = 0; i < people.length; i += 4) {
    const some = people.slice(i, i + 4);
    const photos = await Promise.all(some.map((d) => bytes(d.photo).catch(() => null)));
    for (const [n, d] of some.entries()) {
      try { if (!photos[n]) throw new Error('no photo'); await add(d, photos[n]); } catch { failed.push(d.name); }
      onEach(i + n + 1);
      await new Promise((r) => { setTimeout(r, 0); }); // lets the count on screen move
    }
  }
  if (failed.length === people.length) throw new Error('No card could be made');
  pdf.setTitle('ID cards');
  return { file: await pdf.save(), failed };
}

const fileUrl = (file) => URL.createObjectURL(new Blob([file], { type: 'application/pdf' }));
const pdfUrl = async (details) => fileUrl(await idCardPdf(details));

/** Opens the browser's print window with the card in it, at its true size. */
export async function printIdCard(details) {
  const url = await pdfUrl(details);
  // A phone's browser cannot print a PDF inside a page, so there it opens on its own.
  if (navigator.pdfViewerEnabled === false) { window.location.assign(url); return; }
  document.getElementById('id-card-print')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'id-card-print'; frame.title = 'ID card'; frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
  await new Promise((resolve, reject) => { frame.onload = resolve; frame.onerror = reject; frame.src = url; document.body.append(frame); });
  frame.contentWindow.focus(); frame.contentWindow.print();
}

function save(url, name) {
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function downloadIdCard(details) {
  save(await pdfUrl(details), `ID card - ${details.name.replace(/[^\w .-]/g, '') || 'staff'}.pdf`);
}

/** Saves one file for everybody given; answers with the names left out. */
export async function downloadIdCards(people, onEach) {
  const { file, failed } = await idCardsPdf(people, onEach);
  const made = people.length - failed.length;
  save(fileUrl(file), `ID cards - ${made} ${made === 1 ? 'person' : 'people'}.pdf`);
  return failed;
}

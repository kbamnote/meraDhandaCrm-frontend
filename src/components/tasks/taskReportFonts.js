// Task-report-only Devanagari fallback. Never changes another report's default
// font. Mukta fonts are bundled locally under the SIL Open Font License.
let embedded;
const hasDevanagari = text => /[\u0900-\u097f]/.test(text);
const runs = text => text.split(/([\u0900-\u097f\u200c\u200d]+)/).filter(Boolean).map(part => ({ text: part, ...(hasDevanagari(part) ? { font: 'TaskDevanagari' } : {}) }));
const richText = value => {
  if (typeof value === 'string') return hasDevanagari(value) ? { text: runs(value) } : value;
  if (Array.isArray(value)) return value.map(richText);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, key === 'text' && typeof child === 'string' && hasDevanagari(child) ? runs(child) : richText(child)]));
};
export async function prepareTaskReportDocument(pdf, definition) {
  if (!hasDevanagari(JSON.stringify(definition))) return definition;
  if (!embedded) embedded = Promise.all(['Regular', 'Bold'].map(async weight => {
    const name = `Mukta-${weight}.ttf`;
    const response = await fetch(`${import.meta.env.BASE_URL}fonts/task-reports/${name}`);
    if (!response.ok) throw new Error('Task report font could not load');
    const bytes = new window.Uint8Array(await response.arrayBuffer());
    let binary = ''; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return [name, window.btoa(binary)];
  })).then(Object.fromEntries).catch(error => { embedded = null; throw error; });
  const extra = await embedded;
  pdf.vfs = { ...(pdf.vfs || {}), ...extra };
  pdf.fonts = {
    Roboto: { normal: 'Roboto-Regular.ttf', bold: 'Roboto-Medium.ttf', italics: 'Roboto-Italic.ttf', bolditalics: 'Roboto-MediumItalic.ttf' },
    ...(pdf.fonts || {}),
    TaskDevanagari: { normal: 'Mukta-Regular.ttf', bold: 'Mukta-Bold.ttf', italics: 'Mukta-Regular.ttf', bolditalics: 'Mukta-Bold.ttf' },
  };
  return richText(definition);
}

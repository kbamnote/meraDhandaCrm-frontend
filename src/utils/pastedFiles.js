/**
 * What was pasted into a chat box, when it is a photo or a file.
 *
 * Empty when it should stay ordinary text: cells copied from Excel arrive with
 * a picture of themselves as well, and it is the words that were wanted.
 */
export function pastedFiles(event) {
  const board = event.clipboardData;
  const types = Array.from(board?.types || []);
  if (types.includes('text/plain') && types.includes('text/html')) return [];
  const at = new Date().toLocaleString('sv-SE').replace(/[: ]/g, '-');
  // Every screenshot is called image.png, so each is given a name of its own.
  return Array.from(board?.files || []).map((file, i) => (/^image\.\w+$/i.test(file.name || 'image.png')
    ? new File([file], `Pasted-photo-${at}${i ? `-${i + 1}` : ''}.${(file.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: file.type })
    : file));
}

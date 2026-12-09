/**
 * pdfmake, loaded on demand and with its fonts actually attached.
 *
 * pdfmake is ~1 MB, so it is never in the first load — every caller imports it
 * at the moment the person asks for a file.
 *
 * The fonts are the part worth having in one place. `pdfmake/build/vfs_fonts`
 * has shipped two different shapes: older builds exported
 * `{ pdfMake: { vfs } }`, current ones (0.2.x) export the font table itself.
 * Reading only the old shape leaves `vfs` undefined, and pdfmake then fails at
 * the end of the build with "Roboto-Medium.ttf not found in virtual file
 * system" — which is how three separate PDF downloads in this app came to do
 * nothing at all. So the shape is resolved here, once.
 */
export async function loadPdfMake() {
  const [{ default: pdfMake }, fontsModule] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  const fonts = (fontsModule && fontsModule.default) || fontsModule;
  // In order: the old wrapper, the documented `vfs` key, the bare font table.
  const vfs = (fonts && fonts.pdfMake && fonts.pdfMake.vfs)
    || (fonts && fonts.vfs)
    || fonts;
  if (vfs) {
    if (typeof pdfMake.addVirtualFileSystem === 'function') {
      pdfMake.addVirtualFileSystem(vfs);
    }
    pdfMake.vfs = vfs;
  }
  return pdfMake;
}

export default loadPdfMake;

/**
 * A small copy of an uploaded picture, for places that draw it small.
 * Our picture store makes the copy from the address; any other address, and
 * one that already asks for a size, is returned as it is.
 */
export function smallImage(url, width) {
  const text = String(url || '');
  if (!/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/v\d+\//.test(text)) return url;
  return text.replace('/image/upload/', `/image/upload/c_limit,w_${width},q_auto,f_auto/`);
}

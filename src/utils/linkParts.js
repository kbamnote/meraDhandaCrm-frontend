/**
 * The web addresses inside a message. Used the same way by the website and the
 * phone app: keep the two copies alike.
 *
 * Only http and https ever become a link, so nothing a person sends can run
 * code or open another app. An address typed without them ("www.x.com",
 * "x.in/offer") is opened as https.
 */
const BARE = /^(www\.[^\s.]+\.\S+|([a-z0-9-]+\.)+(com|org|net|in)([/?#:]\S*)?|([a-z0-9-]+\.)+[a-z]{2,}\/\S+)$/i;
// "wa.me/91…" is an address; "approx.size/qty" is only shop shorthand.
const SHORT = /^([a-z0-9-]+\.)+(com|org|net|in|me|be|ly|gl|gle|co|io|ai|app|link|page|site|shop|store|online|info|biz|dev)([/?#:]|$)/i;

/** The full stop or bracket after an address belongs to the sentence. */
function trimmed(word) {
  let w = word;
  for (;;) {
    const last = w.slice(-1);
    if (/[.,;:!?'"*>\]}\u0964\u201d\u2019]/.test(last) || (last === ')' && !w.includes('('))) w = w.slice(0, -1);
    else return w;
  }
}

/** [{ text }, { text, url }, …], which joined together is the message again. */
export function linkParts(message) {
  const parts = [];
  const add = (text, url) => {
    if (!text) return;
    const before = parts[parts.length - 1];
    if (!url && before && !before.url) before.text += text;
    else parts.push(url ? { text, url } : { text });
  };
  for (const word of String(message ?? '').split(/(\s+)/)) {
    const at = word.search(/https?:\/\//i);
    const start = at >= 0 ? at : word.match(/^[('"*<[{\u201c\u2018]*/)[0].length;
    const address = trimmed(word.slice(start));
    const link = at >= 0 ? /^https?:\/\/[^\s/]/i.test(address)
      : /^www\./i.test(address) ? BARE.test(address) : BARE.test(address) && SHORT.test(address);
    if (!link) { add(word); continue; }
    add(word.slice(0, start));
    add(address, at >= 0 ? address : `https://${address}`);
    add(word.slice(start + address.length));
  }
  return parts;
}

import { linkParts } from '../../utils/linkParts';

/** A chat message with its web addresses made clickable, each in a new tab. */
export default function LinkedText({ text }) {
  return linkParts(text).map((p, i) => (p.url ? (
    <a key={i} href={p.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
      style={{ color: 'inherit', textDecoration: 'underline', wordBreak: 'break-word' }}>{p.text}</a>
  ) : p.text));
}

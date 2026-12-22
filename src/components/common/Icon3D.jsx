/**
 * Icon3D — the rendered 3D objects, for the few places that earn one.
 *
 * Ported from the phone app so the two look like one product. The rule
 * that came with them holds here too, for a different reason:
 *
 *   use one   on a section header, an empty state, a done moment
 *   never     in the sidebar, in a table row, or anywhere that repeats
 *
 * On the phone the reason was memory — a decoded bitmap costs
 * width x height x 4 bytes however small the file is, and a recycling
 * list pays it again per row. On the web the reason is taste: a 3D
 * object is an event. Put one on every row and it stops being an event
 * and starts being noise, and the screen reads like a toy rather than
 * a till.
 *
 * Fourteen icons, 124 KB for the set, shipped at 200px — enough for a
 * 64px slot on a 3x display. Vite fingerprints and caches them.
 *
 * These are RASTER. They do not take a colour, so anything that must
 * answer to state — an alert turning red, a disabled control going grey
 * — stays with the line icons in Icon.jsx. That is a feature: a warning
 * should look urgent, not charming.
 *
 * Source: 3dicons.co, CC0 — commercial use, no attribution required.
 */
import attendance from '../../assets/icons3d/attendance.webp';
import broadcast from '../../assets/icons3d/broadcast.webp';
import calendar from '../../assets/icons3d/calendar.webp';
import chart from '../../assets/icons3d/chart.webp';
import chat from '../../assets/icons3d/chat.webp';
import done from '../../assets/icons3d/done.webp';
import jobs from '../../assets/icons3d/jobs.webp';
import money from '../../assets/icons3d/money.webp';
import payroll from '../../assets/icons3d/payroll.webp';
import production from '../../assets/icons3d/production.webp';
import rupee from '../../assets/icons3d/rupee.webp';
import stock from '../../assets/icons3d/stock.webp';
import trophy from '../../assets/icons3d/trophy.webp';
import visits from '../../assets/icons3d/visits.webp';

// Static, because a computed import path cannot be bundled — the icon
// would simply be missing at run time with nothing said about it.
export const ICONS_3D = {
  attendance, broadcast, calendar, chart, chat, done,
  jobs, money, payroll, production, rupee, stock, trophy, visits,
};

export const ICON_3D_NAMES = Object.keys(ICONS_3D);

/**
 * `alt` is for an icon that carries meaning on its own. A section header
 * already says "Who is in" in words beside it, so the icon there is
 * decoration and is hidden from a screen reader rather than read out
 * twice.
 */
export default function Icon3D({ name, size = 26, alt = '', style, className }) {
  const src = ICONS_3D[name];
  if (!src) return null;
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      className={className}
      loading="lazy"
      decoding="async"
      style={{
        display: 'inline-block',
        verticalAlign: '-0.24em',
        flexShrink: 0,
        ...style,
      }}
    />
  );
}

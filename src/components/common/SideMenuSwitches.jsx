/**
 * The second half of a teammate's Access window: one switch for every entry of
 * the side menu. A switch shows what the person really gets, from their role,
 * the sections ticked above and the switches themselves, all taken together.
 */
import { useT } from '../../i18n/LanguageContext';
import { MENU, MENU_TEXT } from '../../config/menu';
import { MENU_ADMIN_ONLY, MENU_ALWAYS, menuAllowed, menuKey, menuModule, PERMISSION_CATALOG } from '../../config/access';
import { plainIconLabel } from './Icon';

const S = {
  title: { en: 'Side menu: page by page', hi: 'साइड मेन्यू: हर पेज अलग से', hinglish: 'Side menu: har page alag se', gu: 'સાઇડ મેનૂ: દરેક પેજ અલગથી', mr: 'साइड मेनू: प्रत्येक पेज वेगळे', mwr: 'साइड मेन्यू: हर पेज न्यारो' },
  hint: { en: 'Turn one page on or off for this person only. Turning a page on also gives View of its section above, without showing the section’s other pages.', hi: 'सिर्फ़ इस व्यक्ति के लिए एक पेज चालू या बंद करें। पेज चालू करने पर ऊपर उसके सेक्शन का View भी मिलता है, पर बाकी पेज नहीं दिखते।', hinglish: 'Sirf is person ke liye ek page on ya off karein. Page on karne par upar uske section ka View bhi milta hai, par baaki pages nahi dikhte.', gu: 'ફક્ત આ વ્યક્તિ માટે એક પેજ ચાલુ કે બંધ કરો. પેજ ચાલુ કરવાથી ઉપરના વિભાગનું View પણ મળે છે, પણ બીજાં પેજ દેખાતાં નથી.', mr: 'फक्त या व्यक्तीसाठी एक पेज सुरू किंवा बंद करा. पेज सुरू केल्यावर वरच्या विभागाचा View ही मिळतो, पण इतर पेज दिसत नाहीत.', mwr: 'खाली इण मिनख सारू एक पेज चालू या बंद करो। पेज चालू करण सूं ऊपर उणरै सेक्शन रो View भी मिळै, पण बाकी पेज कोनी दीखै।' },
  admin: { en: 'Admin only', hi: 'सिर्फ़ एडमिन', hinglish: 'Sirf admin', gu: 'માત્ર એડમિન', mr: 'फक्त अॅडमिन', mwr: 'खाली एडमिन' },
  always: { en: 'Always on', hi: 'हमेशा चालू', hinglish: 'Hamesha on', gu: 'હંમેશાં ચાલુ', mr: 'नेहमी सुरू', mwr: 'हमेशा चालू' },
  papers: { en: 'Also opens staff ID papers', hi: 'स्टाफ के पहचान-पत्र भी खुलते हैं', hinglish: 'Staff ke ID papers bhi khulte hain', gu: 'સ્ટાફના ઓળખપત્રો પણ ખૂલે છે', mr: 'कर्मचाऱ्यांची ओळखपत्रेही उघडतात', mwr: 'स्टाफ रा पहचान-पत्र भी खुलै' },
  needs: { en: 'Needs a department above', hi: 'ऊपर कोई विभाग चाहिए', hinglish: 'Upar koi department chahiye', gu: 'ઉપર કોઈ વિભાગ જોઈએ', mr: 'वर एखादा विभाग हवा', mwr: 'ऊपर कोई विभाग चाहिजै' },
};
const ITEMS = [...new Map(MENU.flatMap((s) => s.items).map((item) => [item.to, item])).values()];
const FEATURES = new Set(PERMISSION_CATALOG.flatMap((g) => g.features).map((f) => f.key));
// Never in this window, and the server refuses a save that carries them.
const NOT_HERE = /^(users|permissions|customRoles|apiKeys|webhooks|webhookLogs|companySettings|payroll|auditLogs)\./;

/** What was saved for this person beyond the ticks above: kept, not wiped. */
export function menuChoices(permissions) {
  return Object.fromEntries(Object.entries(permissions || {}).filter(([key, value]) => typeof value === 'boolean'
    && /^[a-zA-Z]+\.(read|write)$/.test(key) && !NOT_HERE.test(key) && !FEATURES.has(key.split('.')[0])));
}

const draftOf = (user, perms, menu) => ({
  role: user.role, customRole: user.customRole, active: true,
  permissions: { ...Object.fromEntries(Object.entries(perms).map(([key, p]) => [`${key}.read`, p.view])), ...menu },
});

/** The next state with this page on, or null when it cannot be given here. */
export function turnOn(item, user, perms, menu) {
  const key = `${menuKey(item.to)}.read`;
  const { [key]: _off, ...rest } = menu;
  let next = { perms, menu: rest };
  const sees = (state, x) => menuAllowed(x, draftOf(user, state.perms, state.menu));
  if (sees(next, item)) return next;
  if (MENU_ADMIN_ONLY.has(item.to)) return null;
  const before = new Set(ITEMS.filter((x) => sees(next, x)).map((x) => x.to));
  const mod = menuModule(item.to);
  if (mod && perms[mod]) next = { perms: { ...perms, [mod]: { ...perms[mod], view: true } }, menu: rest };
  else next = { perms, menu: { ...rest, [mod ? `${mod}.read` : key]: true } };
  if (!sees(next, item)) return null;
  // The section opens for this page alone: its other pages stay as they were.
  const others = ITEMS.filter((x) => x.to !== item.to && !before.has(x.to) && sees(next, x));
  return { perms: next.perms, menu: { ...next.menu, ...Object.fromEntries(others.map((x) => [`${menuKey(x.to)}.read`, false])) } };
}

/** The menu choices with this page off. A section given only by its switch goes back with it. */
export function turnOff(item, menu) {
  const mod = menuModule(item.to);
  const next = { ...menu, [`${menuKey(item.to)}.read`]: false };
  if (mod && !FEATURES.has(mod) && next[`${mod}.read`] === true) delete next[`${mod}.read`];
  return next;
}

export default function SideMenuSwitches({ user, perms, setPerms, menu, setMenu }) {
  const t = useT(S);
  const name = useT(MENU_TEXT);
  const draft = draftOf(user, perms, menu);
  const adminLike = ['admin', 'superadmin', 'owner'].includes(user.role);
  const toggle = (item, on) => {
    if (on) { setMenu(turnOff(item, menu)); return; }
    const next = turnOn(item, user, perms, menu);
    if (next) { setPerms(next.perms); setMenu(next.menu); }
  };
  return (
    <div data-testid="menu-switches">
      <div style={{ padding: '14px 12px 8px', borderTop: '2px solid var(--border)' }}>
        <b>{t('title')}</b>
        <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 3 }}>{t('hint')}</div>
      </div>
      {MENU.map((section) => (
        <div key={section.title}>
          <div style={{ background: 'var(--surface2)', padding: '6px 12px', fontSize: 11, fontWeight: 700, color: 'var(--text2)' }}>{name(section.title)}</div>
          {section.items.filter((item) => !item.first).map((item) => {
            const always = adminLike || MENU_ALWAYS.has(item.to);
            const on = always || menuAllowed(item, draft);
            const stuck = always || (!on && !turnOn(item, user, perms, menu));
            const label = plainIconLabel(name(item.label));
            return (
              <label key={item.to} style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 0, padding: '9px 12px', borderTop: '1px solid var(--border)', cursor: stuck ? 'default' : 'pointer' }}>
                <span style={{ flex: 1, color: stuck && !always ? 'var(--text3)' : 'var(--text)' }}>{label}</span>
                {item.to === '/hr-staff' && !stuck && <span style={{ fontSize: 11, color: 'var(--text2)' }}>{t('papers')}</span>}
                {stuck && <span style={{ fontSize: 11, color: 'var(--text3)' }}>{t(always ? 'always' : MENU_ADMIN_ONLY.has(item.to) ? 'admin' : 'needs')}</span>}
                <input type="checkbox" role="switch" aria-label={label} data-testid={`menu-${item.to}`} checked={on} disabled={stuck}
                  onChange={() => toggle(item, on)} style={{ width: 18, height: 18 }} />
              </label>
            );
          })}
        </div>
      ))}
    </div>
  );
}

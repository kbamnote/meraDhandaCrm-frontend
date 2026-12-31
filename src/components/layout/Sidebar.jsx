import { useState, useEffect, useMemo, useCallback, memo } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useT } from '../../i18n/LanguageContext';
import { analyticsDepartments, menuAllowed } from '../../config/access';
import { MENU, MENU_TEXT } from '../../config/menu';
import useStageCounts from '../../hooks/useStageCounts';
import { prefetchRoute } from '../../utils/prefetch';
import { smallImage } from '../../utils/smallImage';
import logo from '../../assets/logo.webp';
import Icon, { IconLabel, plainIconLabel } from '../common/Icon';

// Which job stage each nav row reports, so someone can see that eleven jobs are
// waiting in Designing without opening the page. 'active' is everything still in
// progress. A row not listed here carries no number: a badge people cannot act
// on is noise, and a wrong one is worse than none.
const STAGE_BADGE = {
  '/job-cards': 'active',
  '/designers': 'designer',
  '/designer': 'designer',
  '/designers-view': 'designer',
  '/jobsetter': 'jobsetter',
  '/production': 'production',
  '/qc': 'qc',
  '/dispatch': 'dispatch',
  '/hold': 'hold',
};

// Platform super-admins (MeraDhanda staff) operate the PLATFORM, not a CRM — so
// they get a focused nav (companies console + profile), never the tenant
// operational sections (Job Cards / Tasks / Designer / HR / …).
const PLATFORM_SECTIONS = [
  {
    title: 'Platform',
    items: [
      { to: '/platform', label: '👑 Platform Console', legacy: 'page-platform' },
      { to: '/platform-broadcast', label: '📢 Send Notification', legacy: 'page-platform-broadcast' },
      { to: '/profile',  label: '👤 My Profile',       legacy: 'page-profile' },
    ],
  },
];

// Which onboarding module each sidebar route belongs to. Routes not listed here
// are "core" and always shown. A module is hidden only if the tenant explicitly
// turned it off during onboarding (settings.modules[key] === false).
const MODULE_OF = {
  '/designers': 'designers', '/designer': 'designers', '/designers-view': 'designers', '/jobsetter': 'designers',
  '/machines': 'machines', '/machine-history': 'machines',
  '/qc': 'qcDispatch', '/dispatch': 'qcDispatch',
  '/hr-dashboard': 'hr', '/hr-staff': 'hr', '/hr-leaves': 'hr', '/hr-payroll': 'hr',
  '/hr-attendance': 'hr', '/attendance': 'hr', '/productivity': 'hr', '/kpi-scores': 'hr', '/my-leaves': 'hr', '/my-attendance': 'hr',
  '/my-salary': 'hr', '/dept-mgmt': 'hr', '/manage-depts': 'hr',
  '/bulk-orders': 'bulk', '/enquiry': 'bulk', '/sample-dm': 'bulk',
};

// Strips the emoji/icon prefix most labels carry, so searching "job" matches
// "📋 Job Cards" — the raw label starts with a symbol, not the word itself.

function Sidebar({ open, onClose }) {
  const { profile, tenant, isPlatformAdmin, signOut } = useAuth();
  const t = useT(MENU_TEXT);
  const navigate = useNavigate();
  const location = useLocation();
  const [q, setQ] = useState('');
  const [expandedSections, setExpandedSections] = useState({});
  const role = profile?.role;
  const custom = profile?.customRole;
  const modules = tenant?.settings?.modules || null;
  const isAdmin = ['admin', 'superadmin', 'owner'].includes(role);

  const canSee = useCallback((item) => {
    if (isAdmin && ['/my-attendance', '/my-leaves'].includes(item.to)) return false;
    if (item.platform) return isPlatformAdmin;
    // Hide a link only if its module was explicitly disabled in onboarding.
    if (item.to === '/admin' && isAdmin) return false;
    if (item.to === '/analytics' && (!!item.first !== isAdmin || !analyticsDepartments(profile, modules).length)) return false;
    const mod = MODULE_OF[item.to];
    if (mod && modules && modules[mod] === false) return false;
    return menuAllowed(item, profile);
  }, [isPlatformAdmin, modules, isAdmin, profile]);

  const onTrial = tenant && tenant.plan === 'trial';

  // Jobs per stage, counted server-side. Zero is not shown: an empty queue
  // needs no badge, and every row carrying a grey 0 buries the ones that matter.
  const stageCounts = useStageCounts();
  const badgeFor = useCallback((to) => {
    const key = STAGE_BADGE[to];
    if (!key) return 0;
    const n = key === 'active' ? stageCounts.active : (stageCounts.byStage[key] || 0);
    return Number(n) || 0;
  }, [stageCounts]);

  // Search matches the label on screen in any language, and its English name.
  // Typing a department's name shows everything inside that department.
  // Sections with no match collapse away instead of showing an empty title.
  const sections = isPlatformAdmin ? PLATFORM_SECTIONS : MENU;

  useEffect(() => {
    const activeSection = sections.find(sec =>
      sec.items.some(item => location.pathname === item.to || location.pathname.startsWith(item.to + '/'))
    );
    if (activeSection) {
      setExpandedSections(prev => ({ ...prev, [activeSection.title]: true }));
    }
  }, [location.pathname, sections]);

  const query = q.trim().toLowerCase();
  const visibleSections = useMemo(() => {
    const has = (label) => [t(label), label].some((l) => plainIconLabel(l).toLowerCase().includes(query));
    return sections
      .map((sec) => ({ ...sec, items: sec.items.filter(canSee) }))
      .map((sec) => ({
        ...sec,
        items: query && !has(sec.title) ? sec.items.filter((item) => has(item.label)) : sec.items,
      }))
      .filter((sec) => sec.items.length > 0);
  }, [sections, canSee, query, t]);

  const goToFirstMatch = (e) => {
    if (e.key !== 'Enter') return;
    const first = visibleSections[0]?.items[0];
    if (first) { navigate(first.to); onClose && onClose(); setQ(''); }
  };

  return (
    <>
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-logo" style={{ display: 'block' }}>
          <div className="company-identity">
            <img className="company-identity-logo" src={smallImage(tenant?.settings?.branding?.logo, 160) || logo} alt={`${tenant?.name || 'Company'} logo`} />
            <div className="company-identity-copy">
              <strong title={tenant?.name}>{tenant?.name || 'MeraDhanda CRM'}</strong>
              <span title={profile?.employeeId || profile?.id}>User ID: {profile?.employeeId || profile?.id || '—'}</span>
              <span title={profile?.customRole || role}>{profile?.customRole || String(role || '').replace(/_/g, ' ') || '—'}</span>
            </div>
          </div>
          {onTrial && (
            <a href="/billing" style={{ display: 'block', marginTop: 6, fontSize: 11, fontWeight: 500,
              color: tenant.expired ? '#FCA5A5' : '#FCD34D' }}>
              <IconLabel label={tenant.expired ? '⛔ Trial ended — upgrade' : `⏳ Trial · ${tenant.trialDaysLeft ?? 0} days left`} />
            </a>
          )}
        </div>
        <div style={{ padding: '0 12px 8px' }}>
          <div style={{ position: 'relative' }}>
            <Icon name="Search" size={15} className="sidebar-search-icon" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={goToFirstMatch}
              placeholder="Search menu…"
              style={{
                width: '100%', boxSizing: 'border-box',
                padding: '7px 28px 7px 30px',
                borderRadius: 8, border: '1px solid rgba(255,255,255,.14)',
                background: 'rgba(255,255,255,.08)', color: '#fff',
                fontSize: 13,
              }}
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ('')}
                aria-label="Clear search"
                style={{
                  position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', color: 'rgba(255,255,255,.6)', cursor: 'pointer', fontSize: 13,
                }}
              >
                <Icon name="X" size={14} />
              </button>
            )}
          </div>
        </div>
        <nav>
          {visibleSections.map(sec => {
            const isExpanded = !!expandedSections[sec.title] || query.length > 0;
            return (
            <div key={sec.title}>
              <div 
                className="sidebar-section-title"
                onClick={() => setExpandedSections(prev => ({ ...prev, [sec.title]: !prev[sec.title] }))}
                style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <span>{t(sec.title)}</span>
                <Icon name="ChevronDown" size={13} className={isExpanded ? 'sidebar-chevron is-expanded' : 'sidebar-chevron'} />
              </div>
              {isExpanded && sec.items.map(item => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onClose}
                  onMouseEnter={() => prefetchRoute(item.to)}
                  onTouchStart={() => prefetchRoute(item.to)}
                  data-legacy={item.legacy}
                  className={({ isActive }) => isActive ? 'active' : ''}
                  style={{ justifyContent: 'space-between' }}
                >
                  <IconLabel label={t(item.label)} route={item.to} />
                  {badgeFor(item.to) > 0 && (
                    <span
                      data-testid={`nav-count-${item.to}`}
                      title={`${badgeFor(item.to)} job${badgeFor(item.to) === 1 ? '' : 's'}`}
                      style={{
                        minWidth: 20, textAlign: 'center', padding: '1px 6px', borderRadius: 10,
                        fontSize: 11, fontWeight: 700, lineHeight: '16px',
                        background: 'rgba(255,255,255,.16)', color: '#fff', flexShrink: 0,
                      }}
                    >
                      {badgeFor(item.to) > 99 ? '99+' : badgeFor(item.to)}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
            );
          })}
          {query && visibleSections.length === 0 && (
            <div style={{ padding: '16px 16px', fontSize: 12, color: 'rgba(255,255,255,.55)' }}>
              No menu item matches "{q}"
            </div>
          )}
        </nav>
        <div style={{ marginTop: 'auto', padding: 16, borderTop: '1px solid rgba(255,255,255,.06)' }}>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,.55)', marginBottom: 8 }}>
            {profile?.name || profile?.email || 'Loading…'} <br/>
            <span style={{ fontSize: 10, opacity: .7 }}>{role || 'no role'} {custom ? `• ${custom}` : ''}</span>
          </div>
          <button className="btn btn-ghost btn-sm w-full" onClick={signOut} style={{ color: 'rgba(255,255,255,.85)' }}>
            <Icon name="LogOut" size={15} /> {t('Sign out')}
          </button>
        </div>
      </aside>
      <div className={`sidebar-overlay ${open ? 'open' : ''}`} onClick={onClose} />
    </>
  );
}

export default memo(Sidebar);

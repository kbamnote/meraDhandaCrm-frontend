import { memo } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { isSectionHidden } from '../../config/access';
import { useT } from '../../i18n/LanguageContext';
import LanguageSwitcher from '../common/LanguageSwitcher';
import NotificationBell from './NotificationBell';
import Icon from '../common/Icon';
import { restoreWidget } from '../../utils/chatWidgetVisibility';

const LABELS = {
  email: { en: 'Company Email', hinglish: 'Company Email', hi: 'कंपनी ईमेल', mr: 'कंपनी ईमेल', gu: 'કંપની ઈમેલ', mwr: 'कंपनी ईमेल' },
  chat: { en: 'Chat', hinglish: 'Chat', hi: 'चैट', mr: 'चॅट', gu: 'ચેટ', mwr: 'चैट' },
};

function Topbar({ onMenu, title }) {
  const { profile, tenant } = useAuth();
  const t = useT(LABELS);
  return (
    <header className="topbar">
      <div className="flex items-center gap-3 topbar-title">
        <button className="menu-toggle" onClick={onMenu} aria-label="Open menu"><Icon name="Menu" size={21} /></button>
        <h1>{title || tenant?.name || 'MeraDhanda CRM'}</h1>
      </div>
      <div className="flex items-center gap-3 topbar-actions">
        {profile && !isSectionHidden('/company-email', profile) && (
          <NavLink to="/company-email" className="btn btn-ghost btn-sm topbar-shortcut" title={t('email')} aria-label={t('email')}>
            <Icon name="Mail" size={18} /> <span>{t('email')}</span>
          </NavLink>
        )}
        {profile && !isSectionHidden('/chat', profile) && (
          <NavLink to="/chat" onClick={() => restoreWidget(profile.id)} className="btn btn-ghost btn-sm topbar-shortcut" title={t('chat')} aria-label={t('chat')}>
            <Icon name="MessageSquare" size={18} /> <span>{t('chat')}</span>
          </NavLink>
        )}
        <LanguageSwitcher />
        <NotificationBell />
        <span className="badge badge-blue">{profile?.role || 'guest'}</span>
      </div>
    </header>
  );
}

export default memo(Topbar);

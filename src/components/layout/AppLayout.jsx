import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import PhotoViewer from '../common/PhotoViewer';
import JobAlertPopup from '../common/JobAlertPopup';
import PaymentReminderPopup from '../common/PaymentReminderPopup';
import { useAuth } from '../../context/AuthContext';
import { menuHidden } from '../../config/access';
import AccessDenied from '../common/AccessDenied';
import ErrorBoundary from '../common/ErrorBoundary';
import { Loading } from '../common/Guards';
import { prefetchCoreRoutes } from '../../utils/prefetch';

// Fetched after the page itself, which should not wait for it.
const ChatWidget = lazy(() => import('./ChatWidget'));
const LeaveReturnBanner = lazy(() => import('../common/LeaveReturnBanner'));

// Apply the tenant's saved branding (theme class + accent colour + font size) to
// the whole app. Lives here so it covers every authenticated page.
function useBranding() {
  const { tenant } = useAuth();
  const b = (tenant && tenant.settings && tenant.settings.branding) || {};
  useEffect(() => {
    const body = document.body;
    body.className = body.className.replace(/\btheme-[\w-]+\b/g, '').trim();
    if (b.theme && b.theme !== 'default') body.classList.add(`theme-${b.theme}`);
    if (b.primaryColor) body.style.setProperty('--blue', b.primaryColor); else body.style.removeProperty('--blue');
    body.style.fontSize = b.fontSize ? `${b.fontSize}px` : '';
  }, [b.theme, b.primaryColor, b.fontSize]);
}

export default function AppLayout() {
  const [open, setOpen] = useState(false);
  const { profile } = useAuth();
  const { pathname, search } = useLocation();
  useBranding();

  // Idle-prefetch most-used pages in the background after initial render.
  useEffect(() => prefetchCoreRoutes(), []);

  // Stable callback so Sidebar doesn't re-render every time AppLayout renders.
  const handleClose = useCallback(() => setOpen(false), []);
  const handleMenu  = useCallback(() => setOpen(true),  []);
  return (
    <div className="crm-layout">
      <Sidebar open={open} onClose={handleClose} />
      <div className="main-area">
        <Topbar onMenu={handleMenu} />
        <main className="page-content">
          <ErrorBoundary quiet><Suspense fallback={null}><LeaveReturnBanner /></Suspense></ErrorBoundary>
          {/* A page switched off for this person stays shut to a typed address too. */}
          {/* Inside the layout, so the menu stays while a page loads or if it fails. */}
          <ErrorBoundary resetKey={pathname + search}>
            <Suspense fallback={<Loading label="" />}>
              {menuHidden(pathname, profile) ? <AccessDenied /> : <Outlet />}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <div id="toast-container" />
      {/* Global so a designer sees a new pool job from any page, not just the
          designer panel. Renders nothing unless an alert actually arrives. */}
      <ErrorBoundary quiet><JobAlertPopup /></ErrorBoundary>
      {/* The accountant's chase list. Silent unless a manager has switched
          it on, there is something to chase, and they have not seen it today. */}
      <ErrorBoundary quiet><PaymentReminderPopup /></ErrorBoundary>
      <ErrorBoundary quiet><Suspense fallback={null}><ChatWidget /></Suspense></ErrorBoundary>
      <ErrorBoundary quiet><PhotoViewer /></ErrorBoundary>
    </div>
  );
}

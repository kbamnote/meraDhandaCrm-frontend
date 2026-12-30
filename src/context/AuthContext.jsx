import { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { authApi, tenantApi, getToken, setToken, clearToken, savedSession, saveSession } from '../services/api';
import { authSocket } from '../services/realtime';

// Exported so tests can mount a screen with a ready-made profile. AuthProvider
// fetches on mount, so a test using it would race the request and every screen
// would render its logged-out branch instead of the one users actually see.
export const AuthContext = createContext(null);

// Keep the old object when nothing in it changed, so screens do not reload.
const unlessSame = (next) => (prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next);

export function AuthProvider({ children }) {
  const [saved] = useState(savedSession);
  const [user, setUser] = useState(saved?.user || null);       // { uid, email }
  const [profile, setProfile] = useState(saved?.profile || null); // users/{uid}
  const [tenant, setTenant] = useState(saved?.tenant || null);   // the user's company (plan/trial)
  const [loading, setLoading] = useState(!saved);

  useEffect(() => {
    (async () => {
      const token = getToken();
      if (token) {
        if (saved) authSocket(token);
        const company = tenantApi.get().catch(() => null);
        try {
          const me = await authApi.me();
          const t = await company;
          if (getToken() !== token) return; // signed out, or in as somebody else, meanwhile
          setUser(unlessSame(me.user));
          setProfile(unlessSame(me.profile));
          if (t) setTenant(unlessSame(t.tenant));
          authSocket(token);
        } catch (err) {
          // Already on their screen: only the server saying no signs them out,
          // not a dropped connection.
          if (saved && ![401, 403].includes(err?.response?.status)) return;
          if (saved && getToken() && getToken() !== token) return;
          clearToken();
          authSocket(null);
          setUser(null); setProfile(null); setTenant(null);
        }
      }
      setLoading(false);
    })();
  }, [saved]);

  useEffect(() => { if (user && profile && getToken()) saveSession(user, profile, tenant); }, [user, profile, tenant]);

  // Called by LoginPage / SignupPage after success.
  const login = useCallback((token, prof, tnt) => {
    setToken(token);
    setProfile(prof);
    setUser({ uid: prof?.id, email: prof?.email });
    setTenant(tnt || null);
    authSocket(token);
    if (!tnt) tenantApi.get().then((t) => setTenant(t.tenant)).catch(() => {});
  }, []);

  const signOut = useCallback(() => {
    clearToken();
    authSocket(null);
    setUser(null);
    setProfile(null);
    setTenant(null);
  }, []);

  const refreshTenant = useCallback(() => tenantApi.get().then((t) => setTenant(t.tenant)).catch(() => {}), []);

  const hasRole = useCallback((...roles) =>
    !!profile && (roles.includes(profile.role) || roles.includes(profile.customRole)), [profile]);

  const isPlatformAdmin = Boolean(profile && profile.platformAdmin);

  const value = useMemo(() => ({
    user, profile, tenant, loading, login, signOut, hasRole, isPlatformAdmin,
    refreshTenant, setProfile, setTenant,
  }), [user, profile, tenant, loading, login, signOut, hasRole, isPlatformAdmin, refreshTenant]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

import { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { authApi, tenantApi, getToken, setToken, clearToken } from '../services/api';
import { authSocket } from '../services/realtime';

// Exported so tests can mount a screen with a ready-made profile. AuthProvider
// fetches on mount, so a test using it would race the request and every screen
// would render its logged-out branch instead of the one users actually see.
export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);       // { uid, email }
  const [profile, setProfile] = useState(null); // users/{uid}
  const [tenant, setTenant] = useState(null);   // the user's company (plan/trial)
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const token = getToken();
      if (token) {
        try {
          const me = await authApi.me();
          setUser(me.user);
          setProfile(me.profile);
          authSocket(token);
          try { const t = await tenantApi.get(); setTenant(t.tenant); } catch { /* ignore */ }
        } catch {
          clearToken();
        }
      }
      setLoading(false);
    })();
  }, []);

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

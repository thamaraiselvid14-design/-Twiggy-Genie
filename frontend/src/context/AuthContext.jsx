import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api.js';

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_STORAGE_KEY) || '');
  const [profile, setProfile] = useState(null);
  const [allergens, setAllergens] = useState([]);
  const [authLoading, setAuthLoading] = useState(Boolean(sessionStorage.getItem(TOKEN_STORAGE_KEY)));

  const clearSession = useCallback(() => {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken('');
    setProfile(null);
    setAllergens([]);
    setAuthLoading(false);
  }, []);

  const refreshProfile = useCallback(
    async (tok = token) => {
      if (!tok) {
        clearSession();
        return null;
      }
      setAuthLoading(true);
      try {
        const [me, al] = await Promise.all([
          apiRequest('/api/profile/me', { token: tok }),
          apiRequest('/api/profile/me/allergens', { token: tok }),
        ]);
        setProfile(me);
        setAllergens((al.allergens || []).map((a) => (typeof a === 'string' ? a : a.code)));
        return me;
      } catch (err) {
        if (err.status === 401) {
          clearSession();
        }
        return null;
      } finally {
        setAuthLoading(false);
      }
    },
    [token, clearSession]
  );

  useEffect(() => {
    if (token) {
      refreshProfile(token);
    } else {
      setAuthLoading(false);
    }
  }, [token, refreshProfile]);

  const setAuthenticatedToken = useCallback((newToken) => {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, newToken);
    setToken(newToken);
  }, []);

  const logout = useCallback(async () => {
    if (token) {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST', token });
      } catch {
        // Ignore already-revoked/expired token errors
      }
    }
    clearSession();
  }, [token, clearSession]);

  return (
    <AuthContext.Provider
      value={{
        token,
        profile,
        allergens,
        authLoading,
        isAuthenticated: Boolean(token),
        setAuthenticatedToken,
        refreshProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api.js';

const ADMIN_TOKEN_KEY = 'twiggy_genie_admin_token';
const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  const [adminToken, setAdminToken] = useState(
    () => sessionStorage.getItem(ADMIN_TOKEN_KEY) || ''
  );
  const [admin, setAdmin] = useState(null);
  const [adminLoading, setAdminLoading] = useState(
    Boolean(sessionStorage.getItem(ADMIN_TOKEN_KEY))
  );

  const clearAdminSession = useCallback(() => {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    setAdminToken('');
    setAdmin(null);
    setAdminLoading(false);
  }, []);

  // Always verify role & active status with the backend (never trust storage alone).
  const verifyAdmin = useCallback(
    async (tok = adminToken) => {
      if (!tok) {
        clearAdminSession();
        return null;
      }
      setAdminLoading(true);
      try {
        const me = await apiRequest('/api/admin/auth/me', { token: tok });
        if (me.role !== 'admin' || !me.is_active) {
          clearAdminSession();
          return null;
        }
        setAdmin(me);
        return me;
      } catch {
        clearAdminSession();
        return null;
      } finally {
        setAdminLoading(false);
      }
    },
    [adminToken, clearAdminSession]
  );

  useEffect(() => {
    if (adminToken) verifyAdmin(adminToken);
    else setAdminLoading(false);
  }, [adminToken, verifyAdmin]);

  const setAuthenticatedAdmin = useCallback((tok, adminProfile) => {
    sessionStorage.setItem(ADMIN_TOKEN_KEY, tok);
    setAdminToken(tok);
    setAdmin(adminProfile);
    setAdminLoading(false);
  }, []);

  const adminLogout = useCallback(async () => {
    if (adminToken) {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST', token: adminToken });
      } catch {
        // Ignore expired token error on logout
      }
    }
    clearAdminSession();
  }, [adminToken, clearAdminSession]);

  return (
    <AdminAuthContext.Provider
      value={{
        adminToken,
        admin,
        adminLoading,
        isAdminAuthenticated: Boolean(adminToken && admin?.role === 'admin'),
        setAuthenticatedAdmin,
        adminLogout,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  return useContext(AdminAuthContext);
}

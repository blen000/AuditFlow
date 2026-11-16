"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { withAdminPermissions } from '@/lib/permissions';
import { logoutUser } from '@/app/actions/users';
import { getCsrfToken } from '@/lib/csrf';

type User = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  permissions?: string[];
  [key: string]: any;
};

type AuthContextType = {
  user: User | null;
  permissions: string[];
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (user: User) => void;
  logout: () => void;
  setUser: (u: User | null) => void;
  setUserPermissions: (p: string[]) => void;
  setIsAuthenticated: (b: boolean) => void;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Sign out after this long without any activity in any tab.
const SESSION_TIMEOUT_MS = Number(process.env.NEXT_PUBLIC_SESSION_TIMEOUT_MS) || 30 * 60 * 1000;
// While the user is active, renew the session this often. Access tokens last 1 hour,
// so an active user is never caught by an expired token.
const REFRESH_INTERVAL_MS = 10 * 60 * 1000;
// How often each tab re-checks idle time and whether a refresh is due.
const CHECK_INTERVAL_MS = 30 * 1000;
// Activity is recorded at most this often (mousemove fires constantly).
const ACTIVITY_WRITE_THROTTLE_MS = 5 * 1000;

// Shared across tabs through localStorage.
const LAST_ACTIVITY_KEY = 'lastActivity';
const LAST_REFRESH_KEY = 'lastSessionRefresh';
const LOGOUT_SIGNAL_KEY = 'authLogoutAt';

const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'] as const;

const readNumber = (key: string) => {
  try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
};
const writeValue = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* storage unavailable */ }
};

type MeResult = { status: 'ok'; user: User } | { status: 'signed-out' } | { status: 'error' };

/** Asks the server who is signed in. Only a 401/403 means "signed out"; anything else is a transient error. */
async function fetchMe(): Promise<MeResult> {
  try {
    const res = await fetch('/api/auth/me', { method: 'GET', cache: 'no-store', credentials: 'include' });
    if (res.ok) return { status: 'ok', user: (await res.json()).user };
    if (res.status === 401 || res.status === 403) return { status: 'signed-out' };
    return { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

async function refreshSession(): Promise<boolean> {
  try {
    const csrfToken = await getCsrfToken();
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'include',
      headers: csrfToken ? { 'X-CSRF-Token': csrfToken } : {},
    });
    return res.ok;
  } catch {
    return false;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const isRefreshingRef = useRef(false);
  const lastActivityWriteRef = useRef(0);

  const clearLocalAuthState = useCallback(() => {
    setUser(null);
    setPermissions([]);
    setIsAuthenticated(false);
    try { localStorage.removeItem('currentUser'); } catch { /* storage unavailable */ }
  }, []);

  const setAuthenticatedState = useCallback((u: any) => {
    setUser(u);
    setPermissions(withAdminPermissions(u?.role, u?.permissions || []));
    setIsAuthenticated(true);
  }, []);

  const recordActivity = useCallback((force = false) => {
    const now = Date.now();
    if (!force && now - lastActivityWriteRef.current < ACTIVITY_WRITE_THROTTLE_MS) return;
    lastActivityWriteRef.current = now;
    writeValue(LAST_ACTIVITY_KEY, now.toString());
  }, []);

  /** Leaves the session locally (e.g. another tab signed out) without calling the server. */
  const endLocally = useCallback(() => {
    clearLocalAuthState();
    try { router.push('/login'); } catch { /* navigation unavailable */ }
  }, [clearLocalAuthState, router]);

  const logout = useCallback(async () => {
    // Tell the other tabs first; they end their state without a second server call.
    writeValue(LOGOUT_SIGNAL_KEY, Date.now().toString());
    try {
      await logoutUser();
    } catch (e) {
      console.warn('Server logout failed:', e);
    }
    endLocally();
  }, [endLocally]);

  /**
   * Renews the session. If the refresh is rejected, confirms with the server before
   * signing out: another tab may simply have refreshed first.
   */
  const keepAlive = useCallback(async () => {
    if (isRefreshingRef.current) return;
    isRefreshingRef.current = true;
    // Claim the refresh so other tabs skip it.
    writeValue(LAST_REFRESH_KEY, Date.now().toString());
    try {
      if (await refreshSession()) return;
      const me = await fetchMe();
      if (me.status === 'signed-out') endLocally();
    } finally {
      isRefreshingRef.current = false;
    }
  }, [endLocally]);

  // Who is signed in when the app loads.
  useEffect(() => {
    let mounted = true;
    const bootstrap = async () => {
      setIsLoading(true);
      ['currentUser', 'user_role', 'userData', 'authUser', 'isAuthenticated'].forEach(k => {
        try { localStorage.removeItem(k); } catch { /* storage unavailable */ }
      });

      let me = await fetchMe();
      // A transient error is retried rather than treated as signed out.
      for (let attempt = 0; me.status === 'error' && attempt < 2; attempt++) {
        await sleep(1000 * (attempt + 1));
        me = await fetchMe();
      }
      // The access token may have lapsed while the session itself is still valid.
      if (me.status === 'signed-out' && (await refreshSession())) {
        me = await fetchMe();
      }

      if (!mounted) return;
      if (me.status === 'ok') {
        setAuthenticatedState(me.user);
      } else {
        clearLocalAuthState();
      }
      setIsLoading(false);
    };

    bootstrap();
    return () => { mounted = false; };
  }, [clearLocalAuthState, setAuthenticatedState]);

  // While signed in: track activity, sign out when idle, renew the session while active.
  useEffect(() => {
    if (!isAuthenticated) return;

    // Coming back to a tab after the idle limit passed (e.g. after sleep) signs out at once.
    const lastSeen = readNumber(LAST_ACTIVITY_KEY);
    if (lastSeen && Date.now() - lastSeen > SESSION_TIMEOUT_MS) {
      logout();
      return;
    }
    recordActivity(true);

    const onActivity = () => recordActivity();

    const check = () => {
      const now = Date.now();
      // Activity in any tab counts, since all tabs share LAST_ACTIVITY_KEY.
      const lastActivity = readNumber(LAST_ACTIVITY_KEY) || now;
      if (now - lastActivity > SESSION_TIMEOUT_MS) {
        logout();
        return;
      }
      const lastRefresh = readNumber(LAST_REFRESH_KEY);
      if (now - lastRefresh > REFRESH_INTERVAL_MS && lastActivity > lastRefresh) {
        keepAlive();
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === LOGOUT_SIGNAL_KEY && e.newValue) endLocally();
    };

    ACTIVITY_EVENTS.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(check, CHECK_INTERVAL_MS);

    return () => {
      ACTIVITY_EVENTS.forEach((ev) => window.removeEventListener(ev, onActivity));
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
    };
  }, [isAuthenticated, logout, keepAlive, endLocally, recordActivity]);

  const login = (u: User) => {
    setAuthenticatedState(u);
    const now = Date.now().toString();
    writeValue(LAST_ACTIVITY_KEY, now);
    // A fresh login is a fresh session; no refresh is due yet.
    writeValue(LAST_REFRESH_KEY, now);

    if (u.requirePasswordChange) {
      router.push('/force-password-change');
    }
  };

  const handleSetUser = (u: User | null) => {
    setUser(u);
    setPermissions(u ? withAdminPermissions(u.role, u.permissions || []) : []);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        permissions,
        isAuthenticated,
        isLoading,
        login,
        logout,
        setUser: handleSetUser,
        setUserPermissions: setPermissions,
        setIsAuthenticated,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}

export default AuthContext;

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { DietaryPreferences } from '@arogya/shared';
import i18n from '../i18n/index.js';
import { api, setAccessToken } from './api.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'USER' | 'ADMIN';
  locale: string;
  dietaryPrefs: DietaryPreferences;
  retainImages: boolean;
  createdAt: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (name: string, email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const applyUser = useCallback((next: AuthUser | null) => {
    setUser(next);
    if (next?.locale) {
      void i18n.changeLanguage(next.locale);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await api.refreshSession();
        if (token) {
          const me = await api.get<AuthUser>('/users/me');
          if (active) applyUser(me);
        }
      } catch {
        if (active) applyUser(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [applyUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.post<{ accessToken: string; user: AuthUser }>('/auth/login', {
        email,
        password,
      });
      queryClient.clear();
      setAccessToken(res.accessToken);
      applyUser(res.user);
      return res.user;
    },
    [applyUser, queryClient]
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const res = await api.post<{ accessToken: string; user: AuthUser }>('/auth/register', {
        name,
        email,
        password,
        locale: i18n.language || 'en',
      });
      queryClient.clear();
      setAccessToken(res.accessToken);
      applyUser(res.user);
      return res.user;
    },
    [applyUser, queryClient]
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Clear local session regardless
    }
    setAccessToken(null);
    queryClient.clear();
    applyUser(null);
  }, [applyUser, queryClient]);

  const refreshUser = useCallback(async () => {
    const me = await api.get<AuthUser>('/users/me');
    applyUser(me);
  }, [applyUser]);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

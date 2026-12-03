import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  fetchCurrentUser,
  fetchSession,
  loginAdmin as apiLoginAdmin,
  loginStudent as apiLoginStudent,
  logoutSession,
  registerStudent as apiRegisterStudent,
  type LoginPayload,
  type RegisterPayload,
} from '../api/authApi';
import { useTheme, normalizeThemeMode } from './ThemeContext';
import type { User } from '../types/auth';

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  hasPermission: (permission: string) => boolean;
  registerStudent: (payload: RegisterPayload) => Promise<User>;
  loginStudent: (payload: LoginPayload) => Promise<User>;
  loginAdmin: (payload: LoginPayload) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const { setTheme, setCustomAccent, setCustomSecondary } = useTheme();

  const syncUserTheme = useCallback(
    (u: User | null) => {
      if (u?.theme_preference) {
        setTheme(normalizeThemeMode(u.theme_preference));
      }
      if (u?.custom_accent) {
        setCustomAccent(u.custom_accent);
      }
      if (u?.custom_secondary) {
        setCustomSecondary(u.custom_secondary);
      }
    },
    [setTheme, setCustomAccent, setCustomSecondary],
  );

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const current = await fetchCurrentUser();
      setUser(current);
      syncUserTheme(current);
      return current;
    } catch {
      setUser(null);
      return null;
    }
  }, [syncUserTheme]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const current = await fetchSession();
        if (active) {
          setUser(current);
          syncUserTheme(current);
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [syncUserTheme]);

  const registerStudent = useCallback(
    async (payload: RegisterPayload): Promise<User> => {
      const res = await apiRegisterStudent(payload);
      setUser(res.user);
      syncUserTheme(res.user);
      return res.user;
    },
    [syncUserTheme],
  );

  const loginStudent = useCallback(
    async (payload: LoginPayload): Promise<User> => {
      const res = await apiLoginStudent(payload);
      setUser(res.user);
      syncUserTheme(res.user);
      return res.user;
    },
    [syncUserTheme],
  );

  const loginAdmin = useCallback(
    async (payload: LoginPayload): Promise<User> => {
      const res = await apiLoginAdmin(payload);
      setUser(res.user);
      syncUserTheme(res.user);
      return res.user;
    },
    [syncUserTheme],
  );

  const logout = useCallback(async () => {
    await logoutSession();
    setUser(null);
  }, []);

  const hasPermission = useCallback(
    (permission: string): boolean => {
      if (!user) return false;
      if (user.role === 'super_admin') return true;
      return Array.isArray(user.permissions) && user.permissions.includes(permission);
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        hasPermission,
        registerStudent,
        loginStudent,
        loginAdmin,
        logout,
        refreshUser,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

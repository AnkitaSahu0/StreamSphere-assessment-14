'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getDeviceFingerprint, getStoredTokens, setStoredTokens } from './api';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'viewer' | 'content_editor' | 'media_ops_engineer' | 'subscription_support' | 'administrator';
}

export interface UserSubscription {
  id: string;
  plan_id: string;
  plan_name: string;
  status: string;
  current_period_end: string;
  max_resolution: string;
  max_concurrent_devices: number;
  tier_rank: number;
  price_cents: number;
}

export interface UserEntitlement {
  id: string;
  tier_rank: number;
  max_resolution: string;
  max_concurrent_devices: number;
  status: string;
  valid_until: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  subscription: UserSubscription | null;
  entitlement: UserEntitlement | null;
  loading: boolean;
  isStaff: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (email: string, password: string, fullName: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const STAFF_ROLES = new Set(['content_editor', 'media_ops_engineer', 'subscription_support', 'administrator']);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [subscription, setSubscription] = useState<UserSubscription | null>(null);
  const [entitlement, setEntitlement] = useState<UserEntitlement | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setUser(null);
      setSubscription(null);
      setEntitlement(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiFetch<{
        user: AuthUser;
        subscription: UserSubscription | null;
        entitlement: UserEntitlement | null;
      }>('/auth/me');
      setUser(data.user);
      setSubscription(data.subscription);
      setEntitlement(data.entitlement);
    } catch {
      setStoredTokens(null, null);
      setUser(null);
      setSubscription(null);
      setEntitlement(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{
      user: AuthUser;
      accessToken: string;
      refreshToken: string;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        deviceFingerprint: getDeviceFingerprint()
      })
    });
    setStoredTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    await refreshProfile();
    return res.user;
  };

  const register = async (email: string, password: string, fullName: string) => {
    const res = await apiFetch<{
      user: AuthUser;
      accessToken: string;
      refreshToken: string;
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, fullName })
    });
    setStoredTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    await refreshProfile();
    return res.user;
  };

  const logout = async () => {
    const { refreshToken } = getStoredTokens();
    try {
      await apiFetch('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken })
      });
    } catch {
      // Clear local session regardless
    }
    setStoredTokens(null, null);
    setUser(null);
    setSubscription(null);
    setEntitlement(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        subscription,
        entitlement,
        loading,
        isStaff: Boolean(user && STAFF_ROLES.has(user.role)),
        login,
        register,
        logout,
        refreshProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

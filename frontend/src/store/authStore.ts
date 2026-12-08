import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { AuthUser, RoleKey } from '../types';

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  setSession: (user: AuthUser, accessToken: string, refreshToken: string) => void;
  setAccessToken: (accessToken: string) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      setSession: (user, accessToken, refreshToken) => set({ user, accessToken, refreshToken }),
      setAccessToken: (accessToken) => set({ accessToken }),
      clearSession: () => set({ user: null, accessToken: null, refreshToken: null }),
    }),
    {
      name: 'recoveriq-auth-storage',
    }
  )
);

export function getHomeRouteForRole(role?: RoleKey): string {
  switch (role) {
    case 'EXECUTIVE_ADMIN':
      return '/executive';
    case 'LEVEL1_MANAGER':
    case 'LEVEL2_MANAGER':
      return '/manager';
    case 'FIELD_AGENT':
      return '/agent';
    default:
      return '/login';
  }
}

'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Role } from '@dimai/shared';

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  userId: string | null;
  email: string | null;
  role: Role | null;
  setSession: (input: {
    accessToken: string;
    refreshToken: string;
    userId: string;
    email: string;
    role?: Role;
  }) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      userId: null,
      email: null,
      role: null,
      setSession: (input) =>
        set({
          accessToken: input.accessToken,
          refreshToken: input.refreshToken,
          userId: input.userId,
          email: input.email,
          role: input.role ?? 'user',
        }),
      clear: () =>
        set({
          accessToken: null,
          refreshToken: null,
          userId: null,
          email: null,
          role: null,
        }),
    }),
    { name: 'dimai-auth' },
  ),
);

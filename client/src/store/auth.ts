'use client';

import { create } from 'zustand';
import type { Player, User } from '@/types/game';
import { api } from '@/lib/api';

interface AuthState {
  user: User | null;
  player: Player | null;
  token: string | null;
  loading: boolean;
  error: string | null;
  setAuth: (
    userOrToken: User | string | null,
    player?: Player | null,
    refreshToken?: string | null,
    user?: User | null,
  ) => void;
  setPlayer: (player: Player) => void;
  refreshPlayer: () => Promise<void>;
  logout: () => void;
  clearError: () => void;
}

function readToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('accessToken');
}

function readStoredUser(): User | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('authUser');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as User;
    return parsed && typeof parsed.role === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: readStoredUser(),
  player: null,
  token: readToken(),
  loading: false,
  error: null,

  setAuth: (userOrToken, player, refreshToken, user) => {
    if (typeof userOrToken === 'string') {
      if (typeof window !== 'undefined') {
        localStorage.setItem('accessToken', userOrToken);
        if (refreshToken) {
          localStorage.setItem('refreshToken', refreshToken);
        }
        if (user) {
          localStorage.setItem(
            'authUser',
            JSON.stringify({
              id: user.id,
              email: user.email,
              username: user.username,
              role: user.role,
              isGuest: user.isGuest,
            }),
          );
        }
      }
      set({
        token: userOrToken,
        player: player ?? get().player,
        user: user ?? get().user,
        error: null,
      });
      return;
    }
    if (typeof window !== 'undefined' && userOrToken) {
      localStorage.setItem(
        'authUser',
        JSON.stringify({
          id: userOrToken.id,
          email: userOrToken.email,
          username: userOrToken.username,
          role: userOrToken.role,
          isGuest: userOrToken.isGuest,
        }),
      );
    }
    set({ user: userOrToken, player: player ?? null, error: null });
  },

  setPlayer: (player) => set({ player }),

  refreshPlayer: async () => {
    set({ loading: true, error: null });
    try {
      const player = (await api.me()) as Player;
      const currentUser = get().user;
      const nextUser =
        player?.user?.role && currentUser
          ? { ...currentUser, role: player.user.role }
          : currentUser;
      set({
        player,
        user: nextUser,
        loading: false,
        token: readToken(),
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error';
      set({ error: msg, loading: false });
      if (
        msg.includes('Unauthorized') ||
        msg.includes('401') ||
        msg.includes('not found') ||
        msg.includes('Sesión expirada')
      ) {
        get().logout();
      }
    }
  },

  logout: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('authUser');
    }
    set({ user: null, player: null, token: null, error: null });
  },

  clearError: () => set({ error: null }),
}));

export const useAuth = useAuthStore;

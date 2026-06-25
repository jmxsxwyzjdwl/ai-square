'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AuthApi, RoomApi, getToken, clearTokens } from '@/lib/api';
import type { MeInfo, Room } from '@/lib/types';

interface WorkspaceContextValue {
  me: MeInfo | null;
  rooms: Room[];
  loading: boolean;
  refreshRooms: () => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<MeInfo | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshRooms = useCallback(async () => {
    const list = await RoomApi.list();
    setRooms(list);
  }, []);

  // 重新拉取用户信息与房间列表；登录成功后调用以避免 WorkspaceProvider
  // 因 useEffect 仅执行一次而持有旧的空状态，导致 AppShell 鉴权重定向回 /login
  const refreshAuth = useCallback(async () => {
    if (!getToken()) return;
    setLoading(true);
    try {
      const [user, list] = await Promise.all([AuthApi.me(), RoomApi.list()]);
      setMe(user);
      setRooms(list);
    } catch {
      clearTokens();
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    Promise.all([AuthApi.me(), RoomApi.list()])
      .then(([user, list]) => {
        setMe(user);
        setRooms(list);
      })
      .catch(() => {
        clearTokens();
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <WorkspaceContext.Provider value={{ me, rooms, loading, refreshRooms, refreshAuth }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}

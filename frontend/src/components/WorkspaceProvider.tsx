'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AuthApi, RoomApi, getToken, clearTokens } from '@/lib/api';
import type { MeInfo, Room } from '@/lib/types';

interface WorkspaceContextValue {
  me: MeInfo | null;
  rooms: Room[];
  loading: boolean;
  refreshRooms: () => Promise<void>;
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
    <WorkspaceContext.Provider value={{ me, rooms, loading, refreshRooms }}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}

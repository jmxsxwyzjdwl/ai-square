'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { clearTokens } from '@/lib/api';
import { getProductGroupType } from '@/lib/group-product';
import { useWorkspace } from './WorkspaceProvider';
import AppSettingsModal from './AppSettingsModal';
import { useDeleteRoom } from '@/hooks/useDeleteRoom';

interface AppShellProps {
  children: React.ReactNode;
  title?: string;
  activeRoomId?: string;
  onCreateGroup?: () => void;
}

export default function AppShell({ children, title, activeRoomId = '', onCreateGroup }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { me, rooms, loading, refreshRooms } = useWorkspace();
  const { deleteRoom } = useDeleteRoom();
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    if (!loading && !me) router.replace('/login');
  }, [loading, me, router]);

  if (loading || !me) {
    return <div className="flex min-h-screen items-center justify-center text-slate-500">加载中...</div>;
  }

  const isChat = pathname.startsWith('/chat');

  return (
    <div className="flex h-screen max-h-screen overflow-hidden">
      <aside className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="border-b border-slate-100 p-5">
          <div className="text-xl font-bold text-brand-700">AI Square</div>
          <div className="mt-1 text-xs text-slate-500">多 AI 聚合群聊</div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">群聊</div>
          <div className="space-y-1">
            {rooms.map((room) => {
              const typeMeta = getProductGroupType(room.groupType);
              const active = isChat && activeRoomId === room.id;
              return (
                <div
                  key={room.id}
                  className={`group flex items-center gap-1 rounded-xl ${
                    active ? 'bg-brand-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <Link
                    href={`/chat?room=${room.id}`}
                    className={`flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-sm ${
                      active ? 'font-semibold text-brand-700' : 'text-slate-600'
                    }`}
                  >
                    <span className="truncate flex-1">{room.name}</span>
                    <span className="shrink-0 rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] text-orange-600">
                      {typeMeta.shortLabel}
                    </span>
                  </Link>
                  <button
                    type="button"
                    title="删除群聊"
                    className="mr-2 hidden shrink-0 rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-500 group-hover:block"
                    onClick={(e) => {
                      e.preventDefault();
                      void deleteRoom(room.id, room.name, { activeRoomId });
                    }}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="mt-3 flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-sm text-slate-600 hover:border-brand-300 hover:bg-brand-50/50 hover:text-brand-700"
            onClick={onCreateGroup}
          >
            + 创建新群聊
          </button>

          <div className="mb-2 mt-6 text-[11px] font-semibold uppercase tracking-wide text-slate-400">账户</div>
          <nav className="space-y-1">
            <Link
              href="/profile"
              className={`block rounded-xl px-3 py-2.5 text-sm ${
                pathname.startsWith('/profile') ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              个人中心
            </Link>
            {me.role === 'ADMIN' && (
              <Link
                href="/admin"
                className={`block rounded-xl px-3 py-2.5 text-sm ${
                  pathname.startsWith('/admin') ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                管理后台
              </Link>
            )}
          </nav>
        </div>

        <div className="border-t border-slate-100 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-100 text-sm font-semibold text-violet-700">
              {(me.nickname ?? me.email).slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-slate-800">{me.nickname ?? '本地用户'}</div>
              <button
                type="button"
                className="text-xs text-slate-500 hover:text-brand-600"
                onClick={() => setSettingsOpen(true)}
              >
                设置
              </button>
            </div>
          </div>
          <button
            type="button"
            className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
            onClick={() => {
              clearTokens();
              router.replace('/login');
            }}
          >
            退出登录
          </button>
        </div>
      </aside>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {title && (
          <header className="border-b border-slate-200 bg-white px-6 py-3">
            <h1 className="text-base font-semibold text-slate-900">{title}</h1>
          </header>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </main>

      <AppSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onChanged={() => void refreshRooms()}
      />
    </div>
  );
}

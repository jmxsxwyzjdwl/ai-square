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
    return <div className="flex min-h-screen items-center justify-center text-slate-400">加载中...</div>;
  }

  const isChat = pathname.startsWith('/chat');

  return (
    <div className="flex h-screen max-h-screen overflow-hidden">
      <aside className="flex h-full w-72 shrink-0 flex-col border-r border-slate-200/70 bg-white/70 backdrop-blur-xl">
        {/* Logo 区域 */}
        <div className="border-b border-slate-100 px-5 py-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-base font-bold text-white shadow-md shadow-brand-500/30">
              AI
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight text-slate-900">AI Square</div>
              <div className="text-[11px] text-slate-400">多 AI 聚合群聊</div>
            </div>
          </div>
        </div>

        {/* 群聊列表 */}
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">群聊</div>
          <div className="space-y-0.5">
            {rooms.map((room) => {
              const typeMeta = getProductGroupType(room.groupType);
              const active = isChat && activeRoomId === room.id;
              return (
                <div
                  key={room.id}
                  className={`group flex items-center gap-1 rounded-xl transition-all ${
                    active
                      ? 'bg-gradient-to-r from-brand-50 to-brand-50/30 shadow-sm'
                      : 'hover:bg-slate-100/70'
                  }`}
                >
                  <Link
                    href={`/chat?room=${room.id}`}
                    className={`flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-sm ${
                      active ? 'font-semibold text-brand-700' : 'text-slate-600'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full transition-all ${
                        active ? 'bg-brand-500' : 'bg-slate-300 group-hover:bg-slate-400'
                      }`}
                    />
                    <span className="truncate flex-1">{room.name}</span>
                    <span className="shrink-0 rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] text-orange-600">
                      {typeMeta.shortLabel}
                    </span>
                  </Link>
                  <button
                    type="button"
                    title="删除群聊"
                    className="mr-2 hidden shrink-0 rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-500 group-hover:block"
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
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2.5 text-sm font-medium text-slate-500 transition-all hover:border-brand-500 hover:bg-brand-50/40 hover:text-brand-600"
            onClick={onCreateGroup}
          >
            <span className="text-base leading-none">+</span> 创建新群聊
          </button>

          {/* 账户区域 */}
          <div className="mb-2 mt-6 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">账户</div>
          <nav className="space-y-0.5">
            <Link
              href="/profile"
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition-all ${
                pathname.startsWith('/profile')
                  ? 'bg-brand-50 font-medium text-brand-700'
                  : 'text-slate-600 hover:bg-slate-100/70'
              }`}
            >
              <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.5 20.25a7.5 7.5 0 0115 0" />
              </svg>
              个人中心
            </Link>
            {me.role === 'ADMIN' && (
              <Link
                href="/admin"
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition-all ${
                  pathname.startsWith('/admin')
                    ? 'bg-brand-50 font-medium text-brand-700'
                    : 'text-slate-600 hover:bg-slate-100/70'
                }`}
              >
                <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h12M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5" />
                </svg>
                管理后台
              </Link>
            )}
          </nav>
        </div>

        {/* 底部用户卡片 */}
        <div className="border-t border-slate-100 p-3">
          <div className="flex items-center gap-3 rounded-xl bg-slate-50/80 p-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-400 to-violet-600 text-sm font-bold text-white shadow-sm">
              {(me.nickname ?? me.email).slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-slate-800">{me.nickname ?? '本地用户'}</div>
              <button
                type="button"
                className="text-xs text-slate-400 transition hover:text-brand-600"
                onClick={() => setSettingsOpen(true)}
              >
                设置
              </button>
            </div>
          </div>
          <button
            type="button"
            className="mt-2 w-full rounded-xl px-3 py-2 text-sm text-slate-400 transition hover:bg-red-50 hover:text-red-500"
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

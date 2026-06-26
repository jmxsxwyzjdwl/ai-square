'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import AiSquareMascot from '@/components/AiSquareMascot';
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
  const [roomKeyword, setRoomKeyword] = useState('');

  useEffect(() => {
    if (!loading && !me) router.replace('/login');
  }, [loading, me, router]);

  const isChat = pathname.startsWith('/chat');
  const visibleRooms = useMemo(
    () => rooms.filter((room) => room.name.toLowerCase().includes(roomKeyword.trim().toLowerCase())),
    [roomKeyword, rooms],
  );

  if (loading || !me) {
    return <div className="flex min-h-screen items-center justify-center text-slate-400">加载中...</div>;
  }

  return (
    <div className="flex h-screen max-h-screen overflow-hidden bg-[#EEF2FF]">
      <aside className="flex h-full w-[292px] shrink-0 flex-col border-r border-white/70 bg-white/65 shadow-xl shadow-indigo-100/60 backdrop-blur-2xl">
        {/* Logo 区域 */}
        <div className="px-5 pb-4 pt-5">
          <div className="flex items-center gap-3">
            <AiSquareMascot compact className="h-12 w-12 shrink-0 drop-shadow-md" />
            <div>
              <div className="text-xl font-black tracking-tight text-slate-950">AI Square</div>
              <div className="text-[11px] font-medium text-slate-400">多 AI 聚合群聊</div>
            </div>
          </div>
          <button
            type="button"
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-500 via-indigo-500 to-violet-500 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-brand-500/25 transition hover:scale-[1.01] hover:shadow-xl hover:shadow-violet-500/25"
            onClick={onCreateGroup}
          >
            <span className="text-lg leading-none">+</span> 新建聊天
          </button>
        </div>

        {/* 群聊列表 */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          <div className="mb-3 flex items-center justify-between px-1">
            <span className="text-xs font-bold text-slate-400">聊天列表</span>
            <span className="text-xs font-medium text-slate-300">{rooms.length}</span>
          </div>
          <label className="mb-3 flex items-center gap-2 rounded-2xl bg-slate-100/80 px-3 py-2.5 text-slate-400 ring-1 ring-white/80">
            <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m1.35-5.65a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              value={roomKeyword}
              onChange={(e) => setRoomKeyword(e.target.value)}
              className="min-w-0 flex-1 border-none bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
              placeholder="搜索聊天"
            />
          </label>
          <div className="space-y-2">
            {visibleRooms.map((room, index) => {
              const typeMeta = getProductGroupType(room.groupType);
              const active = isChat && activeRoomId === room.id;
              const badgePalette = [
                'from-violet-400 to-indigo-500',
                'from-emerald-400 to-cyan-500',
                'from-orange-400 to-pink-500',
                'from-amber-300 to-orange-500',
              ][index % 4];
              return (
                <div
                  key={room.id}
                  className={`group flex items-center gap-1 rounded-2xl transition-all ${
                    active
                      ? 'bg-white shadow-lg shadow-indigo-100/80 ring-1 ring-brand-100'
                      : 'hover:bg-white/70 hover:shadow-sm'
                  }`}
                >
                  <Link
                    href={`/chat?room=${room.id}`}
                    className={`flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-sm ${
                      active ? 'font-bold text-slate-900' : 'font-medium text-slate-600'
                    }`}
                  >
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${badgePalette} text-lg text-white shadow-sm`}>
                      {room.groupType === 'EXPERT' ? '✦' : '●'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{room.name}</span>
                      <span className="mt-0.5 block truncate text-[11px] font-normal text-slate-400">
                        {room._count?.members ?? 0} 位成员 · {typeMeta.shortLabel}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-lg bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-500">
                      {typeMeta.shortLabel}
                    </span>
                  </Link>
                  <button
                    type="button"
                    title="删除群聊"
                    className="mr-2 hidden shrink-0 rounded-lg p-1 text-slate-300 hover:bg-red-50 hover:text-red-500 group-hover:block"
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
          {/* 账户区域 */}
          <div className="mb-2 mt-6 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">快捷入口</div>
          <nav className="space-y-0.5">
            <Link
              href="/profile"
              className={`flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-sm transition-all ${
                pathname.startsWith('/profile')
                  ? 'bg-white font-semibold text-brand-700 shadow-sm'
                  : 'text-slate-600 hover:bg-white/70'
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
                className={`flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-sm transition-all ${
                  pathname.startsWith('/admin')
                    ? 'bg-white font-semibold text-brand-700 shadow-sm'
                    : 'text-slate-600 hover:bg-white/70'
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
        <div className="border-t border-white/70 p-4">
          <div className="rounded-3xl bg-gradient-to-br from-white to-brand-50/60 p-3 shadow-sm ring-1 ring-white/80">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-400 to-violet-600 text-sm font-black text-white shadow-lg shadow-violet-500/20">
                {(me.nickname ?? me.email).slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-slate-800">{me.nickname ?? '本地用户'}</div>
                <div className="mt-0.5 truncate text-[11px] text-slate-400">{me.plan.name}</div>
                <button
                  type="button"
                  className="mt-1 text-xs font-medium text-brand-500 transition hover:text-brand-700"
                  onClick={() => setSettingsOpen(true)}
                >
                  群聊设置
                </button>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center text-[11px]">
              <div className="rounded-2xl bg-white/80 px-2 py-2 text-slate-500">
                普通 <span className="font-bold text-slate-800">{me.quota?.normalRemaining ?? 0}</span>
              </div>
              <div className="rounded-2xl bg-white/80 px-2 py-2 text-slate-500">
                高级 <span className="font-bold text-slate-800">{me.quota?.advancedRemaining ?? 0}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            className="mt-2 w-full rounded-2xl px-3 py-2 text-sm font-medium text-slate-400 transition hover:bg-red-50 hover:text-red-500"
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
        <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      </main>

      <AppSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onChanged={() => void refreshRooms()}
      />
    </div>
  );
}

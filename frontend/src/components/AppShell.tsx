'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthApi, clearTokens, getToken } from '@/lib/api';
import type { MeInfo } from '@/lib/types';

const nav = [
  { href: '/chat', label: 'AI 聊天室' },
  { href: '/profile', label: '个人中心' },
  { href: '/admin', label: '管理后台' },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<MeInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    AuthApi.me()
      .then(setMe)
      .catch(() => {
        clearTokens();
        router.replace('/login');
      })
      .finally(() => setLoading(false));
  }, [router]);

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-slate-500">加载中...</div>;
  }

  return (
    <div className="flex min-h-screen">
      <aside className="w-64 border-r border-slate-200 bg-white p-5">
        <div className="mb-8">
          <div className="text-2xl font-bold text-brand-700">AI Square</div>
          <div className="mt-1 text-sm text-slate-500">多 AI 聚合群聊平台</div>
        </div>

        <nav className="space-y-2">
          {nav
            .filter((item) => item.href !== '/admin' || me?.role === 'ADMIN')
            .map((item) => {
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`block rounded-xl px-4 py-3 text-sm font-medium ${
                    active ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
        </nav>

        <div className="mt-8 rounded-2xl bg-slate-50 p-4 text-sm">
          <div className="font-medium text-slate-800">{me?.nickname ?? me?.email}</div>
          <div className="mt-1 text-slate-500">{me?.plan.name}</div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-white p-2">
              普通
              <div className="text-lg font-semibold text-slate-900">{me?.quota?.normalRemaining ?? 0}</div>
            </div>
            <div className="rounded-lg bg-white p-2">
              高级
              <div className="text-lg font-semibold text-slate-900">{me?.quota?.advancedRemaining ?? 0}</div>
            </div>
          </div>
          <button
            className="mt-4 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-600 hover:bg-white"
            onClick={() => {
              clearTokens();
              router.replace('/login');
            }}
          >
            退出登录
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}

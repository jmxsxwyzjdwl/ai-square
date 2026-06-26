'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import AiSquareMascot from '@/components/AiSquareMascot';
import { AuthApi, setTokens } from '@/lib/api';
import { useWorkspace } from '@/components/WorkspaceProvider';

const PRESET_ACCOUNTS = [
  { label: '测试用户', email: 'test@ai-square.local', password: 'Test@123456' },
  { label: '管理员', email: 'admin@ai-square.local', password: 'Admin@123456' },
] as const;

export default function LoginPage() {
  const router = useRouter();
  const { refreshAuth } = useWorkspace();
  const [email, setEmail] = useState<string>(PRESET_ACCOUNTS[0].email);
  const [password, setPassword] = useState<string>(PRESET_ACCOUNTS[0].password);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await AuthApi.login(email, password);
      setTokens(data.accessToken, data.refreshToken);
      // 先刷新 WorkspaceProvider 中的用户信息，再跳转，
      // 避免 AppShell 因 me=null 重定向回 /login
      await refreshAuth();
      router.replace(data.role === 'ADMIN' ? '/admin' : '/chat');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#EEF2FF] p-4 sm:p-6">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_12%_18%,rgba(216,226,255,0.95),transparent_30%),radial-gradient(circle_at_82%_12%,rgba(255,220,250,0.7),transparent_24%),linear-gradient(135deg,#F7F9FF_0%,#EEF2FF_48%,#F7EDFF_100%)]" />
      <svg className="absolute -left-10 bottom-2 h-44 w-44 text-brand-500/30" viewBox="0 0 180 180" fill="none" aria-hidden="true">
        <circle cx="78" cy="96" r="37" fill="currentColor" opacity="0.18" />
        <path d="M19 112C54 79 111 63 159 78" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
        <path d="M37 133C74 145 128 125 158 82" stroke="white" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <div className="absolute right-10 top-10 h-3 w-3 rounded-full bg-yellow-300 shadow-[0_0_24px_rgba(250,204,21,0.9)]" />
      <div className="absolute right-[18%] top-[17%] h-4 w-4 rotate-45 rounded-sm bg-pink-300/70" />

      <div className="relative grid min-h-[680px] w-full max-w-6xl overflow-hidden rounded-[32px] border border-white/80 bg-white/50 shadow-2xl shadow-indigo-200/50 backdrop-blur-2xl lg:grid-cols-[1.02fr_1fr]">
        <section className="relative hidden overflow-hidden bg-gradient-to-br from-[#EAF0FF] via-[#F6F8FF] to-[#F4E9FF] px-10 py-12 lg:block">
          <div className="absolute left-[-80px] top-[-90px] h-72 w-72 rounded-full bg-white/55" />
          <div className="absolute right-[-40px] top-[-30px] h-40 w-40 rounded-full bg-violet-200/30 blur-2xl" />
          <div className="relative flex h-full flex-col items-center justify-center text-center">
            <AiSquareMascot className="mb-1 h-80 w-80 drop-shadow-2xl" />
            <h1 className="bg-gradient-to-r from-brand-600 via-indigo-600 to-slate-950 bg-clip-text text-5xl font-black tracking-tight text-transparent">
              AI Square
            </h1>
            <p className="mt-4 text-lg font-medium text-slate-500">和 AI 一起探索无限可能</p>
            <div className="mt-8 grid w-full max-w-sm grid-cols-3 gap-3 text-xs text-slate-500">
              <div className="rounded-2xl bg-white/70 p-3 shadow-sm">多 AI 群聊</div>
              <div className="rounded-2xl bg-white/70 p-3 shadow-sm">@ 智能点名</div>
              <div className="rounded-2xl bg-white/70 p-3 shadow-sm">流式回复</div>
            </div>
          </div>
        </section>

        <section className="flex items-center justify-center px-6 py-10 sm:px-10">
          <form onSubmit={onSubmit} className="w-full max-w-md">
            <div className="mb-8 flex justify-center lg:hidden">
              <AiSquareMascot className="h-48 w-48" />
            </div>
            <div className="mb-9 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-500 text-lg font-black text-white shadow-lg shadow-brand-500/30">
                AI
              </div>
              <h2 className="text-3xl font-black tracking-tight text-slate-950">欢迎回来</h2>
              <p className="mt-2 text-sm text-slate-500">登录后进入你的多 AI 群聊工作区</p>
            </div>

            <div className="mb-7 grid grid-cols-2 gap-3 rounded-2xl bg-slate-100/70 p-1.5">
              {PRESET_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
                    email === account.email
                      ? 'bg-gradient-to-r from-brand-500 to-violet-500 text-white shadow-lg shadow-brand-500/20'
                      : 'text-slate-500 hover:bg-white/70 hover:text-slate-700'
                  }`}
                  onClick={() => {
                    setEmail(account.email);
                    setPassword(account.password);
                    setError('');
                  }}
                >
                  {account.label}
                </button>
              ))}
            </div>

            <label className="block text-sm font-semibold text-slate-700">
              邮箱
              <span className="mt-2 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100">
                <span className="text-slate-400">✉</span>
                <input
                  className="min-w-0 flex-1 border-none bg-transparent text-sm outline-none placeholder:text-slate-300"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </span>
            </label>
            <label className="mt-5 block text-sm font-semibold text-slate-700">
              密码
              <span className="mt-2 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100">
                <span className="text-slate-400">●</span>
                <input
                  className="min-w-0 flex-1 border-none bg-transparent text-sm outline-none placeholder:text-slate-300"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <span className="text-slate-300">◎</span>
              </span>
            </label>

            {error && <div className="mt-4 rounded-2xl bg-red-50 p-3 text-sm text-red-600">{error}</div>}

            <button
              type="submit"
              className="mt-7 w-full rounded-2xl bg-gradient-to-r from-sky-400 via-brand-500 to-violet-500 px-5 py-3.5 font-bold text-white shadow-xl shadow-brand-500/25 transition hover:scale-[1.01] hover:shadow-2xl hover:shadow-violet-500/25 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={loading}
            >
              {loading ? '登录中...' : '登录'}
            </button>

            <div className="mt-5 text-center text-sm text-slate-500">
              还没有账号？
              <Link className="ml-1 font-semibold text-brand-700" href="/register">
                去注册
              </Link>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}

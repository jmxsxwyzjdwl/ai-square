'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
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
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 to-white p-6">
      <form onSubmit={onSubmit} className="card w-full max-w-md p-8">
        <h1 className="text-3xl font-bold text-slate-900">登录 AI Square</h1>
        <p className="mt-2 text-sm text-slate-500">
          切换账号时会同时填入对应密码；管理员与测试用户密码不同。
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {PRESET_ACCOUNTS.map((account) => (
            <button
              key={account.email}
              type="button"
              className={`rounded-xl border px-3 py-1.5 text-sm ${
                email === account.email
                  ? 'border-brand-300 bg-brand-50 text-brand-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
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

        <label className="mt-8 block text-sm font-medium text-slate-700">
          邮箱
          <input className="input mt-2" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="mt-4 block text-sm font-medium text-slate-700">
          密码
          <input
            className="input mt-2"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {error && <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</div>}

        <button type="submit" className="btn-primary mt-6 w-full" disabled={loading}>
          {loading ? '登录中...' : '登录'}
        </button>

        <div className="mt-4 text-center text-sm text-slate-500">
          还没有账号？
          <Link className="ml-1 font-medium text-brand-700" href="/register">
            去注册
          </Link>
        </div>
      </form>
    </main>
  );
}

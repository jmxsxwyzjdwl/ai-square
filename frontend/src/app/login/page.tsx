'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { AuthApi, setTokens } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('test@ai-square.local');
  const [password, setPassword] = useState('Test@123456');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await AuthApi.login(email, password);
      setTokens(data.accessToken, data.refreshToken);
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
        <p className="mt-2 text-sm text-slate-500">默认测试账号已填入，也可注册新账号。</p>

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

        <button className="btn-primary mt-6 w-full" disabled={loading}>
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

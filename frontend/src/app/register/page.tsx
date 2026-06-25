'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { AuthApi, setTokens } from '@/lib/api';
import { useWorkspace } from '@/components/WorkspaceProvider';

export default function RegisterPage() {
  const router = useRouter();
  const { refreshAuth } = useWorkspace();
  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await AuthApi.register(email, password, nickname);
      setTokens(data.accessToken, data.refreshToken);
      await refreshAuth();
      router.replace('/chat');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 to-white p-6">
      <form onSubmit={onSubmit} className="card w-full max-w-md p-8">
        <h1 className="text-3xl font-bold text-slate-900">注册账号</h1>
        <p className="mt-2 text-sm text-slate-500">新用户默认获得免费版 40 次普通 + 2 次高级额度。</p>

        <label className="mt-8 block text-sm font-medium text-slate-700">
          昵称
          <input className="input mt-2" value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </label>
        <label className="mt-4 block text-sm font-medium text-slate-700">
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
          {loading ? '注册中...' : '注册并进入聊天室'}
        </button>

        <div className="mt-4 text-center text-sm text-slate-500">
          已有账号？
          <Link className="ml-1 font-medium text-brand-700" href="/login">
            去登录
          </Link>
        </div>
      </form>
    </main>
  );
}

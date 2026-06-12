'use client';

import { FormEvent, useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import { AuthApi, BillingApi, CatalogApi, PrivateModelApi } from '@/lib/api';
import type { MeInfo, Plan, PrivateModel } from '@/lib/types';

export default function ProfilePage() {
  const [me, setMe] = useState<MeInfo | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [models, setModels] = useState<PrivateModel[]>([]);
  const [notice, setNotice] = useState('');
  const [cycle, setCycle] = useState<'MONTHLY' | 'YEARLY'>('YEARLY');

  useEffect(() => {
    void reload();
  }, []);

  async function reload() {
    const [profile, planList, privateList] = await Promise.all([
      AuthApi.me(),
      CatalogApi.plans(),
      PrivateModelApi.list(),
    ]);
    setMe(profile);
    setPlans(planList);
    setModels(privateList);
  }

  async function subscribe(planCode: 'standard' | 'pro') {
    setNotice('');
    try {
      const res = await BillingApi.checkout(planCode, cycle);
      if (res.url) {
        window.location.href = res.url;
        return;
      }
      setNotice(res.message ?? '订阅成功');
      await reload();
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  return (
    <AppShell>
      <main className="mx-auto max-w-6xl p-8">
        <h1 className="text-2xl font-bold text-slate-900">个人中心</h1>
        <p className="mt-1 text-slate-500">管理订阅套餐与私有模型。私有模型不消耗平台额度。</p>

        <section className="mt-6 grid grid-cols-3 gap-4">
          <div className="card p-5">
            <div className="text-sm text-slate-500">当前套餐</div>
            <div className="mt-2 text-2xl font-bold text-slate-900">{me?.plan.name ?? '-'}</div>
            <div className="mt-2 text-sm text-slate-500">
              {me?.plan.expiresAt ? `到期：${new Date(me.plan.expiresAt).toLocaleDateString()}` : '免费版长期有效'}
            </div>
          </div>
          <div className="card p-5">
            <div className="text-sm text-slate-500">普通预设模型剩余</div>
            <div className="mt-2 text-3xl font-bold text-brand-700">{me?.quota?.normalRemaining ?? 0}</div>
          </div>
          <div className="card p-5">
            <div className="text-sm text-slate-500">高级预设模型剩余</div>
            <div className="mt-2 text-3xl font-bold text-brand-700">{me?.quota?.advancedRemaining ?? 0}</div>
          </div>
        </section>

        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-slate-900">订阅套餐</h2>
            <label className="inline-flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={cycle === 'YEARLY'}
                onChange={(e) => setCycle(e.target.checked ? 'YEARLY' : 'MONTHLY')}
              />
              年付优惠
            </label>
          </div>
          <div className="grid grid-cols-3 gap-4">
            {plans.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                cycle={cycle}
                current={me?.plan.code === plan.code}
                onSubscribe={() => plan.code !== 'free' && subscribe(plan.code as 'standard' | 'pro')}
              />
            ))}
          </div>
          {notice && <div className="mt-4 rounded-xl bg-brand-50 p-3 text-sm text-brand-700">{notice}</div>}
        </section>

        <section className="mt-8 grid grid-cols-[420px_1fr] gap-6">
          <PrivateModelForm onSaved={reload} />
          <div className="card p-5">
            <h2 className="text-xl font-semibold text-slate-900">我的私有模型</h2>
            <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="p-3">昵称</th>
                    <th className="p-3">模型 ID</th>
                    <th className="p-3">Key</th>
                    <th className="p-3">状态</th>
                    <th className="p-3">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {models.map((model) => (
                    <tr key={model.id}>
                      <td className="p-3 font-medium">{model.nickname}</td>
                      <td className="p-3">{model.modelId}</td>
                      <td className="p-3">{model.maskedKey}</td>
                      <td className="p-3">{model.enabled ? '启用' : '停用'}</td>
                      <td className="p-3">
                        <button
                          className="text-red-600"
                          onClick={async () => {
                            await PrivateModelApi.remove(model.id);
                            await reload();
                          }}
                        >
                          删除
                        </button>
                      </td>
                    </tr>
                  ))}
                  {models.length === 0 && (
                    <tr>
                      <td className="p-6 text-center text-slate-500" colSpan={5}>
                        暂无私有模型
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
    </AppShell>
  );
}

function PlanCard({
  plan,
  cycle,
  current,
  onSubscribe,
}: {
  plan: Plan;
  cycle: 'MONTHLY' | 'YEARLY';
  current: boolean;
  onSubscribe: () => void;
}) {
  const price = cycle === 'YEARLY' ? plan.yearlyPriceCents : plan.monthlyPriceCents;
  return (
    <div className={`card p-5 ${current ? 'ring-2 ring-brand-500' : ''}`}>
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold text-slate-900">{plan.name}</h3>
        {current && <span className="rounded-full bg-brand-50 px-3 py-1 text-xs text-brand-700">当前</span>}
      </div>
      <div className="mt-4">
        {cycle === 'YEARLY' && plan.monthlyPriceCents > 0 && (
          <span className="mr-2 text-sm text-slate-400 line-through">${(plan.monthlyPriceCents / 100).toFixed(2)}</span>
        )}
        <span className="text-3xl font-bold text-slate-900">${(price / 100).toFixed(2)}</span>
        <span className="text-slate-500"> / 月</span>
      </div>
      {cycle === 'YEARLY' && plan.yearlyDiscountPct > 0 && (
        <div className="mt-2 text-sm text-green-600">年付立减 {plan.yearlyDiscountPct}%</div>
      )}
      <div className="mt-5 space-y-2 text-sm text-slate-600">
        <div>普通模型：{plan.normalQuota} 次/月</div>
        <div>高级模型：{plan.advancedQuota} 次/月</div>
      </div>
      <button className="btn-primary mt-6 w-full" disabled={current || plan.code === 'free'} onClick={onSubscribe}>
        {plan.code === 'free' ? '免费使用' : current ? '已开通' : '立即开通'}
      </button>
    </div>
  );
}

function PrivateModelForm({ onSaved }: { onSaved: () => void }) {
  const [form, setForm] = useState({
    nickname: '',
    baseUrl: 'https://api.openai.com',
    apiKey: '',
    modelId: 'gpt-4o-mini',
  });
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await PrivateModelApi.create({ ...form, enabled: true });
      setForm({ nickname: '', baseUrl: 'https://api.openai.com', apiKey: '', modelId: 'gpt-4o-mini' });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form onSubmit={submit} className="card p-5">
      <h2 className="text-xl font-semibold text-slate-900">新增私有模型</h2>
      <label className="mt-4 block text-sm text-slate-600">
        昵称（房间 @ 名称）
        <input className="input mt-2" value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} />
      </label>
      <label className="mt-4 block text-sm text-slate-600">
        API Base
        <input className="input mt-2" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} />
      </label>
      <label className="mt-4 block text-sm text-slate-600">
        API Key
        <input className="input mt-2" type="password" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
      </label>
      <label className="mt-4 block text-sm text-slate-600">
        模型 ID
        <input className="input mt-2" value={form.modelId} onChange={(e) => setForm({ ...form, modelId: e.target.value })} />
      </label>
      {error && <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</div>}
      <button className="btn-primary mt-5 w-full">保存私有模型</button>
    </form>
  );
}

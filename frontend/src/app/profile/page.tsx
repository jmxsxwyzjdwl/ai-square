'use client';

import { useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import { AuthApi, BillingApi, CatalogApi } from '@/lib/api';
import type { MeInfo, Plan } from '@/lib/types';

export default function ProfilePage() {
  const [me, setMe] = useState<MeInfo | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [notice, setNotice] = useState('');
  const [cycle, setCycle] = useState<'MONTHLY' | 'YEARLY'>('YEARLY');

  useEffect(() => {
    void reload();
  }, []);

  async function reload() {
    const [profile, planList] = await Promise.all([AuthApi.me(), CatalogApi.plans()]);
    setMe(profile);
    setPlans(planList);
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
      <main className="mx-auto h-full max-w-6xl overflow-y-auto p-8">
        <h1 className="text-2xl font-bold text-slate-900">个人中心</h1>
        <p className="mt-1 text-slate-500">管理订阅套餐。模型供应商与 AI 角色请在侧边栏「设置」中配置。</p>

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

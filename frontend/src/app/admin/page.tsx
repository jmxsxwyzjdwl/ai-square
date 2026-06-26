'use client';

import { FormEvent, useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import Select from '@/components/Select';
import { AdminApi } from '@/lib/api';
import { confirm } from '@/lib/feedback';
import type { AdminPlatformModel, AdminUser, Plan, UsageLog } from '@/lib/types';

const EMPTY_MODEL_FORM = {
  displayName: '',
  modelKey: '',
  provider: 'OPENAI_COMPATIBLE',
  tier: 'NORMAL',
  apiBaseUrl: 'https://api.openai.com',
  apiKey: '',
  iconUrl: '',
  sortWeight: 0,
};

export default function AdminPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [models, setModels] = useState<AdminPlatformModel[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [logs, setLogs] = useState<UsageLog[]>([]);
  const [notice, setNotice] = useState('');
  const [editingModel, setEditingModel] = useState<AdminPlatformModel | null>(null);

  useEffect(() => {
    void reload();
  }, []);

  async function reload() {
    const [planList, modelList, userPage, logPage] = await Promise.all([
      AdminApi.plans(),
      AdminApi.models(),
      AdminApi.users(),
      AdminApi.usageLogs(),
    ]);
    setPlans(planList);
    setModels(modelList);
    setUsers(userPage.items);
    setLogs(logPage.items);
    // 编辑中的模型刷新后保持选中（列表数据更新）
    if (editingModel) {
      const latest = modelList.find((m) => m.id === editingModel.id);
      if (latest) setEditingModel(latest);
    }
  }

  return (
    <AppShell>
      <main className="mx-auto h-full max-w-7xl space-y-8 overflow-y-auto p-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">管理后台</h1>
          <p className="mt-1 text-slate-500">MVP 后台：套餐配置、平台模型、用户与调用日志。</p>
        </div>

        {notice && <div className="rounded-xl bg-brand-50 p-3 text-sm text-brand-700">{notice}</div>}

        <section className="card p-5">
          <h2 className="text-xl font-semibold text-slate-900">会员套餐配置</h2>
          <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="p-3">套餐</th>
                  <th className="p-3">月付($)</th>
                  <th className="p-3">年付折后($/月)</th>
                  <th className="p-3">折扣%</th>
                  <th className="p-3">普通次数</th>
                  <th className="p-3">高级次数</th>
                  <th className="p-3">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {plans.map((plan) => (
                  <PlanRow key={plan.id} plan={plan} onSaved={reload} />
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid grid-cols-[420px_1fr] gap-6">
          <PlatformModelForm
            editing={editingModel}
            onCancelEdit={() => setEditingModel(null)}
            onSaved={async (msg) => {
              setNotice(msg);
              setEditingModel(null);
              await reload();
            }}
          />
          <div className="card p-5">
            <h2 className="text-xl font-semibold text-slate-900">平台预设模型</h2>
            <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="p-3">名称</th>
                    <th className="p-3">Provider</th>
                    <th className="p-3">分类</th>
                    <th className="p-3">Key</th>
                    <th className="p-3">状态</th>
                    <th className="p-3">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {models.map((model) => (
                    <tr
                      key={model.id}
                      className={editingModel?.id === model.id ? 'bg-brand-50/50' : undefined}
                    >
                      <td className="p-3 font-medium">{model.displayName}</td>
                      <td className="p-3">{model.provider}</td>
                      <td className="p-3">{model.tier === 'ADVANCED' ? '高级' : '普通'}</td>
                      <td className="p-3">{model.maskedKey}</td>
                      <td className="p-3">{model.enabled ? '启用' : '禁用'}</td>
                      <td className="p-3 space-x-3 whitespace-nowrap">
                        <button
                          className="text-brand-700"
                          onClick={() => setEditingModel(model)}
                        >
                          编辑
                        </button>
                        <button
                          className="text-brand-700"
                          onClick={async () => {
                            await AdminApi.updateModel(model.id, { enabled: !model.enabled });
                            setNotice(model.enabled ? '模型已禁用' : '模型已启用');
                            await reload();
                          }}
                        >
                          {model.enabled ? '禁用' : '启用'}
                        </button>
                        <button
                          className="text-red-600"
                          onClick={async () => {
                            if (
                              !(await confirm({
                                title: '删除模型',
                                content: '确认删除该平台模型？',
                                okText: '删除',
                                danger: true,
                              }))
                            )
                              return;
                            if (editingModel?.id === model.id) setEditingModel(null);
                            await AdminApi.deleteModel(model.id);
                            setNotice('模型已删除');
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
                      <td className="p-6 text-center text-slate-500" colSpan={6}>
                        暂无平台模型
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-6">
          <div className="card p-5">
            <h2 className="text-xl font-semibold text-slate-900">用户列表</h2>
            <div className="mt-4 max-h-[420px] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="p-3">邮箱</th>
                    <th className="p-3">套餐</th>
                    <th className="p-3">普通/高级</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((user) => (
                    <tr key={user.id}>
                      <td className="p-3">{user.email}</td>
                      <td className="p-3">{user.currentPlan.name}</td>
                      <td className="p-3">
                        {user.quota?.normalRemaining ?? 0} / {user.quota?.advancedRemaining ?? 0}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card p-5">
            <h2 className="text-xl font-semibold text-slate-900">调用日志</h2>
            <div className="mt-4 max-h-[420px] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="p-3">用户</th>
                    <th className="p-3">模型</th>
                    <th className="p-3">成功</th>
                    <th className="p-3">扣费</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="p-3">{log.user?.email ?? log.userId}</td>
                      <td className="p-3">{log.modelName}</td>
                      <td className="p-3">{log.success ? '是' : '否'}</td>
                      <td className="p-3">{log.deducted ? '已扣' : '未扣'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
    </AppShell>
  );
}

function PlanRow({ plan, onSaved }: { plan: Plan; onSaved: () => void }) {
  const [form, setForm] = useState({
    monthlyPriceCents: plan.monthlyPriceCents,
    yearlyPriceCents: plan.yearlyPriceCents,
    yearlyDiscountPct: plan.yearlyDiscountPct,
    normalQuota: plan.normalQuota,
    advancedQuota: plan.advancedQuota,
  });

  async function save() {
    await AdminApi.updatePlan(plan.id, form);
    onSaved();
  }

  return (
    <tr>
      <td className="p-3 font-medium">{plan.name}</td>
      <td className="p-3">
        <input className="input w-24" type="number" value={form.monthlyPriceCents / 100} onChange={(e) => setForm({ ...form, monthlyPriceCents: Math.round(Number(e.target.value) * 100) })} />
      </td>
      <td className="p-3">
        <input className="input w-24" type="number" value={form.yearlyPriceCents / 100} onChange={(e) => setForm({ ...form, yearlyPriceCents: Math.round(Number(e.target.value) * 100) })} />
      </td>
      <td className="p-3">
        <input className="input w-20" type="number" value={form.yearlyDiscountPct} onChange={(e) => setForm({ ...form, yearlyDiscountPct: Number(e.target.value) })} />
      </td>
      <td className="p-3">
        <input className="input w-28" type="number" value={form.normalQuota} onChange={(e) => setForm({ ...form, normalQuota: Number(e.target.value) })} />
      </td>
      <td className="p-3">
        <input className="input w-28" type="number" value={form.advancedQuota} onChange={(e) => setForm({ ...form, advancedQuota: Number(e.target.value) })} />
      </td>
      <td className="p-3">
        <button className="btn-secondary" onClick={save}>保存</button>
      </td>
    </tr>
  );
}

function PlatformModelForm({
  editing,
  onCancelEdit,
  onSaved,
}: {
  editing: AdminPlatformModel | null;
  onCancelEdit: () => void;
  onSaved: (message: string) => void;
}) {
  const [form, setForm] = useState({ ...EMPTY_MODEL_FORM });
  const [error, setError] = useState('');

  // 点击「编辑」时回填表单；取消编辑时重置
  useEffect(() => {
    if (editing) {
      setForm({
        displayName: editing.displayName,
        modelKey: editing.modelKey,
        provider: editing.provider,
        tier: editing.tier,
        apiBaseUrl: editing.apiBaseUrl,
        apiKey: '',
        iconUrl: editing.iconUrl ?? '',
        sortWeight: editing.sortWeight,
      });
      setError('');
    } else {
      setForm({ ...EMPTY_MODEL_FORM });
      setError('');
    }
  }, [editing]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        const body: Record<string, unknown> = {
          displayName: form.displayName,
          modelKey: form.modelKey,
          provider: form.provider,
          tier: form.tier,
          apiBaseUrl: form.apiBaseUrl,
          iconUrl: form.iconUrl || undefined,
          sortWeight: form.sortWeight,
        };
        if (form.apiKey.trim()) body.apiKey = form.apiKey;
        await AdminApi.updateModel(editing.id, body);
        onSaved('平台模型已更新');
      } else {
        if (!form.apiKey.trim()) {
          setError('新增模型必须填写 API Key');
          return;
        }
        await AdminApi.createModel({ ...form, enabled: true });
        setForm({ ...EMPTY_MODEL_FORM });
        onSaved('平台模型已新增');
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <form onSubmit={submit} className="card p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-slate-900">
          {editing ? `编辑：${editing.displayName}` : '新增平台模型'}
        </h2>
        {editing && (
          <button type="button" className="text-sm text-slate-500 hover:text-slate-700" onClick={onCancelEdit}>
            取消编辑
          </button>
        )}
      </div>

      {editing && (
        <p className="mt-2 text-xs text-slate-500">
          当前 Key：{editing.maskedKey}（留空表示不修改）
        </p>
      )}

      <label className="mt-4 block text-sm text-slate-600">
        展示名称
        <input className="input mt-2" required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
      </label>
      <label className="mt-4 block text-sm text-slate-600">
        模型唯一标识
        <input className="input mt-2" required value={form.modelKey} onChange={(e) => setForm({ ...form, modelKey: e.target.value })} />
      </label>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="block text-sm text-slate-600">
          Provider
          <Select
            className="mt-2"
            value={form.provider}
            onChange={(v) => setForm({ ...form, provider: v })}
            options={[
              { value: 'OPENAI_COMPATIBLE', label: 'openai-compatible' },
              { value: 'ANTHROPIC', label: 'anthropic' },
              { value: 'CUSTOM_TEMPLATE', label: 'custom-template' },
            ]}
          />
        </label>
        <label className="block text-sm text-slate-600">
          分类
          <Select
            className="mt-2"
            value={form.tier}
            onChange={(v) => setForm({ ...form, tier: v })}
            options={[
              { value: 'NORMAL', label: '普通模型' },
              { value: 'ADVANCED', label: '高级模型' },
            ]}
          />
        </label>
      </div>
      <label className="mt-4 block text-sm text-slate-600">
        API 请求地址
        <input className="input mt-2" required value={form.apiBaseUrl} onChange={(e) => setForm({ ...form, apiBaseUrl: e.target.value })} />
      </label>
      <label className="mt-4 block text-sm text-slate-600">
        平台托管 API Key
        <input
          className="input mt-2"
          type="password"
          value={form.apiKey}
          placeholder={editing ? '留空则不修改' : '必填'}
          required={!editing}
          onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
        />
      </label>
      <label className="mt-4 block text-sm text-slate-600">
        排序权重
        <input className="input mt-2" type="number" value={form.sortWeight} onChange={(e) => setForm({ ...form, sortWeight: Number(e.target.value) })} />
      </label>
      {error && <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</div>}
      <button className="btn-primary mt-5 w-full">{editing ? '保存修改' : '保存平台模型'}</button>
    </form>
  );
}

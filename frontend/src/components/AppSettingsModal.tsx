'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import TagMultiSelect, { AVATAR_PRESETS, MODEL_SUGGESTIONS } from '@/components/TagMultiSelect';
import { AiRoleApi, CatalogApi, ModelProviderApi } from '@/lib/api';
import { confirm } from '@/lib/feedback';
import type { AiRole, ModelProvider, PlatformModelPublic } from '@/lib/types';
import type { AppSettingsSection } from '@/lib/group-product';

const EMPTY_PROVIDER_FORM = {
  vendorName: '',
  apiBaseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  modelIds: [] as string[],
};

const EMPTY_ROLE_FORM = {
  name: '',
  avatar: '🤖',
  description: '',
  providerId: '',
  modelId: '',
  systemPrompt: '',
};

interface AppSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
  initialSection?: AppSettingsSection;
}

export default function AppSettingsModal({
  open,
  onClose,
  onChanged,
  initialSection = 'general',
}: AppSettingsModalProps) {
  const [section, setSection] = useState<AppSettingsSection>(initialSection);
  const [platformModels, setPlatformModels] = useState<PlatformModelPublic[]>([]);
  const [providers, setProviders] = useState<ModelProvider[]>([]);
  const [roles, setRoles] = useState<AiRole[]>([]);
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [providerForm, setProviderForm] = useState(EMPTY_PROVIDER_FORM);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [roleForm, setRoleForm] = useState(EMPTY_ROLE_FORM);
  const [notice, setNotice] = useState('');

  const selectedProviderModels = useMemo(() => {
    const p = providers.find((item) => item.id === roleForm.providerId);
    return p?.modelIds ?? [];
  }, [providers, roleForm.providerId]);

  useEffect(() => {
    if (!open) return;
    setSection(initialSection);
    setEditingProviderId(null);
    setProviderForm(EMPTY_PROVIDER_FORM);
    setEditingRoleId(null);
    setRoleForm(EMPTY_ROLE_FORM);
    setNotice('');
    void Promise.all([CatalogApi.platformModels(), ModelProviderApi.list(), AiRoleApi.list()]).then(
      ([platform, providerList, roleList]) => {
        setPlatformModels(platform);
        setProviders(providerList);
        setRoles(roleList);
      },
    );
  }, [open, initialSection]);

  async function reloadProviders() {
    setProviders(await ModelProviderApi.list());
  }

  async function reloadRoles() {
    setRoles(await AiRoleApi.list());
  }

  function startEditProvider(p: ModelProvider) {
    setEditingProviderId(p.id);
    setProviderForm({
      vendorName: p.vendorName,
      apiBaseUrl: p.apiBaseUrl,
      apiKey: '',
      modelIds: p.modelIds,
    });
    setNotice('');
  }

  function cancelEditProvider() {
    setEditingProviderId(null);
    setProviderForm(EMPTY_PROVIDER_FORM);
    setNotice('');
  }

  async function handleSaveProvider(e: FormEvent) {
    e.preventDefault();
    setNotice('');
    try {
      if (providerForm.modelIds.length === 0) {
        setNotice('请至少添加一个模型');
        return;
      }
      if (editingProviderId) {
        await ModelProviderApi.update(editingProviderId, {
          vendorName: providerForm.vendorName,
          apiBaseUrl: providerForm.apiBaseUrl,
          modelIds: providerForm.modelIds,
          ...(providerForm.apiKey ? { apiKey: providerForm.apiKey } : {}),
        });
        cancelEditProvider();
        setNotice('模型供应商已更新');
      } else {
        if (!providerForm.apiKey.trim()) {
          setNotice('请填写 API Key');
          return;
        }
        await ModelProviderApi.create(providerForm);
        setProviderForm(EMPTY_PROVIDER_FORM);
        setNotice('模型供应商已添加');
      }
      await reloadProviders();
      await reloadRoles();
      onChanged?.();
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  async function handleRemoveProvider(id: string) {
    if (
      !(await confirm({
        title: '删除供应商',
        content: '确认删除该模型供应商？关联的 AI 角色需先删除。',
        okText: '删除',
        danger: true,
      }))
    )
      return;
    if (editingProviderId === id) cancelEditProvider();
    try {
      await ModelProviderApi.remove(id);
      await reloadProviders();
      await reloadRoles();
      onChanged?.();
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  function startEditRole(role: AiRole) {
    setEditingRoleId(role.id);
    setRoleForm({
      name: role.name,
      avatar: role.avatar,
      description: role.description,
      providerId: role.providerId,
      modelId: role.modelId,
      systemPrompt: role.systemPrompt,
    });
    setNotice('');
  }

  function cancelEditRole() {
    setEditingRoleId(null);
    setRoleForm(EMPTY_ROLE_FORM);
    setNotice('');
  }

  async function handleSaveRole(e: FormEvent) {
    e.preventDefault();
    setNotice('');
    try {
      if (!roleForm.providerId || !roleForm.modelId) {
        setNotice('请选择模型供应商和具体模型');
        return;
      }
      if (editingRoleId) {
        await AiRoleApi.update(editingRoleId, roleForm);
        cancelEditRole();
        setNotice('AI 角色已更新');
      } else {
        await AiRoleApi.create(roleForm);
        setRoleForm(EMPTY_ROLE_FORM);
        setNotice('AI 角色已添加');
      }
      await reloadRoles();
      onChanged?.();
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  async function handleRemoveRole(id: string) {
    if (
      !(await confirm({
        title: '删除 AI 角色',
        content: '确认删除该 AI 角色？',
        okText: '删除',
        danger: true,
      }))
    )
      return;
    if (editingRoleId === id) cancelEditRole();
    try {
      await AiRoleApi.remove(id);
      await reloadRoles();
      onChanged?.();
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  if (!open) return null;

  const nav: { id: AppSettingsSection; label: string; group: string }[] = [
    { id: 'general', label: '通用', group: '偏好' },
    { id: 'providers', label: '模型供应商', group: '高级' },
    { id: 'roles', label: 'AI 角色', group: '高级' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="card flex h-[min(680px,92vh)] w-full max-w-4xl overflow-hidden">
        <aside className="w-52 shrink-0 border-r border-slate-100 bg-slate-50 p-4">
          <div className="mb-4 text-sm font-semibold text-slate-900">设置</div>
          {['偏好', '高级'].map((group) => (
            <div key={group} className="mb-3">
              <div className="mb-1 text-[11px] font-semibold uppercase text-slate-400">{group}</div>
              {nav
                .filter((item) => item.group === group)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`mb-1 block w-full rounded-lg px-3 py-2 text-left text-sm ${
                      section === item.id ? 'bg-white font-medium text-brand-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'
                    }`}
                    onClick={() => setSection(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
            </div>
          ))}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <div>
              <h3 className="font-semibold text-slate-900">
                {section === 'general' ? '通用' : section === 'providers' ? '模型供应商' : 'AI 角色'}
              </h3>
              <p className="text-sm text-slate-500">
                {section === 'providers'
                  ? '配置模型厂商 API 与可用模型列表，供 AI 角色选用。'
                  : section === 'roles'
                    ? '创建 AI 角色并绑定供应商模型，可自定义 System Prompt。'
                    : 'AI Square 本地开发设置。'}
              </p>
            </div>
            <button type="button" className="text-slate-400 hover:text-slate-600" onClick={onClose}>
              ×
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            {section === 'general' && (
              <div className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-600">
                <p>当前为 Web 版 AI Square，数据保存在 PostgreSQL。</p>
                <p className="mt-2">模型供应商 Key 加密存储；平台模型 Key 由管理员在后台配置。</p>
                <p className="mt-2">在「模型供应商」添加 API 后，于「AI 角色」创建角色并加入群聊。</p>
              </div>
            )}

            {section === 'providers' && (
              <div className="space-y-6">
                <form onSubmit={handleSaveProvider} className="rounded-2xl border border-slate-200 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div className="text-sm font-medium text-slate-800">
                      {editingProviderId ? '编辑模型供应商' : '+ 新增模型供应商'}
                    </div>
                    {editingProviderId && (
                      <button type="button" className="text-sm text-slate-500 hover:text-slate-700" onClick={cancelEditProvider}>
                        取消编辑
                      </button>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm text-slate-600 sm:col-span-2">
                      模型厂商
                      <input
                        className="input mt-1"
                        placeholder="如 DeepSeek、Kimi、OpenAI"
                        value={providerForm.vendorName}
                        onChange={(e) => setProviderForm({ ...providerForm, vendorName: e.target.value })}
                        required
                      />
                    </label>
                    <label className="block text-sm text-slate-600 sm:col-span-2">
                      API Base URL
                      <input
                        className="input mt-1"
                        placeholder="https://api.deepseek.com/v1"
                        value={providerForm.apiBaseUrl}
                        onChange={(e) => setProviderForm({ ...providerForm, apiBaseUrl: e.target.value })}
                        required
                      />
                    </label>
                    <label className="block text-sm text-slate-600 sm:col-span-2">
                      API Key
                      <input
                        className="input mt-1"
                        type="password"
                        placeholder={editingProviderId ? '留空则不修改' : 'sk-...'}
                        value={providerForm.apiKey}
                        onChange={(e) => setProviderForm({ ...providerForm, apiKey: e.target.value })}
                        required={!editingProviderId}
                      />
                    </label>
                    <label className="block text-sm text-slate-600 sm:col-span-2">
                      具体模型
                      <div className="mt-1">
                        <TagMultiSelect
                          value={providerForm.modelIds}
                          onChange={(modelIds) => setProviderForm({ ...providerForm, modelIds })}
                          suggestions={MODEL_SUGGESTIONS}
                          placeholder="输入模型 ID 后回车，或从下拉选择"
                        />
                      </div>
                      <p className="mt-1 text-xs text-slate-400">标签形式多选，亦可自由输入。</p>
                    </label>
                  </div>
                  <button type="submit" className="btn-primary mt-3">
                    {editingProviderId ? '保存修改' : '保存'}
                  </button>
                </form>

                <div className="space-y-3">
                  {providers.map((p) => (
                    <div
                      key={p.id}
                      className={`rounded-2xl border p-4 ${
                        editingProviderId === p.id ? 'border-brand-300 bg-brand-50/40' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900">{p.vendorName}</span>
                            <span className="rounded-md bg-orange-50 px-1.5 py-0.5 text-[10px] text-orange-600">自建</span>
                          </div>
                          <div className="mt-2 grid gap-1 text-xs text-slate-500">
                            <div>地址：{p.apiBaseUrl}</div>
                            <div>模型：{p.modelIds.join('、') || '—'}</div>
                            <div>密钥：{p.maskedKey} ✓</div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <button type="button" className="text-sm text-brand-600 hover:underline" onClick={() => startEditProvider(p)}>
                            编辑
                          </button>
                          <button type="button" className="text-sm text-red-500 hover:underline" onClick={() => handleRemoveProvider(p.id)}>
                            删除
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {providers.length === 0 && (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                      暂无模型供应商，请先添加
                    </div>
                  )}
                </div>
              </div>
            )}

            {section === 'roles' && (
              <div className="space-y-6">
                <form onSubmit={handleSaveRole} className="rounded-2xl border border-slate-200 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div className="text-sm font-medium text-slate-800">
                      {editingRoleId ? '编辑 AI 角色' : '+ 新增 AI 角色'}
                    </div>
                    {editingRoleId && (
                      <button type="button" className="text-sm text-slate-500 hover:text-slate-700" onClick={cancelEditRole}>
                        取消编辑
                      </button>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm text-slate-600">
                      角色名称
                      <input
                        className="input mt-1"
                        placeholder="如 Kimi、DeepSeek 助手"
                        value={roleForm.name}
                        onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                        required
                      />
                    </label>
                    <label className="block text-sm text-slate-600">
                      选择头像
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {AVATAR_PRESETS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            className={`flex h-9 w-9 items-center justify-center rounded-lg text-lg ${
                              roleForm.avatar === emoji ? 'bg-brand-100 ring-2 ring-brand-500' : 'bg-slate-100 hover:bg-slate-200'
                            }`}
                            onClick={() => setRoleForm({ ...roleForm, avatar: emoji })}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </label>
                    <label className="block text-sm text-slate-600 sm:col-span-2">
                      角色描述
                      <textarea
                        className="input mt-1 min-h-[72px]"
                        placeholder="简要描述该角色的性格、专长…"
                        value={roleForm.description}
                        onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                      />
                    </label>
                    <label className="block text-sm text-slate-600">
                      模型供应商
                      <select
                        className="input mt-1"
                        value={roleForm.providerId}
                        onChange={(e) =>
                          setRoleForm({
                            ...roleForm,
                            providerId: e.target.value,
                            modelId: '',
                          })
                        }
                        required
                      >
                        <option value="" disabled>
                          选择供应商
                        </option>
                        {providers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.vendorName}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-sm text-slate-600">
                      具体模型
                      <select
                        className="input mt-1"
                        value={roleForm.modelId}
                        onChange={(e) => setRoleForm({ ...roleForm, modelId: e.target.value })}
                        required
                        disabled={!roleForm.providerId}
                      >
                        <option value="" disabled>
                          {roleForm.providerId ? '选择模型' : '请先选择供应商'}
                        </option>
                        {selectedProviderModels.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-sm text-slate-600 sm:col-span-2">
                      自定义提示词 (System Prompt)
                      <textarea
                        className="input mt-1 min-h-[120px] font-mono text-sm"
                        placeholder="留空则使用默认群聊人设。可写：你是 Kimi，擅长…"
                        value={roleForm.systemPrompt}
                        onChange={(e) => setRoleForm({ ...roleForm, systemPrompt: e.target.value })}
                      />
                    </label>
                  </div>
                  <button type="submit" className="btn-primary mt-3" disabled={providers.length === 0}>
                    {editingRoleId ? '保存修改' : '保存'}
                  </button>
                  {providers.length === 0 && (
                    <p className="mt-2 text-xs text-amber-600">请先在「模型供应商」中添加至少一个供应商。</p>
                  )}
                </form>

                <div className="space-y-3">
                  {roles.map((role) => (
                    <div
                      key={role.id}
                      className={`rounded-2xl border p-4 ${
                        editingRoleId === role.id ? 'border-brand-300 bg-brand-50/40' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xl">
                            {role.avatar.startsWith('http') ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={role.avatar} alt="" className="h-full w-full rounded-full object-cover" />
                            ) : (
                              role.avatar
                            )}
                          </div>
                          <div>
                            <div className="font-medium text-slate-900">{role.name}</div>
                            <div className="mt-1 text-xs text-slate-500">
                              {role.providerName} · {role.modelId}
                            </div>
                            {role.description && <p className="mt-1 text-sm text-slate-600">{role.description}</p>}
                            {role.systemPrompt && (
                              <p className="mt-1 line-clamp-2 text-xs text-slate-400">Prompt: {role.systemPrompt}</p>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          <button type="button" className="text-sm text-brand-600 hover:underline" onClick={() => startEditRole(role)}>
                            编辑
                          </button>
                          <button type="button" className="text-sm text-red-500 hover:underline" onClick={() => handleRemoveRole(role.id)}>
                            删除
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}

                  {roles.length === 0 && (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
                      暂无 AI 角色
                    </div>
                  )}

                  {platformModels.length > 0 && (
                    <div className="mt-6">
                      <div className="mb-2 text-xs font-semibold uppercase text-slate-400">平台预设模型（只读）</div>
                      {platformModels.map((model) => (
                        <div key={model.id} className="mb-2 flex items-center gap-3 rounded-2xl border border-slate-200 p-4">
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                            {model.displayName.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-medium text-slate-900">{model.displayName}</div>
                            <div className="text-xs text-slate-500">
                              平台 · {model.tier === 'ADVANCED' ? '高级' : '普通'}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {notice && <div className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-700">{notice}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

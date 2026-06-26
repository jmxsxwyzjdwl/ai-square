'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import PersonSkillDistillPanel from '@/components/PersonSkillDistillPanel';
import TagMultiSelect, { AVATAR_PRESETS, MODEL_SUGGESTIONS } from '@/components/TagMultiSelect';
import Select from '@/components/Select';
import { AiRoleApi, CatalogApi, ModelProviderApi } from '@/lib/api';
import { confirm } from '@/lib/feedback';
import type { AiRole, ModelProvider, PersonSkillPreview, PlatformModelPublic } from '@/lib/types';
import type { AppSettingsSection } from '@/lib/group-product';

const PROVIDER_PRESETS: Record<string, { label: string; vendorName: string; baseUrl: string }> = {
  deepseek: { label: 'DeepSeek', vendorName: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1' },
  moonshot: { label: 'Kimi (月之暗面)', vendorName: 'Kimi', baseUrl: 'https://api.moonshot.cn/v1' },
  openai: { label: 'OpenAI', vendorName: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
  anthropic: { label: 'Anthropic', vendorName: 'Anthropic', baseUrl: 'https://api.anthropic.com' },
  qwen: { label: '通义千问', vendorName: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  zhipu: { label: '智谱 GLM', vendorName: '智谱', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
  custom: { label: '自定义', vendorName: '', baseUrl: '' },
};

const EMPTY_PROVIDER_FORM = {
  providerType: 'deepseek',
  vendorName: '',
  apiBaseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  modelIds: [] as string[],
  description: '',
  enabled: true,
  temperature: '' as string,
  topP: '' as string,
  topK: '' as string,
  maxTokens: '' as string,
  frequencyPenalty: '' as string,
  presencePenalty: '' as string,
  customParams: '',
};

const EMPTY_ROLE_FORM = {
  name: '',
  avatar: '🤖',
  description: '',
  providerId: '',
  modelId: '',
  systemPrompt: '',
  personSkillId: null as string | null,
  personSkillPreview: null as PersonSkillPreview | null,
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
  initialSection = 'providers',
}: AppSettingsModalProps) {
  const [section, setSection] = useState<AppSettingsSection>(initialSection);
  const [platformModels, setPlatformModels] = useState<PlatformModelPublic[]>([]);
  const [providers, setProviders] = useState<ModelProvider[]>([]);
  const [roles, setRoles] = useState<AiRole[]>([]);
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [providerForm, setProviderForm] = useState(EMPTY_PROVIDER_FORM);
  const [providerDrawerOpen, setProviderDrawerOpen] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [roleForm, setRoleForm] = useState(EMPTY_ROLE_FORM);
  const [roleDrawerOpen, setRoleDrawerOpen] = useState(false);
  const [roleDistilling, setRoleDistilling] = useState(false);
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
    setProviderDrawerOpen(false);
    setEditingRoleId(null);
    setRoleForm(EMPTY_ROLE_FORM);
    setRoleDrawerOpen(false);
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

  function openCreateProviderDrawer() {
    setEditingProviderId(null);
    setProviderForm(EMPTY_PROVIDER_FORM);
    setNotice('');
    setTestResult(null);
    setRoleDrawerOpen(false);
    setProviderDrawerOpen(true);
  }

  function startEditProvider(p: ModelProvider) {
    setEditingProviderId(p.id);
    setProviderForm({
      providerType: 'custom',
      vendorName: p.vendorName,
      apiBaseUrl: p.apiBaseUrl,
      apiKey: '',
      modelIds: p.modelIds,
      description: p.description ?? '',
      enabled: p.enabled ?? true,
      temperature: p.temperature != null ? String(p.temperature) : '',
      topP: p.topP != null ? String(p.topP) : '',
      topK: p.topK != null ? String(p.topK) : '',
      maxTokens: p.maxTokens != null ? String(p.maxTokens) : '',
      frequencyPenalty: p.frequencyPenalty != null ? String(p.frequencyPenalty) : '',
      presencePenalty: p.presencePenalty != null ? String(p.presencePenalty) : '',
      customParams: p.customParams ? JSON.stringify(p.customParams, null, 2) : '',
    });
    setNotice('');
    setTestResult(null);
    setRoleDrawerOpen(false);
    setProviderDrawerOpen(true);
  }

  function closeProviderDrawer() {
    setProviderDrawerOpen(false);
    setEditingProviderId(null);
    setProviderForm(EMPTY_PROVIDER_FORM);
    setNotice('');
  }

  function handleProviderTypeChange(type: string) {
    const preset = PROVIDER_PRESETS[type];
    if (!preset) return;
    setProviderForm({
      ...providerForm,
      providerType: type,
      vendorName: type === 'custom' ? providerForm.vendorName : preset.vendorName,
      apiBaseUrl: type === 'custom' ? providerForm.apiBaseUrl : preset.baseUrl,
    });
  }

  async function handleSaveProvider(e: FormEvent) {
    e.preventDefault();
    setNotice('');

    // 解析模型参数
    const temperature = providerForm.temperature ? Number(providerForm.temperature) : undefined;
    const topP = providerForm.topP ? Number(providerForm.topP) : undefined;
    const topK = providerForm.topK ? Number(providerForm.topK) : undefined;
    const maxTokens = providerForm.maxTokens ? Number(providerForm.maxTokens) : undefined;
    const frequencyPenalty = providerForm.frequencyPenalty ? Number(providerForm.frequencyPenalty) : undefined;
    const presencePenalty = providerForm.presencePenalty ? Number(providerForm.presencePenalty) : undefined;
    let customParams: Record<string, unknown> | undefined;
    if (providerForm.customParams.trim()) {
      try {
        customParams = JSON.parse(providerForm.customParams);
      } catch {
        setNotice('自定义参数 JSON 格式错误');
        return;
      }
    }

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
          description: providerForm.description || undefined,
          enabled: providerForm.enabled,
          temperature,
          topP,
          topK,
          maxTokens,
          frequencyPenalty,
          presencePenalty,
          customParams,
          ...(providerForm.apiKey ? { apiKey: providerForm.apiKey } : {}),
        });
        closeProviderDrawer();
        setNotice('模型供应商已更新');
      } else {
        if (!providerForm.apiKey.trim()) {
          setNotice('请填写 API Key');
          return;
        }
        await ModelProviderApi.create({
          vendorName: providerForm.vendorName,
          apiBaseUrl: providerForm.apiBaseUrl,
          apiKey: providerForm.apiKey,
          modelIds: providerForm.modelIds,
          description: providerForm.description || undefined,
          enabled: providerForm.enabled,
          temperature,
          topP,
          topK,
          maxTokens,
          frequencyPenalty,
          presencePenalty,
          customParams,
        });
        closeProviderDrawer();
        setNotice('模型供应商已添加');
      }
      await reloadProviders();
      await reloadRoles();
      onChanged?.();
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const modelId = providerForm.modelIds[0];
      if (!modelId) {
        setTestResult({ ok: false, msg: '请先添加至少一个模型' });
        return;
      }
      const key = providerForm.apiKey || (editingProviderId ? '' : null);
      if (!key) {
        setTestResult({ ok: false, msg: editingProviderId ? '编辑模式下请填写新 API Key 以进行测试' : '请先填写 API Key' });
        return;
      }
      const res = await ModelProviderApi.testConnection('_', {
        apiBaseUrl: providerForm.apiBaseUrl,
        apiKey: key,
        modelId,
      });
      setTestResult({ ok: res.success, msg: res.message });
    } catch (err) {
      setTestResult({ ok: false, msg: (err as Error).message });
    } finally {
      setTesting(false);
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
    if (editingProviderId === id) closeProviderDrawer();
    try {
      await ModelProviderApi.remove(id);
      await reloadProviders();
      await reloadRoles();
      onChanged?.();
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  function openCreateRoleDrawer() {
    setEditingRoleId(null);
    setRoleForm(EMPTY_ROLE_FORM);
    setNotice('');
    setProviderDrawerOpen(false);
    setRoleDrawerOpen(true);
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
      personSkillId: role.personSkillId ?? null,
      personSkillPreview: role.personSkillPreview ?? null,
    });
    setNotice('');
    setProviderDrawerOpen(false);
    setRoleDrawerOpen(true);
  }

  function closeRoleDrawer() {
    setRoleDrawerOpen(false);
    setEditingRoleId(null);
    setRoleForm(EMPTY_ROLE_FORM);
    setRoleDistilling(false);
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
        await AiRoleApi.update(editingRoleId, {
          name: roleForm.name,
          avatar: roleForm.avatar,
          description: roleForm.description,
          providerId: roleForm.providerId,
          modelId: roleForm.modelId,
          systemPrompt: roleForm.systemPrompt,
        });
        closeRoleDrawer();
        setNotice('AI 角色已更新');
      } else {
        const created = await AiRoleApi.create({
          name: roleForm.name,
          avatar: roleForm.avatar,
          description: roleForm.description,
          providerId: roleForm.providerId,
          modelId: roleForm.modelId,
          systemPrompt: roleForm.systemPrompt,
        });
        if (roleForm.personSkillId) {
          await AiRoleApi.bindPersonSkill(created.id, roleForm.personSkillId);
        }
        closeRoleDrawer();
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
    if (editingRoleId === id) closeRoleDrawer();
    try {
      await AiRoleApi.remove(id);
      await reloadRoles();
      onChanged?.();
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  if (!open) return null;

  const nav: { id: AppSettingsSection; label: string }[] = [
    { id: 'providers', label: '模型供应商' },
    { id: 'roles', label: 'AI 角色' },
  ];

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 ${
        roleDistilling ? '[&_*]:pointer-events-none' : ''
      }`}
    >
      <div className="card flex h-[min(680px,92vh)] w-full max-w-4xl overflow-hidden">
        <aside className="w-52 shrink-0 border-r border-slate-100 bg-slate-50 p-4">
          <div className="mb-4 text-sm font-semibold text-slate-900">设置</div>
          <div className="space-y-1">
            {nav.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${
                  section === item.id ? 'bg-white font-medium text-brand-700 shadow-sm' : 'text-slate-600 hover:bg-white/70'
                }`}
                onClick={() => setSection(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <div>
              <h3 className="font-semibold text-slate-900">
                {section === 'providers' ? '模型供应商' : 'AI 角色'}
              </h3>
              <p className="text-sm text-slate-500">
                {section === 'providers'
                  ? '配置模型厂商 API 与可用模型列表，供 AI 角色选用。'
                  : '创建 AI 角色并绑定供应商模型，可自定义 System Prompt。'}
              </p>
            </div>
            <button type="button" className="text-slate-400 hover:text-slate-600" onClick={onClose}>
              ×
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5">
            {section === 'providers' && (
              <div className="space-y-6">
                <div className="flex justify-end">
                  <button className="btn-primary" onClick={openCreateProviderDrawer}>
                    + 新增模型供应商
                  </button>
                </div>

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
                            {!p.enabled && (
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">已禁用</span>
                            )}
                            {(p.temperature != null || p.topP != null || p.maxTokens != null) && (
                              <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-600">已调参</span>
                            )}
                          </div>
                          {p.description && (
                            <p className="mt-1 text-sm text-slate-600">{p.description}</p>
                          )}
                          <div className="mt-2 grid gap-1 text-xs text-slate-500">
                            <div>地址：{p.apiBaseUrl}</div>
                            <div>模型：{p.modelIds.join('、') || '—'}</div>
                            <div>密钥：{p.maskedKey} ✓</div>
                            {(p.temperature != null || p.topP != null || p.maxTokens != null || p.customParams) && (
                              <div className="mt-0.5 text-[11px] text-blue-600">
                                参数：{[p.temperature != null && `T=${p.temperature}`, p.topP != null && `TopP=${p.topP}`, p.maxTokens != null && `Max=${p.maxTokens}`].filter(Boolean).join('，')}
                              </div>
                            )}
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
                <div className="flex justify-end">
                  <button className="btn-primary" onClick={openCreateRoleDrawer}>
                    + 新增 AI 角色
                  </button>
                </div>

                <div className="space-y-3">
                  {roles.map((role) => (
                    <div
                      key={role.id}
                      className="rounded-2xl border border-slate-200 p-4"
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
                            {role.personSkillPreview && (
                              <span className="mt-1 inline-block rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700">
                                Skill · {role.personSkillPreview.subjectName}
                              </span>
                            )}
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

      {/* 模型供应商抽屉 */}
      <div
        className={`fixed inset-0 z-[60] bg-black/30 backdrop-blur-sm transition-opacity duration-300 ${
          providerDrawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={closeProviderDrawer}
      />
      <div
        className={`fixed inset-0 z-[61] pointer-events-none transition-transform duration-300 ease-out ${
          providerDrawerOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <aside className="pointer-events-auto absolute right-0 top-0 flex h-full w-[460px] max-w-[90vw] flex-col bg-white shadow-2xl">
        <form onSubmit={handleSaveProvider} className="flex flex-1 flex-col overflow-hidden">
          {/* 头部 */}
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <h2 className="text-lg font-semibold text-slate-900">
              {editingProviderId ? '编辑模型供应商' : '新增模型供应商'}
            </h2>
            <button
              type="button"
              onClick={closeProviderDrawer}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* 表单内容 */}
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {editingProviderId && (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                当前 Key：{providers.find((p) => p.id === editingProviderId)?.maskedKey}（留空表示不修改）
              </p>
            )}

            {/* 服务商类型 */}
            <label className="block text-sm text-slate-600">
              服务商类型
              <Select
                className="mt-1.5"
                value={providerForm.providerType}
                onChange={(v) => handleProviderTypeChange(v)}
                options={Object.entries(PROVIDER_PRESETS).map(([key, preset]) => ({
                  value: key,
                  label: preset.label,
                }))}
              />
              <p className="mt-1 text-xs text-slate-400">选择后自动填入名称和 API 地址，可修改。</p>
            </label>

            {/* 服务名称 */}
            <label className="block text-sm text-slate-600">
              服务名称
              <input
                className="input mt-1.5"
                placeholder="如 DeepSeek、Kimi、OpenAI"
                value={providerForm.vendorName}
                onChange={(e) => setProviderForm({ ...providerForm, vendorName: e.target.value })}
                required
              />
            </label>

            {/* API 地址 */}
            <label className="block text-sm text-slate-600">
              API 地址 (Base URL)
              <input
                className="input mt-1.5"
                placeholder="https://api.deepseek.com/v1"
                value={providerForm.apiBaseUrl}
                onChange={(e) => setProviderForm({ ...providerForm, apiBaseUrl: e.target.value })}
                required
              />
            </label>

            {/* API Key */}
            <label className="block text-sm text-slate-600">
              API Key
              <div className="flex gap-2 mt-1.5">
                <input
                  className="input flex-1"
                  type="password"
                  placeholder={editingProviderId ? '留空则不修改' : 'sk-...'}
                  value={providerForm.apiKey}
                  onChange={(e) => setProviderForm({ ...providerForm, apiKey: e.target.value })}
                  required={!editingProviderId}
                />
                <button
                  type="button"
                  className="btn-secondary shrink-0"
                  disabled={testing}
                  onClick={handleTestConnection}
                >
                  {testing ? '测试中…' : '⚡ 测试连接'}
                </button>
              </div>
              {testResult && (
                <p className={`mt-1.5 rounded-lg px-3 py-1.5 text-xs ${testResult.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                  {testResult.ok ? '✓ ' : '✗ '}{testResult.msg}
                </p>
              )}
            </label>

            {/* 可用模型 */}
            <label className="block text-sm text-slate-600">
              可用模型
              <div className="mt-1.5">
                <TagMultiSelect
                  value={providerForm.modelIds}
                  onChange={(modelIds) => setProviderForm({ ...providerForm, modelIds })}
                  suggestions={MODEL_SUGGESTIONS}
                  placeholder="输入模型 ID 后回车，或从下拉选择"
                />
              </div>
              <p className="mt-1 text-xs text-slate-400">标签形式多选，亦可自由输入。</p>
            </label>

            {/* 模型参数 */}
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="mb-3 text-sm font-medium text-slate-800">模型参数</div>
              <p className="mb-4 text-xs text-slate-400">留空则使用模型厂商默认值。</p>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm text-slate-600">
                  Temperature
                  <input
                    className="input mt-1.5"
                    type="number"
                    step="0.1"
                    min="0"
                    max="2"
                    placeholder="默认"
                    value={providerForm.temperature}
                    onChange={(e) => setProviderForm({ ...providerForm, temperature: e.target.value })}
                  />
                </label>
                <label className="block text-sm text-slate-600">
                  Top P
                  <input
                    className="input mt-1.5"
                    type="number"
                    step="0.1"
                    min="0"
                    max="1"
                    placeholder="默认"
                    value={providerForm.topP}
                    onChange={(e) => setProviderForm({ ...providerForm, topP: e.target.value })}
                  />
                </label>
                <label className="block text-sm text-slate-600">
                  Top K
                  <input
                    className="input mt-1.5"
                    type="number"
                    step="1"
                    min="1"
                    placeholder="默认"
                    value={providerForm.topK}
                    onChange={(e) => setProviderForm({ ...providerForm, topK: e.target.value })}
                  />
                </label>
                <label className="block text-sm text-slate-600">
                  最大 Tokens
                  <input
                    className="input mt-1.5"
                    type="number"
                    step="1"
                    min="1"
                    placeholder="默认"
                    value={providerForm.maxTokens}
                    onChange={(e) => setProviderForm({ ...providerForm, maxTokens: e.target.value })}
                  />
                </label>
                <label className="block text-sm text-slate-600">
                  频率惩罚
                  <input
                    className="input mt-1.5"
                    type="number"
                    step="0.1"
                    min="-2"
                    max="2"
                    placeholder="默认"
                    value={providerForm.frequencyPenalty}
                    onChange={(e) => setProviderForm({ ...providerForm, frequencyPenalty: e.target.value })}
                  />
                </label>
                <label className="block text-sm text-slate-600">
                  存在惩罚
                  <input
                    className="input mt-1.5"
                    type="number"
                    step="0.1"
                    min="-2"
                    max="2"
                    placeholder="默认"
                    value={providerForm.presencePenalty}
                    onChange={(e) => setProviderForm({ ...providerForm, presencePenalty: e.target.value })}
                  />
                </label>
              </div>

              <label className="mt-4 block text-sm text-slate-600">
                自定义参数 (JSON)
                <textarea
                  className="input mt-1.5 min-h-[80px] resize-y font-mono text-xs"
                  placeholder='{"repetition_penalty": 1.1}'
                  value={providerForm.customParams}
                  onChange={(e) => setProviderForm({ ...providerForm, customParams: e.target.value })}
                />
                <p className="mt-1 text-xs text-slate-400">
                  高级：以 JSON 对象透传其他厂商专有参数，例如 {'{'}"repetition_penalty": 1.1{'}'}。会与上方参数合并。
                </p>
              </label>
            </div>

            {/* 描述 */}
            <label className="block text-sm text-slate-600">
              描述
              <textarea
                className="input mt-1.5 min-h-[72px]"
                placeholder="可选，简要描述该供应商"
                value={providerForm.description}
                onChange={(e) => setProviderForm({ ...providerForm, description: e.target.value })}
              />
            </label>

            {/* 启用开关 */}
            <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3">
              <span className="text-sm text-slate-600">启用状态</span>
              <button
                type="button"
                onClick={() => setProviderForm({ ...providerForm, enabled: !providerForm.enabled })}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                  providerForm.enabled ? 'bg-brand-500' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                    providerForm.enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* 底部按钮 */}
          <div className="flex gap-3 border-t border-slate-100 px-6 py-4">
            <button type="button" className="btn-secondary flex-1" onClick={closeProviderDrawer}>
              取消
            </button>
            <button type="submit" className="btn-primary flex-1">
              {editingProviderId ? '保存修改' : '保存'}
            </button>
          </div>
        </form>
      </aside>
      </div>

      {/* AI 角色抽屉 */}
      <div
        className={`fixed inset-0 z-[60] bg-black/30 backdrop-blur-sm transition-opacity duration-300 ${
          roleDrawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={closeRoleDrawer}
      />
      <div
        className={`fixed inset-0 z-[61] pointer-events-none transition-transform duration-300 ease-out ${
          roleDrawerOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <aside className="pointer-events-auto absolute right-0 top-0 flex h-full w-[460px] max-w-[90vw] flex-col bg-white shadow-2xl">
        <form onSubmit={handleSaveRole} className="flex flex-1 flex-col overflow-hidden">
          {/* 头部 */}
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <h2 className="text-lg font-semibold text-slate-900">
              {editingRoleId ? '编辑 AI 角色' : '新增 AI 角色'}
            </h2>
            <button
              type="button"
              onClick={closeRoleDrawer}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* 表单内容 */}
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <label className="block text-sm text-slate-600">
              角色名称
              <input
                className="input mt-1.5"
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
              <div className="mt-3 flex items-center gap-2">
                <span className="shrink-0 text-xs text-slate-400">或图片 URL</span>
                <input
                  className="input flex-1 text-sm"
                  placeholder="https://example.com/avatar.png"
                  value={roleForm.avatar.startsWith('http') ? roleForm.avatar : ''}
                  onChange={(e) => setRoleForm({ ...roleForm, avatar: e.target.value })}
                />
                {roleForm.avatar.startsWith('http') && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={roleForm.avatar} alt="预览" className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-brand-200" />
                )}
              </div>
            </label>

            <label className="block text-sm text-slate-600">
              角色描述
              <textarea
                className="input mt-1.5 min-h-[72px]"
                placeholder="简要描述该角色的性格、专长…"
                value={roleForm.description}
                onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
              />
            </label>

            <label className="block text-sm text-slate-600">
              模型供应商
              <Select
                className="mt-1.5"
                value={roleForm.providerId}
                onChange={(v) => setRoleForm({ ...roleForm, providerId: v, modelId: '' })}
                options={providers.map((p) => ({ value: p.id, label: p.vendorName }))}
                placeholder="选择供应商"
                disabled={providers.length === 0}
                invalid={!roleForm.providerId}
              />
              {providers.length === 0 && (
                <p className="mt-1 text-xs text-amber-600">请先在「模型供应商」中添加至少一个供应商。</p>
              )}
            </label>

            <label className="block text-sm text-slate-600">
              具体模型
              <Select
                className="mt-1.5"
                value={roleForm.modelId}
                onChange={(v) => setRoleForm({ ...roleForm, modelId: v })}
                options={selectedProviderModels.map((m) => ({ value: m, label: m }))}
                placeholder={roleForm.providerId ? '选择模型' : '请先选择供应商'}
                disabled={!roleForm.providerId}
                invalid={!roleForm.modelId}
              />
            </label>

            <label className="block text-sm text-slate-600">
              自定义提示词 (System Prompt)
              <textarea
                className="input mt-1.5 min-h-[140px] font-mono text-sm"
                placeholder="留空则使用默认群聊人设。可写：你是 Kimi，擅长…"
                value={roleForm.systemPrompt}
                onChange={(e) => setRoleForm({ ...roleForm, systemPrompt: e.target.value })}
              />
            </label>

            <PersonSkillDistillPanel
              roleId={editingRoleId}
              providerId={roleForm.providerId}
              modelId={roleForm.modelId}
              personSkillId={roleForm.personSkillId}
              personSkillPreview={roleForm.personSkillPreview}
              onDistillingChange={setRoleDistilling}
              onBound={(skillId, preview) =>
                setRoleForm((prev) => ({
                  ...prev,
                  personSkillId: skillId,
                  personSkillPreview: preview,
                }))
              }
            />
          </div>

          {/* 底部按钮 */}
          <div className="flex gap-3 border-t border-slate-100 px-6 py-4">
            <button type="button" className="btn-secondary flex-1" onClick={closeRoleDrawer}>
              取消
            </button>
            <button type="submit" className="btn-primary flex-1" disabled={providers.length === 0}>
              {editingRoleId ? '保存修改' : '保存'}
            </button>
          </div>
        </form>
      </aside>
      </div>

      {roleDistilling && (
        <div className="pointer-events-auto absolute inset-0 z-[100] flex cursor-wait items-center justify-center bg-black/25">
          <div className="rounded-2xl bg-white px-8 py-6 text-center shadow-xl">
            <p className="text-sm font-medium text-slate-900">人物 Skill 蒸馏中</p>
            <p className="mt-1 text-xs text-slate-500">请稍候，完成后可继续操作</p>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import { useEffect, useMemo, useState } from 'react';
import { CatalogApi, AiRoleApi, RoomApi } from '@/lib/api';
import {
  aiSpeechModes,
  expertWorkflowTemplates,
  getProductGroupType,
  productGroupTypes,
  speechModeToApi,
  type AISpeechMode,
  type GroupType,
} from '@/lib/group-product';
import type { AiRole, PlatformModelPublic, Room } from '@/lib/types';

type WizardStep = 'type' | 'basic' | 'members' | 'config';

interface CreateGroupWizardProps {
  open: boolean;
  fixedGroupType?: GroupType;
  onClose: () => void;
  onCreated: (room: Room) => void;
  onOpenSettings?: () => void;
}

export default function CreateGroupWizard({
  open,
  fixedGroupType,
  onClose,
  onCreated,
  onOpenSettings,
}: CreateGroupWizardProps) {
  const [step, setStep] = useState<WizardStep>(fixedGroupType ? 'basic' : 'type');
  const [groupType, setGroupType] = useState<GroupType>(fixedGroupType ?? 'ROLE');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [speechMode, setSpeechMode] = useState<AISpeechMode>('smart');
  const [workflowId, setWorkflowId] = useState(expertWorkflowTemplates[0].id);
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [platformModels, setPlatformModels] = useState<PlatformModelPublic[]>([]);
  const [aiRoles, setAiRoles] = useState<AiRole[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const steps: WizardStep[] = useMemo(
    () => (fixedGroupType ? ['basic', 'members', 'config'] : ['type', 'basic', 'members', 'config']),
    [fixedGroupType],
  );
  const stepIndex = steps.indexOf(step);

  useEffect(() => {
    if (!open) return;
    setStep(fixedGroupType ? 'basic' : 'type');
    setGroupType(fixedGroupType ?? 'ROLE');
    setName('');
    setDescription('');
    setSpeechMode('smart');
    setWorkflowId(expertWorkflowTemplates[0].id);
    setSelectedMembers([]);
    setError('');
    void Promise.all([CatalogApi.platformModels(), AiRoleApi.list()]).then(([platform, roles]) => {
      setPlatformModels(platform);
      setAiRoles(roles);
    });
  }, [open, fixedGroupType]);

  const pickableMembers = useMemo(
    () => [
      ...platformModels.map((m) => ({
        key: `PLATFORM_AI:${m.id}`,
        label: m.displayName,
        sub: `平台 · ${m.tier === 'ADVANCED' ? '高级' : '普通'}`,
      })),
      ...aiRoles.filter((r) => r.enabled).map((r) => ({
        key: `AI_ROLE:${r.id}`,
        label: `${r.avatar} ${r.name}`,
        sub: `${r.providerName} · ${r.modelId}`,
      })),
    ],
    [platformModels, aiRoles],
  );

  function toggleMember(key: string) {
    setSelectedMembers((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : prev.length >= 10 ? prev : [...prev, key],
    );
  }

  async function handleCreate() {
    if (!name.trim()) {
      setError('请填写群聊名称');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const members = selectedMembers.map((key) => {
        const [memberType, memberId] = key.split(':') as ['PLATFORM_AI' | 'AI_ROLE', string];
        return { memberType, memberId };
      });
      const room = await RoomApi.create({
        name: name.trim(),
        description: description.trim(),
        groupType,
        speechMode: groupType === 'ROLE' ? speechModeToApi(speechMode) : undefined,
        workflowTemplateId: groupType === 'EXPERT' ? workflowId : undefined,
        members,
      });
      onCreated(room);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">群聊设置</h2>
            <p className="text-sm text-slate-500">创建新的 AI 协作群聊</p>
          </div>
          <button type="button" className="text-slate-400 hover:text-slate-600" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2">
            {steps.map((s, i) => (
              <div key={s} className="flex items-center gap-2">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                    i < stepIndex
                      ? 'bg-brand-600 text-white'
                      : i === stepIndex
                        ? 'border-2 border-brand-600 text-brand-600'
                        : 'border border-slate-200 text-slate-400'
                  }`}
                >
                  {i < stepIndex ? '✓' : i + 1}
                </div>
                <span className={`text-sm ${i === stepIndex ? 'font-medium text-slate-900' : 'text-slate-400'}`}>
                  {s === 'type' ? '类型' : s === 'basic' ? '基础' : s === 'members' ? '成员' : '配置'}
                </span>
                {i < steps.length - 1 && <div className="mx-2 h-px w-8 bg-slate-200" />}
              </div>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {step === 'type' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {productGroupTypes.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  className={`rounded-2xl border-2 p-4 text-left transition ${
                    groupType === item.type ? 'border-brand-500 bg-brand-50/60' : 'border-slate-200 hover:border-slate-300'
                  }`}
                  onClick={() => setGroupType(item.type)}
                >
                  <div className="font-semibold text-slate-900">{item.label}</div>
                  <div className="mt-1 text-sm text-slate-500">{item.description}</div>
                </button>
              ))}
            </div>
          )}

          {step === 'basic' && (
            <div className="space-y-4">
              <label className="block text-sm text-slate-600">
                群聊名称
                <input
                  className="input mt-2"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={`我的${getProductGroupType(groupType).label}`}
                />
              </label>
              <label className="block text-sm text-slate-600">
                描述（可选）
                <textarea
                  className="input mt-2 min-h-[80px]"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="这个群聊主要用来做什么？"
                />
              </label>
            </div>
          )}

          {step === 'members' && (
            <div>
              {pickableMembers.length === 0 ? (
                <div className="rounded-2xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                  还没有可用的 AI 成员。
                  {onOpenSettings ? (
                    <button type="button" className="ml-1 text-brand-600 hover:underline" onClick={onOpenSettings}>
                      去配置模型服务
                    </button>
                  ) : (
                    '请先在个人中心添加私有模型，或使用平台预设模型。'
                  )}
                </div>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto">
                  {pickableMembers.map((member) => {
                    const active = selectedMembers.includes(member.key);
                    return (
                      <button
                        key={member.key}
                        type="button"
                        className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left ${
                          active ? 'border-brand-500 bg-brand-50/60' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                        onClick={() => toggleMember(member.key)}
                      >
                        <div>
                          <div className="font-medium text-slate-900">{member.label}</div>
                          <div className="text-xs text-slate-500">{member.sub}</div>
                        </div>
                        {active && <span className="text-brand-600">✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {step === 'config' && groupType === 'ROLE' && (
            <div className="space-y-3">
              <div className="text-sm font-medium text-slate-700">发言方式</div>
              {aiSpeechModes.map((mode) => (
                <button
                  key={mode.value}
                  type="button"
                  className={`w-full rounded-xl border px-4 py-3 text-left ${
                    speechMode === mode.value ? 'border-brand-500 bg-brand-50/60' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                  onClick={() => setSpeechMode(mode.value)}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-900">{mode.label}</span>
                    {speechMode === mode.value && <span className="text-brand-600">✓</span>}
                  </div>
                  <div className="mt-1 text-sm text-slate-500">{mode.description}</div>
                </button>
              ))}
            </div>
          )}

          {step === 'config' && groupType === 'EXPERT' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {expertWorkflowTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className={`rounded-xl border px-4 py-3 text-left ${
                    workflowId === tpl.id ? 'border-brand-500 bg-brand-50/60' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                  onClick={() => setWorkflowId(tpl.id)}
                >
                  <div className="font-medium text-slate-900">{tpl.label}</div>
                  <div className="mt-1 text-sm text-slate-500">{tpl.description}</div>
                </button>
              ))}
            </div>
          )}

          {error && <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 px-6 py-4">
          <button
            type="button"
            className="btn-secondary"
            disabled={stepIndex === 0 || submitting}
            onClick={() => setStep(steps[stepIndex - 1])}
          >
            上一步
          </button>
          {step === 'config' ? (
            <button type="button" className="btn-primary" disabled={submitting} onClick={handleCreate}>
              {submitting ? '创建中...' : '创建群聊'}
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              onClick={() => setStep(steps[stepIndex + 1])}
            >
              下一步
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

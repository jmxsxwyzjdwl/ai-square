'use client';

import { useEffect, useMemo, useState } from 'react';
import Select from '@/components/Select';
import { AiRoleApi, CatalogApi, RoomApi } from '@/lib/api';
import { confirm } from '@/lib/feedback';
import {
  aiSpeechModes,
  expertWorkflowTemplates,
  getExpertWorkflowTemplate,
  getProductGroupType,
  getSpeechModeLabel,
  speechModeFromApi,
  speechModeToApi,
  type AISpeechMode,
} from '@/lib/group-product';
import type { AiRole, PlatformModelPublic, RoomDetail } from '@/lib/types';

interface RoomSettingsModalProps {
  open: boolean;
  room: RoomDetail | null;
  onClose: () => void;
  onUpdated: () => void;
  onDeleted?: () => void;
}

export default function RoomSettingsModal({ open, room, onClose, onUpdated, onDeleted }: RoomSettingsModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [speechMode, setSpeechMode] = useState<AISpeechMode>('smart');
  const [workflowId, setWorkflowId] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [memberPrompts, setMemberPrompts] = useState<Record<string, string>>({});
  const [aiRoles, setAiRoles] = useState<AiRole[]>([]);
  const [platformModels, setPlatformModels] = useState<PlatformModelPublic[]>([]);
  const [addMemberKey, setAddMemberKey] = useState('');
  const [memberAction, setMemberAction] = useState(false);
  const [directorMemberId, setDirectorMemberId] = useState('');

  useEffect(() => {
    if (!open || !room) return;
    setName(room.name);
    setDescription(room.description ?? '');
    setSpeechMode(speechModeFromApi(room.speechMode));
    setWorkflowId(room.workflowTemplateId ?? expertWorkflowTemplates[0].id);
    setError('');
    const prompts: Record<string, string> = {};
    for (const m of room.members) {
      if (m.memberType !== 'USER') {
        prompts[m.id] = m.systemPrompt ?? '';
      }
    }
    setMemberPrompts(prompts);
    setAddMemberKey('');
    setDirectorMemberId(room.directorMemberId ?? '');
    void Promise.all([AiRoleApi.list(), CatalogApi.platformModels()]).then(([roles, models]) => {
      setAiRoles(roles);
      setPlatformModels(models);
    });
  }, [open, room]);

  // 可添加的成员：不在当前房间中的 AI 角色 + 平台模型
  const availableToAdd = useMemo(() => {
    if (!room) return [];
    const existingIds = new Set(room.members.map((m) => `${m.memberType}:${m.memberId}`));
    return [
      ...aiRoles
        .filter((r) => r.enabled)
        .filter((r) => !existingIds.has(`AI_ROLE:${r.id}`))
        .map((r) => ({
          key: `AI_ROLE:${r.id}`,
          label: `${r.avatar} ${r.name}`,
          sub: `${r.providerName} · ${r.modelId}`,
        })),
      ...platformModels
        .filter((m) => !existingIds.has(`PLATFORM_AI:${m.id}`))
        .map((m) => ({
          key: `PLATFORM_AI:${m.id}`,
          label: m.displayName,
          sub: `平台 · ${m.tier === 'ADVANCED' ? '高级' : '普通'}`,
        })),
    ];
  }, [room, aiRoles, platformModels]);

  async function handleAddMember() {
    if (!room || !addMemberKey) return;
    setMemberAction(true);
    setError('');
    try {
      const [memberType, memberId] = addMemberKey.split(':') as ['PLATFORM_AI' | 'AI_ROLE', string];
      await RoomApi.addMember(room.id, memberType, memberId);
      setAddMemberKey('');
      await onUpdated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setMemberAction(false);
    }
  }

  async function handleRemoveMember(memberId: string, displayName: string) {
    if (!room) return;
    if (
      !(await confirm({
        title: '移除成员',
        content: `确认将「${displayName}」移出本群聊？`,
        okText: '移除',
        danger: true,
      }))
    )
      return;
    setMemberAction(true);
    setError('');
    try {
      await RoomApi.removeMember(room.id, memberId);
      await onUpdated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setMemberAction(false);
    }
  }

  async function handleDelete() {
    if (!room) return;
    if (
      !(await confirm({
        title: '删除群聊',
        content: `确认删除群聊「${room.name}」？聊天记录将不可恢复。`,
        okText: '删除',
        danger: true,
      }))
    )
      return;
    setDeleting(true);
    setError('');
    try {
      await RoomApi.remove(room.id);
      onDeleted?.();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  async function handleSave() {
    if (!room) return;
    setSaving(true);
    setError('');
    try {
      await RoomApi.update(room.id, {
        name: name.trim(),
        description: description.trim(),
        ...(room.groupType === 'ROLE' ? { speechMode: speechModeToApi(speechMode) } : {}),
        ...(room.groupType === 'EXPERT' ? { workflowTemplateId: workflowId } : {}),
        directorMemberId: directorMemberId || null,
      });

      // 保存群聊级成员系统提示词（仅提交有变更的成员）
      const aiMembers = room.members.filter((m) => m.memberType !== 'USER');
      await Promise.all(
        aiMembers.map((m) => {
          const newVal = memberPrompts[m.id] ?? '';
          const oldVal = m.systemPrompt ?? '';
          if (newVal.trim() === oldVal.trim()) return null;
          return RoomApi.updateMember(room.id, m.id, { systemPrompt: newVal });
        }),
      );

      onUpdated();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!open || !room) return null;

  const typeMeta = getProductGroupType(room.groupType);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="card flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">群聊设置</h2>
            <p className="text-sm text-slate-500">
              {typeMeta.label} · 当前发言：{getSpeechModeLabel(room.speechMode)}
            </p>
          </div>
          <button type="button" className="text-slate-400 hover:text-slate-600" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-5">
          <label className="block text-sm text-slate-600">
            名称
            <input className="input mt-2" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block text-sm text-slate-600">
            描述
            <textarea className="input mt-2 min-h-[72px]" value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>

          {room.groupType === 'ROLE' && (
            <div className="space-y-2">
              <div className="text-sm font-medium text-slate-700">发言方式</div>
              {aiSpeechModes.map((mode) => (
                <button
                  key={mode.value}
                  type="button"
                  className={`w-full rounded-xl border px-4 py-3 text-left ${
                    speechMode === mode.value ? 'border-brand-500 bg-brand-50/60' : 'border-slate-200'
                  }`}
                  onClick={() => setSpeechMode(mode.value)}
                >
                  <div className="font-medium text-slate-900">{mode.label}</div>
                  <div className="text-sm text-slate-500">{mode.description}</div>
                </button>
              ))}
            </div>
          )}

          {room.groupType === 'EXPERT' && (
            <div>
              <div className="mb-2 text-sm font-medium text-slate-700">协作模板</div>
              <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
                当前：{getExpertWorkflowTemplate(room.workflowTemplateId)?.label ?? '专家会诊'}
              </div>
              <Select
                className="mt-3"
                value={workflowId}
                onChange={(v) => setWorkflowId(v)}
                options={expertWorkflowTemplates.map((tpl) => ({ value: tpl.id, label: tpl.label }))}
                placeholder="选择协作模板"
              />
            </div>
          )}

          {/* 导演模式 */}
          {room.members.filter((m) => m.memberType !== 'USER').length > 0 && (
            <div className="space-y-2">
              <div className="text-sm font-medium text-slate-700">导演模式（裁判）</div>
              <p className="text-xs text-slate-400">开启后，用户消息先由裁判回复，再根据裁判回复中 @提及的成员名自动触发对应 AI 行动。</p>
              <Select
                className="mt-1"
                value={directorMemberId}
                onChange={setDirectorMemberId}
                options={[
                  { value: '', label: '关闭导演模式' },
                  ...room.members
                    .filter((m) => m.memberType !== 'USER')
                    .map((m) => ({
                      value: m.id,
                      label: `${m.iconUrl && !m.iconUrl.startsWith('http') ? m.iconUrl + ' ' : ''}${m.displayName}`,
                    })),
                ]}
                placeholder="选择裁判成员"
              />
            </div>
          )}

          {/* 成员管理 */}
          <div className="space-y-3">
            <div className="text-sm font-medium text-slate-700">群聊成员</div>

            {/* 添加成员 */}
            {availableToAdd.length > 0 && (
              <div className="flex items-center gap-2">
                <Select
                  className="flex-1"
                  value={addMemberKey}
                  onChange={setAddMemberKey}
                  options={availableToAdd.map((m) => ({ value: m.key, label: `${m.label}（${m.sub}）` }))}
                  placeholder="选择 AI 角色或平台模型添加..."
                />
                <button
                  type="button"
                  className="btn-secondary shrink-0"
                  disabled={!addMemberKey || memberAction}
                  onClick={handleAddMember}
                >
                  {memberAction ? '...' : '添加'}
                </button>
              </div>
            )}

            {/* 成员列表（含群聊级系统提示词） */}
            {room.members.filter((m) => m.memberType !== 'USER').length > 0 ? (
              <>
                <p className="text-xs text-slate-400">留空则仅使用角色全局人设；填写后在本群聊中叠加到角色全局提示词之后。</p>
                {room.members
                  .filter((m) => m.memberType !== 'USER')
                  .map((m) => (
                    <div key={m.id} className="rounded-xl border border-slate-200 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                          {m.iconUrl && !m.iconUrl.startsWith('http') ? (
                            <span>{m.iconUrl}</span>
                          ) : null}
                          {m.displayName}
                          <span className="text-xs font-normal text-slate-400">
                            {m.memberType === 'AI_ROLE' ? '角色' : m.memberType === 'PLATFORM_AI' ? '平台' : '私有'}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="shrink-0 rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-red-50 hover:text-red-500 disabled:opacity-50"
                          disabled={memberAction}
                          onClick={() => handleRemoveMember(m.id, m.displayName)}
                        >
                          移除
                        </button>
                      </div>
                      <textarea
                        className="input min-h-[72px] text-sm"
                        placeholder={`在本群聊中给 ${m.displayName} 的额外身份指示...`}
                        value={memberPrompts[m.id] ?? ''}
                        onChange={(e) =>
                          setMemberPrompts((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                      />
                    </div>
                  ))}
              </>
            ) : (
              <div className="rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-400">
                还没有 AI 成员，请从上方添加
              </div>
            )}
          </div>

          {error && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-6 py-4">
          <button
            type="button"
            className="text-sm text-red-500 hover:text-red-600 disabled:opacity-50"
            disabled={deleting || saving}
            onClick={handleDelete}
          >
            {deleting ? '删除中...' : '删除群聊'}
          </button>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={onClose}>
              取消
            </button>
            <button type="button" className="btn-primary" disabled={saving || deleting} onClick={handleSave}>
              {saving ? '保存中...' : '保存'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

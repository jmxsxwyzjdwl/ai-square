'use client';

import { useEffect, useState } from 'react';
import { RoomApi } from '@/lib/api';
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
import type { RoomDetail } from '@/lib/types';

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

  useEffect(() => {
    if (!open || !room) return;
    setName(room.name);
    setDescription(room.description ?? '');
    setSpeechMode(speechModeFromApi(room.speechMode));
    setWorkflowId(room.workflowTemplateId ?? expertWorkflowTemplates[0].id);
    setError('');
  }, [open, room]);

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
      });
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
      <div className="card w-full max-w-lg overflow-hidden">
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

        <div className="space-y-4 px-6 py-5">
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
              <select
                className="input mt-3"
                value={workflowId}
                onChange={(e) => setWorkflowId(e.target.value)}
              >
                {expertWorkflowTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.label}
                  </option>
                ))}
              </select>
            </div>
          )}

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

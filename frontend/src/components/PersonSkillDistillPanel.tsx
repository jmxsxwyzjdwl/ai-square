'use client';

import { useCallback, useEffect, useState } from 'react';
import { AiRoleApi, PersonSkillApi } from '@/lib/api';
import type { PersonSkillDetail, PersonSkillPreview } from '@/lib/types';

interface PersonSkillDistillPanelProps {
  roleId: string | null;
  providerId: string;
  modelId: string;
  personSkillId: string | null;
  personSkillPreview: PersonSkillPreview | null;
  onBound: (skillId: string | null, preview: PersonSkillPreview | null) => void;
  onDistillingChange?: (distilling: boolean) => void;
}

export default function PersonSkillDistillPanel({
  roleId,
  providerId,
  modelId,
  personSkillId,
  personSkillPreview,
  onBound,
  onDistillingChange,
}: PersonSkillDistillPanelProps) {
  const [expanded, setExpanded] = useState(!!personSkillId);
  const [skills, setSkills] = useState<PersonSkillPreview[]>([]);
  const [subjectName, setSubjectName] = useState('');
  const [selectedSkillId, setSelectedSkillId] = useState<string>('__new__');
  const [distilling, setDistilling] = useState(false);
  const [jobProgress, setJobProgress] = useState(0);
  const [jobStatus, setJobStatus] = useState<string | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<PersonSkillDetail | null>(null);
  const [notice, setNotice] = useState('');

  const preview = personSkillPreview;

  const reloadSkills = useCallback(async () => {
    try {
      setSkills(await PersonSkillApi.list());
    } catch {
      // 列表加载失败不阻塞主流程
    }
  }, []);

  useEffect(() => {
    if (expanded && roleId) void reloadSkills();
  }, [expanded, roleId, reloadSkills]);

  useEffect(() => {
    if (personSkillId) {
      setSelectedSkillId(personSkillId);
      setExpanded(true);
    }
  }, [personSkillId]);

  useEffect(() => {
    onDistillingChange?.(distilling);
  }, [distilling, onDistillingChange]);

  useEffect(() => {
    return () => onDistillingChange?.(false);
  }, [onDistillingChange]);

  async function pollJob(jobId: string) {
    const poll = async (): Promise<boolean> => {
      const job = await PersonSkillApi.job(jobId);
      setJobProgress(job.progress);
      setJobStatus(job.status);
      if (job.status === 'DONE' && job.personSkillId) {
        const skillDetail = await PersonSkillApi.detail(job.personSkillId);
        const skillPreview: PersonSkillPreview = {
          id: skillDetail.id,
          subjectName: skillDetail.subjectName,
          title: skillDetail.title,
          summarySnippet: skillDetail.summaryContent.slice(0, 120),
          sectionTitles: skillDetail.sections.map((s) => s.title),
          distilledAt: skillDetail.distilledAt,
        };
        if (roleId) {
          await AiRoleApi.bindPersonSkill(roleId, job.personSkillId);
        }
        onBound(job.personSkillId, skillPreview);
        setSelectedSkillId(job.personSkillId);
        await reloadSkills();
        return true;
      }
      if (job.status === 'FAILED') {
        setJobError(job.errorMessage ?? '蒸馏失败');
        return true;
      }
      return false;
    };

    if (await poll()) return;
    const timer = setInterval(async () => {
      if (await poll()) clearInterval(timer);
    }, 2000);
  }

  async function handleDistill() {
    setNotice('');
    setJobError(null);
    const name = subjectName.trim();
    if (!name) {
      setNotice('请输入要蒸馏的人物名称');
      return;
    }
    if (!roleId) {
      setNotice('请先保存角色后再开始蒸馏');
      return;
    }
    if (!providerId || !modelId) {
      setNotice('请先选择模型供应商和具体模型');
      return;
    }

    setDistilling(true);
    setJobProgress(0);
    setJobStatus('PENDING');
    try {
      const res = await PersonSkillApi.distill({
        subjectName: name,
        targetRoleId: roleId,
        providerId,
        modelId,
        options: { locale: 'zh-CN', depth: 'standard' },
      });
      await pollJob(res.jobId);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : '蒸馏请求失败');
    } finally {
      setDistilling(false);
    }
  }

  async function handleBindExisting(skillId: string) {
    if (!roleId) {
      setNotice('请先保存角色后再绑定 Skill');
      return;
    }
    setNotice('');
    try {
      const role = await AiRoleApi.bindPersonSkill(roleId, skillId === '__new__' ? null : skillId);
      onBound(role.personSkillId ?? null, role.personSkillPreview ?? null);
      setSelectedSkillId(skillId);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '绑定失败');
    }
  }

  async function handleUnbind() {
    if (!roleId) return;
    setNotice('');
    try {
      await AiRoleApi.bindPersonSkill(roleId, null);
      onBound(null, null);
      setSelectedSkillId('__new__');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '解绑失败');
    }
  }

  async function handleViewDetail() {
    const id = personSkillId ?? (selectedSkillId !== '__new__' ? selectedSkillId : null);
    if (!id) return;
    try {
      setDetail(await PersonSkillApi.detail(id));
      setDetailOpen(true);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : '加载 Skill 详情失败');
    }
  }

  const canUseSkill = !!roleId;

  const statusLabel =
    jobStatus === 'PENDING'
      ? '排队中…'
      : jobStatus === 'RUNNING'
        ? `蒸馏中 ${jobProgress}%`
        : jobStatus === 'DONE'
          ? '蒸馏完成'
          : jobStatus === 'FAILED'
            ? '蒸馏失败'
            : null;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/50">
      <button
        type="button"
        className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-slate-700"
        onClick={() => setExpanded((v) => !v)}
      >
        <span>高级 · 名人蒸馏</span>
        <span className="text-slate-400">{expanded ? '▾' : '▸'}</span>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-slate-200 px-4 py-4">
          <p className="text-xs text-slate-500">
            通过 huashu-nvwa 管线蒸馏人物 Skill，聊天时自动注入摘要与相关细节段。AI 扮演，非本人发言。
          </p>

          {!canUseSkill ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
              请先保存角色，再进行蒸馏或绑定。
            </p>
          ) : (
            <>
          {preview && (
            <div className="rounded-lg border border-brand-200 bg-white p-3">
              <div className="text-sm font-medium text-slate-900">
                已绑定 · {preview.subjectName}
              </div>
              <p className="mt-1 text-xs text-slate-600">{preview.summarySnippet}…</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {preview.sectionTitles.map((t) => (
                  <span key={t} className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                    {t}
                  </span>
                ))}
              </div>
            </div>
          )}

          <label className="block text-sm text-slate-600">
            选择已有 Skill
            <select
              className="input mt-1.5"
              value={selectedSkillId}
              onChange={(e) => {
                const v = e.target.value;
                setSelectedSkillId(v);
                if (v !== '__new__') void handleBindExisting(v);
              }}
            >
              <option value="__new__">新建蒸馏</option>
              {skills.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.subjectName}（{new Date(s.distilledAt).toLocaleDateString()}）
                </option>
              ))}
            </select>
          </label>

          {selectedSkillId === '__new__' && (
            <label className="block text-sm text-slate-600">
              蒸馏人物名称
              <input
                className="input mt-1.5"
                placeholder="如：鲁迅、爱因斯坦"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                disabled={distilling}
              />
            </label>
          )}

          {selectedSkillId === '__new__' && (
            <button
              type="button"
              className="btn-primary w-full"
              onClick={() => void handleDistill()}
              disabled={distilling || !providerId || !modelId}
            >
              {distilling ? '蒸馏进行中…' : '开始蒸馏'}
            </button>
          )}

          {(distilling || statusLabel) && (
            <div className="space-y-2">
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-brand-500 transition-all duration-300"
                  style={{ width: `${jobProgress}%` }}
                />
              </div>
              {statusLabel && <p className="text-xs text-slate-600">{statusLabel}</p>}
            </div>
          )}

          {jobError && <p className="text-xs text-red-600">{jobError}</p>}
          {notice && <p className="text-xs text-amber-700">{notice}</p>}

          <div className="flex flex-wrap gap-2">
            {(personSkillId || preview) && (
              <>
                <button type="button" className="btn-secondary text-sm" onClick={() => void handleViewDetail()}>
                  查看完整 Skill
                </button>
                <button
                  type="button"
                  className="btn-secondary text-sm"
                  onClick={() => {
                    setSubjectName(preview?.subjectName ?? '');
                    setSelectedSkillId('__new__');
                    setJobError(null);
                    setJobStatus(null);
                  }}
                  disabled={!canUseSkill}
                >
                  重新蒸馏
                </button>
                <button type="button" className="text-sm text-red-500 hover:underline" onClick={() => void handleUnbind()}>
                  解绑 Skill
                </button>
              </>
            )}
          </div>
            </>
          )}
        </div>
      )}

      {detailOpen && detail && (
        <>
          <div className="fixed inset-0 z-[70] bg-black/40" onClick={() => setDetailOpen(false)} />
          <div className="fixed inset-x-4 top-[10vh] z-[71] mx-auto max-h-[80vh] max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold">{detail.subjectName} · Person Skill</h3>
              <button type="button" className="text-slate-400 hover:text-slate-600" onClick={() => setDetailOpen(false)}>
                ✕
              </button>
            </div>
            <div className="space-y-4 text-sm">
              <section>
                <h4 className="mb-1 font-medium text-slate-800">核心摘要</h4>
                <p className="whitespace-pre-wrap text-slate-600">{detail.summaryContent}</p>
              </section>
              {detail.sections.map((s) => (
                <section key={s.id}>
                  <h4 className="mb-1 font-medium text-slate-800">{s.title}</h4>
                  <p className="whitespace-pre-wrap text-slate-600">{s.content}</p>
                </section>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

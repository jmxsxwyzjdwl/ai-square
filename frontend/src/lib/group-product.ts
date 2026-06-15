export type GroupType = 'ROLE' | 'EXPERT';
export type SpeechMode = 'SMART' | 'ROUND_ROBIN' | 'ALL';
export type AISpeechMode = 'smart' | 'round_robin' | 'all';

export interface ProductGroupType {
  type: GroupType;
  label: string;
  shortLabel: string;
  description: string;
}

export interface AISpeechModeOption {
  value: AISpeechMode;
  label: string;
  description: string;
}

export interface ExpertWorkflowTemplate {
  id: 'expert_consult' | 'proposal' | 'decision_review' | 'relay_edit' | 'auto_delegate';
  label: string;
  description: string;
  coordinatorPrompt: string;
  defaultSpeechMode: SpeechMode;
}

export const productGroupTypes: ProductGroupType[] = [
  {
    type: 'ROLE',
    label: '角色群',
    shortLabel: '角色',
    description: '邀请不同角色和模型一起聊天、脑暴、做观点碰撞。',
  },
  {
    type: 'EXPERT',
    label: '专家群',
    shortLabel: '专家',
    description: '邀请具备职责分工的专家群友协作，产出方案、评审和结论。',
  },
];

export const aiSpeechModes: AISpeechModeOption[] = [
  {
    value: 'smart',
    label: '智能点名',
    description: '根据消息内容选择最相关的角色发言，适合日常聊天。',
  },
  {
    value: 'round_robin',
    label: '轮流发言',
    description: '群友按顺序接力回复，前一位答完后下一位继续，适合深度讨论。',
  },
  {
    value: 'all',
    label: '全员圆桌',
    description: '每轮所有角色并行回答同一问题，适合脑暴和多模型观点对比。',
  },
];

export const expertWorkflowTemplates: ExpertWorkflowTemplate[] = [
  {
    id: 'expert_consult',
    label: '专家会诊',
    description: '多位专家群友独立分析同一问题，再形成综合意见。',
    coordinatorPrompt:
      '请组织专家群友围绕用户问题分别给出判断、风险和建议，最后汇总成清晰结论。',
    defaultSpeechMode: 'ALL',
  },
  {
    id: 'proposal',
    label: '方案产出',
    description: '按调研、起草、审查、定稿的方式协作产出方案。',
    coordinatorPrompt: '请按调研、起草、审查、定稿的顺序协作产出可执行方案。',
    defaultSpeechMode: 'ALL',
  },
  {
    id: 'decision_review',
    label: '评审决策',
    description: '从多角色视角提出收益、风险、约束和最终建议。',
    coordinatorPrompt:
      '请让不同专家群友先提出独立意见，再互相指出风险，最后给出可执行建议。',
    defaultSpeechMode: 'ALL',
  },
  {
    id: 'relay_edit',
    label: '接力修改',
    description: '一个专家起草，一个专家审核，一个专家修订。',
    coordinatorPrompt: '请按起草、审核、修订的顺序接力完善输出。',
    defaultSpeechMode: 'ROUND_ROBIN',
  },
  {
    id: 'auto_delegate',
    label: '自动处理',
    description: '由协调者多轮分派任务，适合目标明确但步骤未定的问题。',
    coordinatorPrompt:
      '请作为群内协调者，根据用户目标分派下一位专家群友处理，并在任务完成时给出总结。',
    defaultSpeechMode: 'SMART',
  },
];

export function getProductGroupType(type: GroupType): ProductGroupType {
  return productGroupTypes.find((item) => item.type === type) ?? productGroupTypes[0];
}

export function speechModeToApi(mode: AISpeechMode): SpeechMode {
  if (mode === 'round_robin') return 'ROUND_ROBIN';
  if (mode === 'all') return 'ALL';
  return 'SMART';
}

export function speechModeFromApi(mode: SpeechMode): AISpeechMode {
  if (mode === 'ROUND_ROBIN') return 'round_robin';
  if (mode === 'ALL') return 'all';
  return 'smart';
}

export function getSpeechModeLabel(mode: SpeechMode | AISpeechMode): string {
  const apiMode = typeof mode === 'string' && mode.includes('_') ? mode : speechModeToApi(mode as AISpeechMode);
  const uiMode = speechModeFromApi(apiMode as SpeechMode);
  return aiSpeechModes.find((m) => m.value === uiMode)?.label ?? '智能点名';
}

export function getExpertWorkflowTemplate(id: string | null | undefined): ExpertWorkflowTemplate | null {
  if (!id) return null;
  return expertWorkflowTemplates.find((t) => t.id === id) ?? null;
}

export type AppSettingsSection = 'general' | 'providers' | 'roles';

export function groupTypeToSettingsSection(type: GroupType): AppSettingsSection {
  return type === 'ROLE' ? 'roles' : 'providers';
}

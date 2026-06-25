// 与后端接口对齐的共享类型

export interface MeInfo {
  id: string;
  email: string;
  nickname: string | null;
  role: 'USER' | 'ADMIN';
  quota: {
    normalRemaining: number;
    advancedRemaining: number;
    resetAt: string;
  } | null;
  plan: {
    code: string;
    name: string;
    billingCycle: 'MONTHLY' | 'YEARLY' | null;
    expiresAt: string | null;
  };
}

export interface Plan {
  id: string;
  code: string;
  name: string;
  monthlyPriceCents: number;
  yearlyPriceCents: number;
  yearlyDiscountPct: number;
  normalQuota: number;
  advancedQuota: number;
}

export interface PlatformModelPublic {
  id: string;
  displayName: string;
  tier: 'NORMAL' | 'ADVANCED';
  iconUrl: string | null;
  provider: string;
}

export interface PrivateModel {
  id: string;
  nickname: string;
  baseUrl: string;
  modelId: string;
  maskedKey: string;
  enabled: boolean;
  createdAt: string;
}

export interface ModelProvider {
  id: string;
  vendorName: string;
  apiBaseUrl: string;
  modelIds: string[];
  maskedKey: string;
  description: string;
  enabled: boolean;
  temperature: number | null;
  topP: number | null;
  topK: number | null;
  maxTokens: number | null;
  frequencyPenalty: number | null;
  presencePenalty: number | null;
  customParams: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface PersonSkillPreview {
  id: string;
  subjectName: string;
  title: string;
  summarySnippet: string;
  sectionTitles: string[];
  distilledAt: string;
}

export interface PersonSkillDetail extends PersonSkillPreview {
  summaryContent: string;
  sections: { id: string; title: string; content: string }[];
  fullContent?: string;
  metaJson: Record<string, unknown>;
  boundRoleCount?: number;
}

export interface DistillJobView {
  id: string;
  status: 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED';
  progress: number;
  subjectName: string;
  personSkillId: string | null;
  targetRoleId?: string | null;
  errorMessage: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  createdAt?: string;
}

export interface AiRole {
  id: string;
  name: string;
  avatar: string;
  description: string;
  providerId: string;
  providerName: string;
  modelId: string;
  systemPrompt: string;
  enabled: boolean;
  personSkillId?: string | null;
  personSkillPreview?: PersonSkillPreview | null;
  createdAt: string;
  updatedAt: string;
}

export interface Room {
  id: string;
  name: string;
  description: string;
  groupType: 'ROLE' | 'EXPERT';
  speechMode: 'SMART' | 'ROUND_ROBIN' | 'ALL';
  workflowTemplateId: string | null;
  directorMemberId: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: { members: number };
}

export type MemberType = 'USER' | 'PLATFORM_AI' | 'PRIVATE_AI' | 'AI_ROLE';

export interface RoomMember {
  id: string;
  roomId: string;
  memberType: MemberType;
  memberId: string;
  displayName: string;
  tier: 'NORMAL' | 'ADVANCED' | null;
  enabled: boolean;
  iconUrl: string | null;
  systemPrompt?: string | null;
}

export interface RoomDetail extends Room {
  members: RoomMember[];
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderType: MemberType;
  senderId: string;
  senderName: string;
  content: string;
  createdAt: string;
  /** 流式输出中（参考 botgroup AgentChatUI） */
  isStreaming?: boolean;
  /** 轮流发言排队中 */
  isQueued?: boolean;
  /** 深度思考流式内容 */
  thinking?: string;
  isError?: boolean;
  errorMsg?: string;
  isCancelled?: boolean;
}

/** @deprecated 流式状态已合并进 ChatMessage */
export interface StreamingBubble {
  memberId: string;
  name: string;
  text: string;
  thinking: string;
  status: 'queued' | 'streaming' | 'error' | 'cancelled';
  errorMsg?: string;
}

// ===== 管理后台 =====

export interface AdminPlatformModel {
  id: string;
  displayName: string;
  modelKey: string;
  provider: 'OPENAI_COMPATIBLE' | 'ANTHROPIC' | 'CUSTOM_TEMPLATE';
  tier: 'NORMAL' | 'ADVANCED';
  apiBaseUrl: string;
  maskedKey: string;
  headersTemplate: Record<string, string> | null;
  bodyTemplate: Record<string, unknown> | null;
  iconUrl: string | null;
  sortWeight: number;
  enabled: boolean;
  createdAt: string;
}

export interface AdminUser {
  id: string;
  email: string;
  nickname: string | null;
  role: 'USER' | 'ADMIN';
  createdAt: string;
  quota: { normalRemaining: number; advancedRemaining: number; resetAt: string } | null;
  currentPlan: { code: string; name: string };
  planExpiresAt: string | null;
}

export interface UsageLog {
  id: string;
  userId: string;
  requestId: string;
  modelType: MemberType;
  modelName: string;
  tier: 'NORMAL' | 'ADVANCED' | null;
  success: boolean;
  deducted: boolean;
  errorMsg: string | null;
  createdAt: string;
  user?: { email: string; nickname: string | null };
}

export interface Paged<T> {
  total: number;
  page: number;
  pageSize: number;
  items: T[];
}

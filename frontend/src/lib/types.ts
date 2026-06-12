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

export interface Room {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  _count?: { members: number };
}

export type MemberType = 'USER' | 'PLATFORM_AI' | 'PRIVATE_AI';

export interface RoomMember {
  id: string;
  roomId: string;
  memberType: MemberType;
  memberId: string;
  displayName: string;
  tier: 'NORMAL' | 'ADVANCED' | null;
  enabled: boolean;
  iconUrl: string | null;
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
}

/** 正在流式输出中的 AI 气泡 */
export interface StreamingBubble {
  memberId: string;
  name: string;
  text: string;
  status: 'streaming' | 'error' | 'cancelled';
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

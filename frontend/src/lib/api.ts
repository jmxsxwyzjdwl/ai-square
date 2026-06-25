import type {
  AdminPlatformModel,
  AdminUser,
  ChatMessage,
  MeInfo,
  Paged,
  Plan,
  PlatformModelPublic,
  PrivateModel,
  ModelProvider,
  AiRole,
  DistillJobView,
  PersonSkillDetail,
  PersonSkillPreview,
  Room,
  RoomDetail,
  UsageLog,
} from './types';

type ApiResponse<T> = { code: number; message: string; data: T };

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('accessToken');
}

export function setTokens(accessToken: string, refreshToken: string) {
  localStorage.setItem('accessToken', accessToken);
  localStorage.setItem('refreshToken', refreshToken);
}

export function clearTokens() {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
}

/** 并发 401 时只发起一次 refresh，其余请求等待同一个 Promise */
let refreshing: Promise<boolean> | null = null;

async function tryRefreshToken(): Promise<boolean> {
  const refreshToken =
    typeof window === 'undefined' ? null : localStorage.getItem('refreshToken');
  if (!refreshToken) return false;

  refreshing ??= (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      const payload = (await res.json().catch(() => null)) as ApiResponse<{
        accessToken: string;
        refreshToken: string;
      }> | null;
      if (!res.ok || !payload || payload.code !== 0) return false;
      setTokens(payload.data.accessToken, payload.data.refreshToken);
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    refreshing = null;
  });

  return refreshing;
}

export async function api<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(path, { ...init, headers });

  // access token 过期：用 refresh token 静默续期后重试一次
  if (res.status === 401 && !retried && !path.startsWith('/api/auth/')) {
    if (await tryRefreshToken()) {
      return api<T>(path, init, true);
    }
    clearTokens();
  }

  const payload = (await res.json().catch(() => null)) as ApiResponse<T> | null;
  if (!res.ok || !payload || payload.code !== 0) {
    throw new Error(payload?.message ?? `请求失败：${res.status}`);
  }
  return payload.data;
}

export const AuthApi = {
  login: (email: string, password: string) =>
    api<{ accessToken: string; refreshToken: string; role: 'USER' | 'ADMIN' }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (email: string, password: string, nickname: string) =>
    api<{ accessToken: string; refreshToken: string; role: 'USER' | 'ADMIN' }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, nickname }),
    }),
  me: () => api<MeInfo>('/api/auth/me'),
};

export const CatalogApi = {
  plans: () => api<Plan[]>('/api/plans'),
  platformModels: () => api<PlatformModelPublic[]>('/api/platform-models'),
};

export const PrivateModelApi = {
  list: () => api<PrivateModel[]>('/api/private-models'),
  create: (body: {
    nickname: string;
    baseUrl: string;
    apiKey: string;
    modelId: string;
    enabled?: boolean;
  }) => api<PrivateModel>('/api/private-models', { method: 'POST', body: JSON.stringify(body) }),
  update: (id: string, body: Partial<{
    nickname: string;
    baseUrl: string;
    apiKey: string;
    modelId: string;
    enabled: boolean;
  }>) => api<PrivateModel>(`/api/private-models/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  remove: (id: string) => api<{ ok: true }>(`/api/private-models/${id}`, { method: 'DELETE' }),
};

export const ModelProviderApi = {
  list: () => api<ModelProvider[]>('/api/model-providers'),
  create: (body: {
    vendorName: string;
    apiBaseUrl: string;
    apiKey: string;
    modelIds: string[];
    description?: string;
    enabled?: boolean;
    temperature?: number;
    topP?: number;
    topK?: number;
    maxTokens?: number;
    frequencyPenalty?: number;
    presencePenalty?: number;
    customParams?: Record<string, unknown>;
  }) => api<ModelProvider>('/api/model-providers', { method: 'POST', body: JSON.stringify(body) }),
  update: (id: string, body: Partial<{
    vendorName: string;
    apiBaseUrl: string;
    apiKey: string;
    modelIds: string[];
    description?: string;
    enabled?: boolean;
    temperature?: number;
    topP?: number;
    topK?: number;
    maxTokens?: number;
    frequencyPenalty?: number;
    presencePenalty?: number;
    customParams?: Record<string, unknown>;
  }>) => api<ModelProvider>(`/api/model-providers/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  remove: (id: string) => api<{ ok: true }>(`/api/model-providers/${id}`, { method: 'DELETE' }),
  testConnection: (id: string, body: { apiBaseUrl: string; apiKey: string; modelId: string }) =>
    api<{ success: boolean; status: number; message: string }>(
      `/api/model-providers/${id}/test-connection`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
};

export const AiRoleApi = {
  list: () => api<AiRole[]>('/api/ai-roles'),
  create: (body: {
    name: string;
    avatar?: string;
    description?: string;
    providerId: string;
    modelId: string;
    systemPrompt?: string;
    enabled?: boolean;
  }) => api<AiRole>('/api/ai-roles', { method: 'POST', body: JSON.stringify(body) }),
  update: (id: string, body: Partial<{
    name: string;
    avatar: string;
    description: string;
    providerId: string;
    modelId: string;
    systemPrompt: string;
    enabled: boolean;
  }>) => api<AiRole>(`/api/ai-roles/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  remove: (id: string) => api<{ ok: true }>(`/api/ai-roles/${id}`, { method: 'DELETE' }),
  bindPersonSkill: (id: string, personSkillId: string | null) =>
    api<AiRole>(`/api/ai-roles/${id}/person-skill`, {
      method: 'PATCH',
      body: JSON.stringify({ personSkillId }),
    }),
};

export const PersonSkillApi = {
  list: () => api<PersonSkillPreview[]>('/api/person-skills'),
  detail: (id: string, includeFull?: boolean) =>
    api<PersonSkillDetail>(`/api/person-skills/${id}${includeFull ? '?includeFull=1' : ''}`),
  remove: (id: string) => api<{ ok: true }>(`/api/person-skills/${id}`, { method: 'DELETE' }),
  distill: (body: {
    subjectName: string;
    targetRoleId?: string;
    providerId?: string;
    modelId?: string;
    options?: { locale?: string; depth?: string };
  }) =>
    api<{ jobId: string; status: string; subjectName: string }>('/api/person-skills/distill', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  job: (jobId: string) => api<DistillJobView>(`/api/person-skills/jobs/${jobId}`),
};

export const RoomApi = {
  list: () => api<Room[]>('/api/rooms'),
  create: (body: {
    name: string;
    description?: string;
    groupType?: 'ROLE' | 'EXPERT';
    speechMode?: 'SMART' | 'ROUND_ROBIN' | 'ALL';
    workflowTemplateId?: string;
    members?: { memberType: 'PLATFORM_AI' | 'PRIVATE_AI' | 'AI_ROLE'; memberId: string }[];
  }) => api<Room>('/api/rooms', { method: 'POST', body: JSON.stringify(body) }),
  detail: (id: string) => api<RoomDetail>(`/api/rooms/${id}`),
  update: (
    id: string,
    body: Partial<{
      name: string;
      description: string;
      speechMode: 'SMART' | 'ROUND_ROBIN' | 'ALL';
      workflowTemplateId: string;
      directorMemberId: string | null;
    }>,
  ) => api<Room>(`/api/rooms/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  rename: (id: string, name: string) =>
    api<Room>(`/api/rooms/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  remove: (id: string) => api<{ ok: true }>(`/api/rooms/${id}`, { method: 'DELETE' }),
  addMember: (id: string, memberType: 'PLATFORM_AI' | 'PRIVATE_AI' | 'AI_ROLE', memberId: string) =>
    api(`/api/rooms/${id}/members`, { method: 'POST', body: JSON.stringify({ memberType, memberId }) }),
  removeMember: (roomId: string, memberRecordId: string) =>
    api<{ ok: true }>(`/api/rooms/${roomId}/members/${memberRecordId}`, { method: 'DELETE' }),
  updateMember: (roomId: string, memberRecordId: string, body: { systemPrompt?: string }) =>
    api(`/api/rooms/${roomId}/members/${memberRecordId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  messages: (id: string) => api<ChatMessage[]>(`/api/rooms/${id}/messages?limit=500`),
  clearMessages: (id: string) => api<{ ok: true; deleted: number }>(`/api/rooms/${id}/messages`, { method: 'DELETE' }),
  deleteMessage: (roomId: string, messageId: string) =>
    api<{ ok: true }>(`/api/rooms/${roomId}/messages/${messageId}`, { method: 'DELETE' }),
};

export const BillingApi = {
  checkout: (planCode: 'standard' | 'pro', cycle: 'MONTHLY' | 'YEARLY') =>
    api<{ mock: boolean; url?: string; message?: string }>('/api/billing/checkout', {
      method: 'POST',
      body: JSON.stringify({ planCode, cycle }),
    }),
};

export const AdminApi = {
  plans: () => api<Plan[]>('/api/admin/plans'),
  updatePlan: (id: string, body: Partial<Plan>) =>
    api<Plan>(`/api/admin/plans/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  models: () => api<AdminPlatformModel[]>('/api/admin/models'),
  createModel: (body: Record<string, unknown>) =>
    api<AdminPlatformModel>('/api/admin/models', { method: 'POST', body: JSON.stringify(body) }),
  updateModel: (id: string, body: Record<string, unknown>) =>
    api<AdminPlatformModel>(`/api/admin/models/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteModel: (id: string) => api<{ ok: true }>(`/api/admin/models/${id}`, { method: 'DELETE' }),
  users: () => api<Paged<AdminUser>>('/api/admin/users?pageSize=100'),
  usageLogs: () => api<Paged<UsageLog>>('/api/admin/usage-logs?pageSize=100'),
};

/**
 * SSE 聊天应直连后端：Next.js rewrite / fetch 代理会缓冲整段流，导致长时间无 UI 更新。
 * 开发环境默认直连 localhost:3001；生产可通过 NEXT_PUBLIC_BACKEND_URL 配置。
 */
export function chatStreamUrl(roomId: string): string {
  const configured = process.env.NEXT_PUBLIC_BACKEND_URL?.replace(/\/$/, '');
  if (configured) return `${configured}/api/rooms/${roomId}/chat`;
  if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
    return `http://localhost:3001/api/rooms/${roomId}/chat`;
  }
  return `/api/rooms/${roomId}/chat`;
}

export async function postChatStream(params: {
  roomId: string;
  content: string;
  mentions: string[];
  mentionAll: boolean;
  signal: AbortSignal;
  onEvent: (event: string, data: any) => void;
}) {
  const url = chatStreamUrl(params.roomId);
  const doFetch = () =>
    fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      },
      body: JSON.stringify({
        content: params.content,
        mentions: params.mentions,
        mentionAll: params.mentionAll,
      }),
      signal: params.signal,
    });

  let res = await doFetch();
  // access token 过期：静默续期后重试一次
  if (res.status === 401 && (await tryRefreshToken())) {
    res = await doFetch();
  }

  if (!res.ok || !res.body) {
    const payload = await res.json().catch(() => null);
    throw new Error(payload?.message ?? `聊天请求失败：${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchFrame = (frame: string) => {
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (dataLines.length === 0) return;
    params.onEvent(event, JSON.parse(dataLines.join('\n')));
  };

  // 参考 botgroup ChatUI：按 chunk 增量解析，尽快触发 onEvent
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let splitAt: number;
    while ((splitAt = buffer.indexOf('\n\n')) >= 0) {
      const frame = buffer.slice(0, splitAt);
      buffer = buffer.slice(splitAt + 2);
      if (frame.trim()) dispatchFrame(frame);
    }
  }
  if (buffer.trim()) dispatchFrame(buffer);
}

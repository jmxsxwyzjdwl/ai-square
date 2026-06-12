import type {
  AdminPlatformModel,
  AdminUser,
  ChatMessage,
  MeInfo,
  Paged,
  Plan,
  PlatformModelPublic,
  PrivateModel,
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

export const RoomApi = {
  list: () => api<Room[]>('/api/rooms'),
  create: (name: string) => api<Room>('/api/rooms', { method: 'POST', body: JSON.stringify({ name }) }),
  detail: (id: string) => api<RoomDetail>(`/api/rooms/${id}`),
  rename: (id: string, name: string) =>
    api<Room>(`/api/rooms/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  remove: (id: string) => api<{ ok: true }>(`/api/rooms/${id}`, { method: 'DELETE' }),
  addMember: (id: string, memberType: 'PLATFORM_AI' | 'PRIVATE_AI', memberId: string) =>
    api(`/api/rooms/${id}/members`, { method: 'POST', body: JSON.stringify({ memberType, memberId }) }),
  removeMember: (roomId: string, memberRecordId: string) =>
    api<{ ok: true }>(`/api/rooms/${roomId}/members/${memberRecordId}`, { method: 'DELETE' }),
  messages: (id: string) => api<ChatMessage[]>(`/api/rooms/${id}/messages?limit=500`),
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

export async function postChatStream(params: {
  roomId: string;
  content: string;
  mentions: string[];
  mentionAll: boolean;
  signal: AbortSignal;
  onEvent: (event: string, data: any) => void;
}) {
  const doFetch = () =>
    fetch(`/api/rooms/${params.roomId}/chat`, {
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

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let splitAt: number;
    while ((splitAt = buffer.indexOf('\n\n')) >= 0) {
      const frame = buffer.slice(0, splitAt);
      buffer = buffer.slice(splitAt + 2);
      const event = frame.match(/^event:\s*(.+)$/m)?.[1]?.trim() ?? 'message';
      const dataRaw = frame.match(/^data:\s*(.+)$/m)?.[1]?.trim() ?? '{}';
      params.onEvent(event, JSON.parse(dataRaw));
    }
  }
}

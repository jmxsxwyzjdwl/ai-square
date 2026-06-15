import type { ChatMessage } from '@/lib/types';

/** 流式占位消息 id（与 botgroup AgentChatUI 的 agentMsgIds 映射类似） */
export function streamMessageId(memberId: string) {
  return `stream-${memberId}`;
}

export function upsertChatMessage(
  prev: ChatMessage[],
  message: ChatMessage,
  replaceId?: string | null,
): ChatMessage[] {
  if (prev.some((m) => m.id === message.id)) {
    return replaceId ? prev.filter((m) => m.id !== replaceId) : prev;
  }
  if (replaceId) {
    const index = prev.findIndex((m) => m.id === replaceId);
    if (index >= 0) {
      const next = [...prev];
      next[index] = message;
      return next;
    }
  }
  return [...prev, message];
}

export function patchStreamMessage(
  prev: ChatMessage[],
  memberId: string,
  patch: Partial<ChatMessage> | ((message: ChatMessage) => ChatMessage),
  fallback?: ChatMessage,
): ChatMessage[] {
  const streamId = streamMessageId(memberId);
  const index = prev.findIndex((m) => m.id === streamId);
  if (index < 0) {
    if (!fallback) return prev;
    const created =
      typeof patch === 'function' ? patch(fallback) : { ...fallback, ...patch };
    return [...prev, created];
  }
  return prev.map((message) => {
    if (message.id !== streamId) return message;
    return typeof patch === 'function' ? patch(message) : { ...message, ...patch };
  });
}

/** 流结束时清除残留的 streaming 标记（参考 botgroup AgentChatUI finally） */
export function clearStreamingFlags(prev: ChatMessage[]): ChatMessage[] {
  return prev.map((message) =>
    message.isStreaming ? { ...message, isStreaming: false, isQueued: false } : message,
  );
}

export function finalizeStreamMessage(
  prev: ChatMessage[],
  memberId: string,
  finalMessage: ChatMessage,
): ChatMessage[] {
  const streamId = streamMessageId(memberId);
  if (prev.some((m) => m.id === finalMessage.id)) {
    return prev.filter((m) => m.id !== streamId);
  }
  return prev.map((m) => (m.id === streamId ? finalMessage : m));
}

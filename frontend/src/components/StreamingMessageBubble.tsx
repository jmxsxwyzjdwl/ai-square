'use client';

import { useState } from 'react';
import MarkdownContent from '@/components/MarkdownContent';
import type { ChatMessage } from '@/lib/types';

/** 根据名字稳定生成渐变色对 */
const AVATAR_GRADIENTS = [
  'from-blue-400 to-blue-600',
  'from-violet-400 to-violet-600',
  'from-emerald-400 to-emerald-600',
  'from-orange-400 to-orange-600',
  'from-pink-400 to-pink-600',
  'from-cyan-400 to-cyan-600',
  'from-amber-400 to-amber-600',
  'from-indigo-400 to-indigo-600',
];

function getAvatarGradient(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function Avatar({ name, avatar, size = 'sm' }: { name: string; avatar?: string; size?: 'sm' | 'md' }) {
  const dim = size === 'md' ? 'h-9 w-9' : 'h-8 w-8';
  const text = size === 'md' ? 'text-sm' : 'text-xs';

  // 自定义图片头像
  if (avatar?.startsWith('http')) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatar}
        alt={name}
        className={`${dim} shrink-0 rounded-full object-cover shadow-sm`}
      />
    );
  }

  // emoji 或短文本头像
  if (avatar) {
    return (
      <div
        className={`flex ${dim} shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${getAvatarGradient(name)} text-base shadow-sm`}
      >
        {avatar}
      </div>
    );
  }

  // 默认：首字母 + 渐变色
  const initial = name.slice(0, 1).toUpperCase();
  return (
    <div
      className={`flex ${dim} shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${getAvatarGradient(name)} ${text} font-bold text-white shadow-sm`}
    >
      {initial}
    </div>
  );
}

function TypingCursor() {
  return <span className="typing-indicator ml-1 text-brand-500">▋</span>;
}

function StreamingStatus({ message }: { message: ChatMessage }) {
  if (message.isQueued) {
    return (
      <span className="ml-2 inline-flex items-center gap-1.5 text-[10px] font-medium text-slate-400">
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-slate-300" />
        等待发言…
      </span>
    );
  }
  if (message.isStreaming) {
    const label =
      message.thinking && !message.content
        ? '思考中…'
        : message.content
          ? '输出中…'
          : '正在输入…';
    return (
      <span className="ml-2 inline-flex items-center gap-1.5 text-[10px] font-medium text-brand-500">
        <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-brand-500" />
        {label}
      </span>
    );
  }
  return null;
}

export function ChatMessageBubble({
  message,
  avatar,
  onDelete,
}: {
  message: ChatMessage;
  avatar?: string;
  onDelete?: () => void;
}) {
  const mine = message.senderType === 'USER';
  const isLive =
    message.isQueued || message.isStreaming || !!message.thinking || message.isError || message.isCancelled;

  if (mine) {
    return (
      <div className="msg-enter group flex items-start justify-end gap-2.5">
        <div className="flex flex-col items-end">
          <div className="mb-1 mr-1 text-xs font-medium text-slate-400">我</div>
          <div className="relative max-w-[78%] rounded-2xl rounded-tr-md bg-gradient-to-br from-brand-500 to-brand-600 px-4 py-3 text-white shadow-md shadow-brand-500/15">
            {onDelete && (
              <button
                type="button"
                className="absolute -left-2 -top-2 hidden h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-xs text-slate-400 shadow-sm hover:border-red-200 hover:text-red-500 group-hover:flex"
                title="删除此消息"
                onClick={onDelete}
              >
                ×
              </button>
            )}
            <MarkdownContent content={message.content} variant="light" />
          </div>
        </div>
        <Avatar name="我" avatar={avatar} />
      </div>
    );
  }

  if (!isLive) {
    return (
      <div className="msg-enter group flex items-start gap-2.5">
        <Avatar name={message.senderName} avatar={avatar} />
        <div className="flex flex-col items-start">
          <div className="mb-1 ml-1 flex items-center text-xs font-medium text-slate-500">
            {message.senderName}
          </div>
          <div className="relative max-w-[78%] rounded-2xl rounded-tl-md border border-slate-100 bg-white px-4 py-3 text-slate-800 shadow-sm">
            {onDelete && (
              <button
                type="button"
                className="absolute -right-2 -top-2 hidden h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-xs text-slate-400 shadow-sm hover:border-red-200 hover:text-red-500 group-hover:flex"
                title="删除此消息"
                onClick={onDelete}
              >
                ×
              </button>
            )}
            <MarkdownContent content={message.content} variant="dark" />
          </div>
        </div>
      </div>
    );
  }

  return <LiveAiMessageBubble message={message} avatar={avatar} onDelete={onDelete} />;
}

function LiveAiMessageBubble({
  message,
  avatar,
  onDelete,
}: {
  message: ChatMessage;
  avatar?: string;
  onDelete?: () => void;
}) {
  const [thinkingOpen, setThinkingOpen] = useState(true);
  const hasThinking = (message.thinking?.length ?? 0) > 0;
  const hasContent = message.content.length > 0;
  const isStreaming = !!message.isStreaming;

  if (message.isError) {
    return (
      <div className="msg-enter group flex items-start gap-2.5">
        <Avatar name={message.senderName} avatar={avatar} />
        <AiShell name={message.senderName} status={<StreamingStatus message={message} />} onDelete={onDelete}>
          <p className="text-sm text-red-600">{message.errorMsg ?? '调用失败'}</p>
        </AiShell>
      </div>
    );
  }

  return (
    <div className="msg-enter group flex items-start gap-2.5">
      <Avatar name={message.senderName} avatar={avatar} />
      <AiShell name={message.senderName} status={<StreamingStatus message={message} />} onDelete={onDelete}>
        {hasThinking && (
          <div className="mb-3 rounded-xl border border-violet-100 bg-violet-50/50">
            <button
              type="button"
              className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-violet-700"
              onClick={() => setThinkingOpen((v) => !v)}
            >
              <span className="flex items-center gap-1.5">
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
                </svg>
                深度思考
              </span>
              <span className="text-violet-400">{thinkingOpen ? '收起' : '展开'}</span>
            </button>
            {thinkingOpen && (
              <div className="max-h-64 overflow-y-auto border-t border-violet-100 px-3 py-2 text-xs leading-relaxed text-violet-900/70 whitespace-pre-wrap">
                {message.thinking}
                {isStreaming && !hasContent && <TypingCursor />}
              </div>
            )}
          </div>
        )}

        {hasContent ? (
          <div className="leading-relaxed text-slate-800">
            <MarkdownContent content={message.content} variant="dark" />
            {isStreaming && <TypingCursor />}
          </div>
        ) : (
          !hasThinking &&
          (message.isStreaming || message.isQueued) && (
            <div className="flex items-center gap-2 text-sm text-slate-400">
              {message.isQueued ? (
                <>
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-slate-300" />
                  等待发言…
                </>
              ) : (
                <>
                  <span className="inline-flex gap-1">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:0ms]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:150ms]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:300ms]" />
                  </span>
                  正在输入…
                </>
              )}
            </div>
          )
        )}

        {message.isCancelled && <p className="mt-2 text-xs text-slate-400">已停止生成</p>}
      </AiShell>
    </div>
  );
}

function AiShell({
  name,
  status,
  children,
  onDelete,
}: {
  name: string;
  status?: React.ReactNode;
  children: React.ReactNode;
  onDelete?: () => void;
}) {
  return (
    <div className="flex flex-col items-start">
      <div className="mb-1 ml-1 flex items-center text-xs font-medium text-slate-500">
        <span>{name}</span>
        {status}
      </div>
      <div className="relative max-w-[78%] rounded-2xl rounded-tl-md border border-slate-100 bg-white px-4 py-3 text-slate-800 shadow-sm">
        {onDelete && (
          <button
            type="button"
            className="absolute -right-2 -top-2 hidden h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-xs text-slate-400 shadow-sm hover:border-red-200 hover:text-red-500 group-hover:flex"
            title="删除此消息"
            onClick={onDelete}
          >
            ×
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

/** @deprecated 使用 ChatMessageBubble */
export default function StreamingMessageBubble(props: {
  name: string;
  content: string;
  thinking: string;
  status: 'queued' | 'streaming' | 'error' | 'cancelled';
  errorMsg?: string;
}) {
  const message: ChatMessage = {
    id: 'legacy-stream',
    roomId: '',
    senderType: 'PLATFORM_AI',
    senderId: '',
    senderName: props.name,
    content: props.content,
    createdAt: new Date().toISOString(),
    thinking: props.thinking,
    isQueued: props.status === 'queued',
    isStreaming: props.status === 'streaming',
    isError: props.status === 'error',
    errorMsg: props.errorMsg,
    isCancelled: props.status === 'cancelled',
  };
  return <LiveAiMessageBubble message={message} />;
}

'use client';

import { useState } from 'react';
import MarkdownContent from '@/components/MarkdownContent';
import type { ChatMessage } from '@/lib/types';

function TypingCursor() {
  return <span className="typing-indicator ml-1 text-orange-500">▋</span>;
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
      <span className="ml-2 inline-flex items-center gap-1.5 text-[10px] font-medium text-orange-500">
        <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-orange-500" />
        {label}
      </span>
    );
  }
  return null;
}

export function ChatMessageBubble({
  message,
  onDelete,
}: {
  message: ChatMessage;
  onDelete?: () => void;
}) {
  const mine = message.senderType === 'USER';
  const isLive =
    message.isQueued || message.isStreaming || !!message.thinking || message.isError || message.isCancelled;

  if (mine) {
    return (
      <MessageBubble name={message.senderName} content={message.content} mine onDelete={onDelete} />
    );
  }

  if (!isLive) {
    return (
      <MessageBubble
        name={message.senderName}
        content={message.content}
        mine={false}
        onDelete={onDelete}
      />
    );
  }

  return <LiveAiMessageBubble message={message} onDelete={onDelete} />;
}

function LiveAiMessageBubble({
  message,
  onDelete,
}: {
  message: ChatMessage;
  onDelete?: () => void;
}) {
  const [thinkingOpen, setThinkingOpen] = useState(true);
  const hasThinking = (message.thinking?.length ?? 0) > 0;
  const hasContent = message.content.length > 0;
  const isStreaming = !!message.isStreaming;

  if (message.isError) {
    return (
      <AiShell name={message.senderName} status={<StreamingStatus message={message} />} onDelete={onDelete}>
        <p className="text-sm text-red-600">{message.errorMsg ?? '调用失败'}</p>
      </AiShell>
    );
  }

  return (
    <AiShell name={message.senderName} status={<StreamingStatus message={message} />} onDelete={onDelete}>
      {hasThinking && (
        <div className="mb-3 rounded-xl border border-violet-100 bg-violet-50/60">
          <button
            type="button"
            className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-violet-700"
            onClick={() => setThinkingOpen((v) => !v)}
          >
            <span>深度思考</span>
            <span className="text-violet-400">{thinkingOpen ? '收起' : '展开'}</span>
          </button>
          {thinkingOpen && (
            <div className="max-h-64 overflow-y-auto border-t border-violet-100 px-3 py-2 text-xs leading-relaxed text-violet-900/80 whitespace-pre-wrap">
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
  );
}

export function MessageBubble({
  name,
  content,
  mine,
  muted,
  onDelete,
}: {
  name: string;
  content: string;
  mine: boolean;
  muted?: boolean;
  onDelete?: () => void;
}) {
  return (
    <div className={`group flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`relative max-w-[78%] rounded-2xl px-4 py-3 ${mine ? 'bg-brand-600 text-white' : 'bg-white text-slate-800 shadow-sm'} ${muted ? 'opacity-75' : ''}`}
      >
        {onDelete && (
          <button
            type="button"
            className={`absolute -top-2 ${mine ? '-left-2' : '-right-2'} hidden h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-xs text-slate-400 shadow-sm hover:border-red-200 hover:text-red-500 group-hover:flex`}
            title="删除此消息"
            onClick={onDelete}
          >
            ×
          </button>
        )}
        <div className={`mb-1 text-xs font-semibold ${mine ? 'text-brand-100' : 'text-slate-500'}`}>
          {mine ? '我' : name}
        </div>
        <MarkdownContent content={content} variant={mine ? 'light' : 'dark'} />
      </div>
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
    <div className="group flex justify-start">
      <div className="relative max-w-[78%] rounded-2xl bg-white px-4 py-3 text-slate-800 shadow-sm">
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
        <div className="mb-1 flex items-center text-xs font-semibold text-slate-500">
          <span>{name}</span>
          {status}
        </div>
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

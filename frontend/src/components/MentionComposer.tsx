'use client';

import { KeyboardEvent, useRef } from 'react';

const ALL_AI = '全部AI';

export interface MentionComposerProps {
  aiNames: string[];
  mentionTags: string[];
  text: string;
  showMention: boolean;
  sending: boolean;
  onMentionTagsChange: (tags: string[]) => void;
  onTextChange: (text: string) => void;
  onShowMentionChange: (show: boolean) => void;
  onSubmit: () => void;
}

/** 将标签 + 正文拼成发送给后端的完整消息（含 @ 标记） */
export function composeMessage(mentionTags: string[], text: string): string {
  const parts = [...mentionTags.map((name) => `@${name}`), text.trim()].filter(Boolean);
  return parts.join(' ');
}

export default function MentionComposer({
  aiNames,
  mentionTags,
  text,
  showMention,
  sending,
  onMentionTagsChange,
  onTextChange,
  onShowMentionChange,
  onSubmit,
}: MentionComposerProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  /** 从下拉选中 AI：去掉输入框末尾多余的 @，追加为不可编辑标签 */
  function insertMention(name: string) {
    const trimmed = text.endsWith('@') ? text.slice(0, -1).replace(/\s+$/, '') : text;
    onTextChange(trimmed);
    if (!mentionTags.includes(name)) {
      onMentionTagsChange([...mentionTags, name]);
    }
    onShowMentionChange(false);
    inputRef.current?.focus();
  }

  function removeMention(name: string) {
    onMentionTagsChange(mentionTags.filter((n) => n !== name));
    inputRef.current?.focus();
  }

  function handleTextChange(value: string) {
    onTextChange(value);
    onShowMentionChange(value.endsWith('@'));
  }

  /** 正文为空时按 Backspace 删除最后一个 @ 标签 */
  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && text === '' && mentionTags.length > 0) {
      e.preventDefault();
      onMentionTagsChange(mentionTags.slice(0, -1));
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  }

  const canSend = (text.trim().length > 0 || mentionTags.length > 0) && !sending;

  return (
    <div>
      {showMention && (
        <div className="mb-2 flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white/90 p-3 shadow-sm backdrop-blur">
          <button
            type="button"
            className="rounded-full bg-gradient-to-r from-brand-500 to-brand-600 px-3 py-1 text-sm font-medium text-white shadow-sm transition hover:from-brand-600 hover:to-brand-700"
            onClick={() => insertMention(ALL_AI)}
          >
            @{ALL_AI}
          </button>
          {aiNames.map((name) => (
            <button
              key={name}
              type="button"
              className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-600 transition hover:bg-slate-200"
              onClick={() => insertMention(name)}
            >
              @{name}
            </button>
          ))}
        </div>
      )}

      <div className="rounded-[26px] bg-white/90 p-2 shadow-xl shadow-indigo-100/70 ring-1 ring-white backdrop-blur">
        <div
          className="flex min-h-[54px] cursor-text flex-wrap items-center gap-1.5 rounded-2xl bg-slate-50/80 py-2 pl-4 pr-2 transition focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-100"
          onClick={() => inputRef.current?.focus()}
        >
          {mentionTags.map((name) => (
            <span
              key={name}
              className="inline-flex shrink-0 select-none items-center gap-1 rounded-lg bg-brand-50 px-2 py-0.5 text-sm font-medium text-brand-700"
              contentEditable={false}
            >
              @{name}
              <button
                type="button"
                className="ml-0.5 rounded p-0.5 text-brand-500 transition hover:bg-brand-100 hover:text-red-500"
                aria-label={`移除 ${name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  removeMention(name);
                }}
              >
                ×
              </button>
            </span>
          ))}
          <input
            ref={inputRef}
            type="text"
            className="min-w-[120px] flex-1 border-none bg-transparent p-0 text-sm outline-none placeholder:text-slate-400"
            placeholder={mentionTags.length === 0 ? '@GPT 解释一下这个问题，或 @全部AI 一起讨论...' : '输入消息...'}
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => text.endsWith('@') && onShowMentionChange(true)}
            disabled={sending}
          />
        </div>
        <div className="flex items-center justify-between gap-3 px-2 pb-1 pt-2">
          <div className="flex items-center gap-4 text-xs font-medium text-slate-400">
            <button type="button" className="transition hover:text-brand-600">图片</button>
            <button type="button" className="transition hover:text-brand-600">文件</button>
            <button type="button" className="transition hover:text-brand-600">表情</button>
            <button type="button" className="transition hover:text-brand-600">代码</button>
          </div>
          <button
            type="submit"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-violet-500 text-white shadow-lg shadow-brand-500/30 transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
            disabled={!canSend}
            aria-label="发送"
          >
            <svg className="h-5 w-5 -rotate-45" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m0 0l-6-6m6 6l-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

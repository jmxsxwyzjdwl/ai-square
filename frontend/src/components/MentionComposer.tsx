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

  const canSend = mentionTags.length > 0 && !sending;

  return (
    <div>
      {showMention && (
        <div className="mb-2 flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
          <button
            type="button"
            className="rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-700 hover:bg-brand-100"
            onClick={() => insertMention(ALL_AI)}
          >
            @{ALL_AI}
          </button>
          {aiNames.map((name) => (
            <button
              key={name}
              type="button"
              className="rounded-full bg-white px-3 py-1 text-sm text-slate-700 shadow-sm hover:bg-slate-50"
              onClick={() => insertMention(name)}
            >
              @{name}
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-3">
        <div
          className="input flex min-h-[52px] flex-1 flex-wrap items-center gap-1.5 py-2"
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
                className="ml-0.5 rounded p-0.5 text-brand-400 hover:bg-brand-100 hover:text-red-500"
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
        <button type="submit" className="btn-primary self-end" disabled={!canSend}>
          发送
        </button>
      </div>
    </div>
  );
}

'use client';

import { KeyboardEvent, useMemo, useRef, useState } from 'react';

interface TagMultiSelectProps {
  value: string[];
  onChange: (value: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
}

export default function TagMultiSelect({
  value,
  onChange,
  suggestions = [],
  placeholder = '输入模型 ID 后回车添加',
}: TagMultiSelectProps) {
  const [input, setInput] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = input.trim().toLowerCase();
    return suggestions.filter(
      (s) => !value.some((v) => v.toLowerCase() === s.toLowerCase()) && (!q || s.toLowerCase().includes(q)),
    );
  }, [input, suggestions, value]);

  function addTag(raw: string) {
    const tag = raw.trim();
    if (!tag) return;
    if (value.some((v) => v.toLowerCase() === tag.toLowerCase())) return;
    onChange([...value, tag]);
    setInput('');
  }

  function removeTag(tag: string) {
    onChange(value.filter((v) => v !== tag));
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      addTag(input);
    } else if (e.key === 'Backspace' && !input && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <div className="relative">
      <div
        className="input flex min-h-[42px] flex-wrap items-center gap-1.5 py-2"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-sm text-slate-700"
          >
            {tag}
            <button
              type="button"
              className="text-slate-400 hover:text-slate-600"
              onClick={(e) => {
                e.stopPropagation();
                removeTag(tag);
              }}
            >
              ×
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          className="min-w-[120px] flex-1 border-none bg-transparent outline-none"
          value={input}
          placeholder={value.length === 0 ? placeholder : ''}
          onChange={(e) => {
            setInput(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            if (input.trim()) addTag(input);
            setTimeout(() => setOpen(false), 150);
          }}
          onKeyDown={onKeyDown}
        />
        <span className="shrink-0 text-slate-400">⌕</span>
      </div>

      {open && (filtered.length > 0 || input.trim()) && (
        <div className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
          {filtered.map((item) => (
            <button
              key={item}
              type="button"
              className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-brand-50"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => addTag(item)}
            >
              <span>{item}</span>
              {value.some((v) => v.toLowerCase() === item.toLowerCase()) && (
                <span className="text-brand-600">✓</span>
              )}
            </button>
          ))}
          {input.trim() &&
            !value.some((v) => v.toLowerCase() === input.trim().toLowerCase()) &&
            !filtered.some((f) => f.toLowerCase() === input.trim().toLowerCase()) && (
              <button
                type="button"
                className="flex w-full px-3 py-2 text-left text-sm text-slate-600 hover:bg-brand-50"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => addTag(input)}
              >
                添加「{input.trim()}」
              </button>
            )}
        </div>
      )}
    </div>
  );
}

export const AVATAR_PRESETS = ['🤖', '🧠', '💡', '🎯', '🔮', '⚡', '🌟', '🦊', '🐱', '🦉', '👨‍💻', '👩‍🔬', '🎭', '📝', '🔬'];

export const MODEL_SUGGESTIONS = [
  'gpt-4o',
  'gpt-4o-mini',
  'deepseek-chat',
  'deepseek-reasoner',
  'kimi-k2.5',
  'claude-sonnet-4-20250514',
  'qwen-max',
];

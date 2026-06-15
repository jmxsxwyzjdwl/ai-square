'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  registerFeedback,
  unregisterFeedback,
  type ConfirmOptions,
  type MessageType,
} from '@/lib/feedback';

interface ToastItem {
  id: string;
  type: MessageType;
  content: string;
}

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

const MESSAGE_DURATION = 3000;

function MessageIcon({ type }: { type: MessageType }) {
  if (type === 'success') {
    return (
      <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#52c41a] text-white">
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 8.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  if (type === 'error') {
    return (
      <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#ff4d4f] text-white">
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  if (type === 'warning') {
    return (
      <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#faad14] text-white">
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor">
          <path d="M8 4.5a.75.75 0 011.5 0V9a.75.75 0 01-1.5 0V4.5zM8 11.25a.875.875 0 100 1.75.875.875 0 000-1.75z" />
        </svg>
      </span>
    );
  }
  return (
    <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor">
        <path d="M8 7.25a.875.875 0 00-.875.875v3.5a.875.875 0 001.75 0v-3.5A.875.875 0 008 7.25zM8 4.5a1 1 0 100 2 1 1 0 000-2z" />
      </svg>
    </span>
  );
}

function ConfirmDialog({
  pending,
  onClose,
}: {
  pending: PendingConfirm | null;
  onClose: (result: boolean) => void;
}) {
  if (!pending) return null;

  const { options } = pending;
  const title = options.title ?? '提示';
  const okText = options.okText ?? '确定';
  const cancelText = options.cancelText ?? '取消';

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/45"
        aria-label="关闭"
        onClick={() => onClose(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-[416px] rounded-lg bg-white shadow-[0_6px_16px_rgba(0,0,0,0.08),0_3px_6px_rgba(0,0,0,0.12)]"
      >
        <div className="flex items-start justify-between border-b border-slate-100 px-6 pb-4 pt-5">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <button
            type="button"
            className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            onClick={() => onClose(false)}
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="px-6 py-5 text-sm leading-relaxed text-slate-600">{options.content}</div>
        <div className="flex justify-end gap-2 px-6 pb-5">
          <button type="button" className="btn-secondary min-w-[72px]" onClick={() => onClose(false)}>
            {cancelText}
          </button>
          <button
            type="button"
            className={`min-w-[72px] rounded-lg px-4 py-2 text-sm font-medium text-white transition ${
              options.danger
                ? 'bg-[#ff4d4f] hover:bg-[#ff7875]'
                : 'bg-brand-600 hover:bg-brand-700'
            }`}
            onClick={() => onClose(true)}
          >
            {okText}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const pushMessage = useCallback(
    (type: MessageType, content: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev, { id, type, content }]);
      const timer = setTimeout(() => dismissToast(id), MESSAGE_DURATION);
      timersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  const showConfirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setPendingConfirm({ options, resolve });
    });
  }, []);

  const closeConfirm = useCallback((result: boolean) => {
    setPendingConfirm((prev) => {
      prev?.resolve(result);
      return null;
    });
  }, []);

  useEffect(() => {
    registerFeedback({ confirm: showConfirm, message: pushMessage });
    return () => {
      unregisterFeedback();
      timersRef.current.forEach((timer) => clearTimeout(timer));
      timersRef.current.clear();
    };
  }, [showConfirm, pushMessage]);

  return (
    <>
      {children}

      <div className="pointer-events-none fixed left-1/2 top-6 z-[1100] flex w-full max-w-lg -translate-x-1/2 flex-col items-center gap-2 px-4">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto flex w-fit max-w-full animate-[feedback-in_0.25s_ease-out] items-center gap-3 rounded-lg bg-white px-4 py-3 shadow-[0_6px_16px_rgba(0,0,0,0.08),0_3px_6px_rgba(0,0,0,0.12)]"
          >
            <MessageIcon type={toast.type} />
            <span className="text-sm text-slate-800">{toast.content}</span>
          </div>
        ))}
      </div>

      <ConfirmDialog pending={pendingConfirm} onClose={closeConfirm} />
    </>
  );
}

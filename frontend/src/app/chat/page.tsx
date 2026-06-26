'use client';

import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AiSquareMascot from '@/components/AiSquareMascot';
import AppShell from '@/components/AppShell';
import CreateGroupWizard from '@/components/CreateGroupWizard';
import { ChatMessageBubble } from '@/components/StreamingMessageBubble';
import MentionComposer, { composeMessage } from '@/components/MentionComposer';
import RoomSettingsModal from '@/components/RoomSettingsModal';
import { useWorkspace } from '@/components/WorkspaceProvider';
import { RoomApi, postChatStream } from '@/lib/api';
import {
  clearStreamingFlags,
  finalizeStreamMessage,
  patchStreamMessage,
  streamMessageId,
  upsertChatMessage,
} from '@/lib/chatStream';
import { confirm } from '@/lib/feedback';
import {
  getExpertWorkflowTemplate,
  getProductGroupType,
  getSpeechModeLabel,
  speechModeFromApi,
} from '@/lib/group-product';
import type {
  ChatMessage,
  RoomDetail,
  RoomMember,
} from '@/lib/types';

const ALL_AI = '全部AI';
const MENTION_BOUNDARY = `(?=$|[\\s,，。！？!?、：:;；()（）\\[\\]【】"'])`;
const STREAM_FLUSH_INTERVAL_MS = 33;
const STREAM_CHARS_PER_TICK = 24;

function parseMentions(content: string, members: RoomMember[]) {
  const names = members.filter((m) => m.memberType !== 'USER').map((m) => m.displayName);
  const mentionAll = new RegExp(`@${ALL_AI}${MENTION_BOUNDARY}`, 'i').test(content);
  if (mentionAll) return { mentionAll: true, mentions: [ALL_AI] };
  return {
    mentionAll: false,
    mentions: names.filter((name) =>
      new RegExp(`@${escapeRegExp(name)}${MENTION_BOUNDARY}`, 'i').test(content),
    ),
  };
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function speechModeHint(mode: RoomDetail['speechMode']) {
  const ui = speechModeFromApi(mode);
  if (ui === 'all') return '全员圆桌：直接发送将并行触发所有 AI 各自回答；也可 @ 指定成员。';
  if (ui === 'round_robin') return '轮流发言：直接发送将按顺序接力回复，前一位答完后下一位继续；也可 @ 指定成员。';
  return '智能点名：直接发送将自动选择最相关角色；也可 @ 指定成员。';
}

function buildQueuedAiMessage(
  roomId: string,
  memberId: string,
  name: string,
  memberType: ChatMessage['senderType'],
): ChatMessage {
  return {
    id: streamMessageId(memberId),
    roomId,
    senderType: memberType,
    senderId: memberId,
    senderName: name,
    content: '',
    createdAt: new Date().toISOString(),
    isQueued: true,
  };
}

function memberBadge(member: RoomMember) {
  if (member.memberType === 'USER') return '我';
  if (member.iconUrl && !member.iconUrl.startsWith('http')) return member.iconUrl;
  return member.displayName.slice(0, 1).toUpperCase();
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-slate-500">加载中...</div>}>
      <ChatRoomPage />
    </Suspense>
  );
}

function ChatRoomPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { rooms, refreshRooms, me } = useWorkspace();
  const roomId = searchParams.get('room') ?? '';

  const [detail, setDetail] = useState<RoomDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [mentionTags, setMentionTags] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  const [showMention, setShowMention] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const pendingUserMsgRef = useRef<string | null>(null);
  const sendingRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const isPinnedRef = useRef(true);
  const streamBufferRef = useRef<Record<string, { content: string; thinking: string; name?: string }>>({});
  const pendingFinalizeRef = useRef<Record<string, ChatMessage>>({});
  const streamFlushTimerRef = useRef<number | null>(null);

  const aiMembers = useMemo(
    () => (detail?.members ?? []).filter((m) => m.memberType !== 'USER'),
    [detail],
  );

  useEffect(() => {
    sendingRef.current = sending;
  }, [sending]);

  useEffect(() => {
    if (rooms.length === 0) return;
    if (sendingRef.current) return;
    const targetId = roomId && rooms.some((r) => r.id === roomId) ? roomId : rooms[0].id;
    if (targetId !== roomId) {
      router.replace(`/chat?room=${targetId}`);
      return;
    }
    resetComposer();
    void loadRoom(targetId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, rooms]);

  // 检测用户是否贴底（距底部 120px 以内），只有贴底时才自动滚动
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const handleScroll = () => {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      isPinnedRef.current = distanceFromBottom < 120;
    };
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, []);

  // 用户发送消息时重置为贴底状态
  useEffect(() => {
    if (sending) isPinnedRef.current = true;
  }, [sending]);

  // 只有贴底时才自动滚动到最新消息
  useEffect(() => {
    if (!isPinnedRef.current) return;
    bottomRef.current?.scrollIntoView({ behavior: sending ? 'auto' : 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    return () => {
      if (streamFlushTimerRef.current !== null) {
        window.clearTimeout(streamFlushTimerRef.current);
      }
      streamFlushTimerRef.current = null;
      streamBufferRef.current = {};
      pendingFinalizeRef.current = {};
    };
  }, []);

  async function loadRoom(id: string) {
    if (sendingRef.current) return;
    const [roomDetail, history] = await Promise.all([RoomApi.detail(id), RoomApi.messages(id)]);
    if (sendingRef.current) return;
    setDetail(roomDetail);
    setMessages(history.filter((m) => !m.id.startsWith('stream-')));
  }

  async function removeMember(memberId: string) {
    if (!roomId) return;
    await RoomApi.removeMember(roomId, memberId);
    await loadRoom(roomId);
  }

  async function clearMessages() {
    if (!roomId || sending) return;
    if (
      !(await confirm({
        title: '清空聊天记录',
        content: '确认清空当前聊天室的全部聊天记录？此操作不可恢复。',
        okText: '清空',
        danger: true,
      }))
    )
      return;
    try {
      await RoomApi.clearMessages(roomId);
      setMessages([]);
      setNotice('聊天记录已清空');
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  async function deleteMessage(messageId: string) {
    if (!roomId || sending) return;
    try {
      await RoomApi.deleteMessage(roomId, messageId);
      setMessages((prev) => prev.filter((msg) => msg.id !== messageId));
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  function resetComposer() {
    setInput('');
    setMentionTags([]);
    setShowMention(false);
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (!detail || sending) return;
    setNotice('');

    const content = composeMessage(mentionTags, input).trim();
    if (!content) return;

    const parsed = parseMentions(content, detail.members);
    const hasExplicitMention = parsed.mentionAll || parsed.mentions.length > 0;

    // 不@时按房间发言方式（轮流/全员）直接执行，无需每次确认
    resetComposer();
    setSending(true);

    const pendingId = `pending-${Date.now()}`;
    pendingUserMsgRef.current = pendingId;
    setMessages((prev) => [
      ...prev,
      {
        id: pendingId,
        roomId: detail.id,
        senderType: 'USER',
        senderId: 'local',
        senderName: '我',
        content,
        createdAt: new Date().toISOString(),
      },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    const maybeReleaseSending = () => {
      if (
        Object.keys(streamBufferRef.current).length === 0 &&
        Object.keys(pendingFinalizeRef.current).length === 0
      ) {
        setSending(false);
        abortRef.current = null;
      }
    };

    const flushBufferedStream = (onlyMemberId?: string) => {
      // 所有 ref 读写必须在 setMessages 回调外部完成：
      // React StrictMode 会双重调用状态更新函数，若在回调内修改 buffer ref，
      // 第一次调用（结果丢弃）会消耗 24 字符 buffer，第二次调用（结果生效）
      // 再消耗 24 字符 → 每 tick 丢失 24 字符内容，导致 AI 回复被截断。
      const memberIds = onlyMemberId
        ? [onlyMemberId]
        : Object.keys(streamBufferRef.current);

      interface FlushPatch {
        memberId: string;
        name: string;
        thinkingPatch?: string;
        contentPatch?: string;
        finalize?: ChatMessage;
      }
      const patches: FlushPatch[] = [];
      let hasRemaining = false;

      for (const memberId of memberIds) {
        const buffered = streamBufferRef.current[memberId];
        if (!buffered) {
          const pending = pendingFinalizeRef.current[memberId];
          if (pending) {
            patches.push({ memberId, name: pending.senderName, finalize: pending });
            delete pendingFinalizeRef.current[memberId];
          }
          continue;
        }

        const name = buffered.name ?? memberId;
        const patch: FlushPatch = { memberId, name };

        const thinkingPatch = buffered.thinking.slice(0, STREAM_CHARS_PER_TICK);
        if (thinkingPatch) {
          patch.thinkingPatch = thinkingPatch;
        }

        const contentPatch = buffered.content.slice(0, STREAM_CHARS_PER_TICK);
        if (contentPatch) {
          patch.contentPatch = contentPatch;
        }

        // 消耗 buffer（在回调外部修改 ref）
        if (thinkingPatch) {
          buffered.thinking = buffered.thinking.slice(thinkingPatch.length);
        }
        if (contentPatch) {
          buffered.content = buffered.content.slice(contentPatch.length);
        }

        if (!buffered.content && !buffered.thinking) {
          delete streamBufferRef.current[memberId];
          const pending = pendingFinalizeRef.current[memberId];
          if (pending) {
            patch.finalize = pending;
            delete pendingFinalizeRef.current[memberId];
          }
        } else {
          hasRemaining = true;
        }
        patches.push(patch);
      }

      // setMessages 回调是纯函数：仅依赖闭包中的 patches，不修改任何 ref
      setMessages((prev) => {
        let next = prev;
        for (const patch of patches) {
          if (patch.thinkingPatch) {
            next = patchStreamMessage(
              next,
              patch.memberId,
              (message) => ({
                ...message,
                isQueued: false,
                isStreaming: true,
                thinking: `${message.thinking ?? ''}${patch.thinkingPatch}`,
              }),
              buildQueuedAiMessage(
                detail.id,
                patch.memberId,
                patch.name,
                detail.members.find((m) => m.id === patch.memberId)?.memberType ?? 'PLATFORM_AI',
              ),
            );
          }

          if (patch.contentPatch) {
            next = patchStreamMessage(
              next,
              patch.memberId,
              (message) => ({
                ...message,
                isQueued: false,
                isStreaming: true,
                content: message.content + patch.contentPatch,
              }),
              buildQueuedAiMessage(
                detail.id,
                patch.memberId,
                patch.name,
                detail.members.find((m) => m.id === patch.memberId)?.memberType ?? 'PLATFORM_AI',
              ),
            );
          }

          if (patch.finalize) {
            next = finalizeStreamMessage(next, patch.memberId, patch.finalize);
          }
        }
        return next;
      });

      if (streamFlushTimerRef.current !== null) {
        window.clearTimeout(streamFlushTimerRef.current);
        streamFlushTimerRef.current = null;
      }
      if (hasRemaining) {
        streamFlushTimerRef.current = window.setTimeout(() => {
          streamFlushTimerRef.current = null;
          flushBufferedStream();
        }, STREAM_FLUSH_INTERVAL_MS);
      }
      maybeReleaseSending();
    };

    const scheduleFlushBufferedStream = () => {
      if (streamFlushTimerRef.current !== null) return;
      streamFlushTimerRef.current = window.setTimeout(() => {
        streamFlushTimerRef.current = null;
        flushBufferedStream();
      }, STREAM_FLUSH_INTERVAL_MS);
    };

    try {
      await postChatStream({
        roomId: detail.id,
        content,
        mentions: hasExplicitMention ? parsed.mentions : [],
        mentionAll: parsed.mentionAll,
        signal: controller.signal,
        onEvent(event, data) {
          if (event === 'meta') {
            // ref 读写必须在 setMessages 回调外部完成：
            // React StrictMode 会双重调用状态更新函数，若在回调内置空 ref，
            // 第二次调用时 pendingId 为 null → upsertChatMessage 无法替换
            // pending 消息，直接追加真实消息，导致显示两条重复消息。
            const pendingId = pendingUserMsgRef.current;
            pendingUserMsgRef.current = null;
            setMessages((prev) => {
              let next = upsertChatMessage(prev, data.userMessage, pendingId);
              for (const t of data.targets ?? []) {
                const streamId = streamMessageId(t.memberId);
                if (next.some((m) => m.id === streamId)) continue;
                const memberType =
                  detail.members.find((m) => m.id === t.memberId)?.memberType ?? 'PLATFORM_AI';
                next = [...next, buildQueuedAiMessage(detail.id, t.memberId, t.name, memberType)];
              }
              return next;
            });
          }
          if (event === 'ai_start') {
            setMessages((prev) =>
              patchStreamMessage(
                prev,
                data.memberId,
                {
                  isQueued: false,
                  isStreaming: true,
                  senderName: data.name,
                },
                buildQueuedAiMessage(
                  detail.id,
                  data.memberId,
                  data.name,
                  detail.members.find((m) => m.id === data.memberId)?.memberType ?? 'PLATFORM_AI',
                ),
              ),
            );
          }
          if (event === 'ai_thinking_delta') {
            const memberId = String(data.memberId);
            const entry = streamBufferRef.current[memberId] ?? { content: '', thinking: '' };
            entry.thinking += String(data.text ?? '');
            if (data.name) entry.name = String(data.name);
            streamBufferRef.current[memberId] = entry;
            scheduleFlushBufferedStream();
          }
          if (event === 'ai_delta') {
            const memberId = String(data.memberId);
            const entry = streamBufferRef.current[memberId] ?? { content: '', thinking: '' };
            entry.content += String(data.text ?? '');
            if (data.name) entry.name = String(data.name);
            streamBufferRef.current[memberId] = entry;
            scheduleFlushBufferedStream();
          }
          if (event === 'ai_done') {
            const memberId = String(data.memberId);
            // 先把最终消息挂起，等打字机把缓冲区输出完再 finalize，
            // 避免 ai_done 一次性把全文替换掉、破坏打字机效果。
            pendingFinalizeRef.current[memberId] = {
              id: data.messageId,
              roomId: detail.id,
              senderType:
                detail.members.find((m) => m.id === memberId)?.memberType ?? 'PLATFORM_AI',
              senderId: memberId,
              senderName: data.name,
              content: data.content,
              createdAt: new Date().toISOString(),
              isStreaming: false,
              isQueued: false,
            };
            flushBufferedStream(memberId);
          }
          if (event === 'ai_error') {
            const memberId = String(data.memberId);
            delete streamBufferRef.current[memberId];
            delete pendingFinalizeRef.current[memberId];
            if (typeof data.message === 'string' && data.message.includes('额度')) {
              setNotice(`${data.message}（可前往「个人中心」升级套餐）`);
            }
            setMessages((prev) =>
              patchStreamMessage(prev, memberId, (message) => ({
                ...message,
                isStreaming: false,
                isQueued: false,
                isError: true,
                errorMsg: data.message,
              })),
            );
            maybeReleaseSending();
          }
          if (event === 'ai_cancelled') {
            const memberId = String(data.memberId);
            delete streamBufferRef.current[memberId];
            delete pendingFinalizeRef.current[memberId];
            setMessages((prev) =>
              patchStreamMessage(prev, memberId, (message) => ({
                ...message,
                isStreaming: false,
                isQueued: false,
                isCancelled: true,
              })),
            );
            maybeReleaseSending();
          }
          if (event === 'done') {
            flushBufferedStream();
            setMessages((prev) => clearStreamingFlags(prev));
          }
        },
      });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setNotice((err as Error).message);
      streamBufferRef.current = {};
      pendingFinalizeRef.current = {};
      if (pendingUserMsgRef.current) {
        setMessages((prev) => prev.filter((m) => m.id !== pendingUserMsgRef.current));
        pendingUserMsgRef.current = null;
      }
      setMessages((prev) =>
        prev.filter((m) => !(m.id.startsWith('stream-') && (m.isQueued || m.isStreaming))),
      );
    } finally {
      flushBufferedStream();
      maybeReleaseSending();
    }
  }

  const typeMeta = detail ? getProductGroupType(detail.groupType) : null;
  const workflow = detail ? getExpertWorkflowTemplate(detail.workflowTemplateId) : null;

  if (rooms.length === 0) {
    return (
      <>
        <AppShell onCreateGroup={() => setWizardOpen(true)}>
          <div className="flex h-full items-center justify-center bg-gradient-to-br from-slate-50 via-white to-brand-50/30 p-8">
            <div className="max-w-md text-center">
              <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-brand-500 to-brand-700 text-3xl shadow-xl shadow-brand-500/25">
                💬
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">还没有群聊</h2>
              <p className="mt-2 text-sm text-slate-400">创建一个群聊，邀请 AI 角色或专家一起协作</p>
              <button type="button" className="btn-primary mt-6" onClick={() => setWizardOpen(true)}>
                创建第一个群聊
              </button>
            </div>
          </div>
        </AppShell>

        <CreateGroupWizard
          open={wizardOpen}
          onClose={() => setWizardOpen(false)}
          onCreated={async (room) => {
            await refreshRooms();
            router.push(`/chat?room=${room.id}`);
          }}
        />
      </>
    );
  }

  return (
    <>
      <AppShell onCreateGroup={() => setWizardOpen(true)} activeRoomId={roomId}>
        <div className="flex h-full min-h-0 flex-col bg-[radial-gradient(circle_at_30%_0%,rgba(255,255,255,0.95),transparent_38%),linear-gradient(180deg,#F4F6FF_0%,#EEF2FF_100%)]">
          <header className="border-b border-white/70 bg-white/55 px-7 py-5 backdrop-blur-2xl">
            <div className="flex items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                <AiSquareMascot compact className="h-16 w-16 shrink-0 drop-shadow-lg" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <h1 className="truncate text-2xl font-black tracking-tight text-slate-950">{detail?.name ?? '群聊'}</h1>
                    {typeMeta && (
                      <span className="shrink-0 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-500">
                        {typeMeta.shortLabel}
                      </span>
                    )}
                    {detail && (
                      <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-bold text-brand-600">
                        {getSpeechModeLabel(detail.speechMode)}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 truncate text-sm font-medium text-slate-400">
                    {detail ? speechModeHint(detail.speechMode) : '加载中...'}
                    {workflow && ` · 协作：${workflow.label}`}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button type="button" className="rounded-full bg-white/80 p-3 text-slate-500 shadow-sm ring-1 ring-slate-100 transition hover:text-brand-600" title="通知">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a3 3 0 11-5.714 0" />
                  </svg>
                </button>
                <button type="button" className="btn-secondary" onClick={() => setSettingsOpen(true)}>
                  群聊设置
                </button>
                {sending ? (
                  <button className="btn-secondary border-orange-200 text-orange-600 hover:bg-orange-50" onClick={() => abortRef.current?.abort()}>
                    停止生成
                  </button>
                ) : (
                  <button
                    className="btn-secondary text-red-500 hover:border-red-200 hover:bg-red-50"
                    disabled={!messages.length}
                    onClick={clearMessages}
                  >
                    清空记录
                  </button>
                )}
              </div>
            </div>
          </header>

          <div className="flex min-h-0 flex-1">
            <section className="flex min-w-0 flex-1 flex-col">
              <main ref={scrollContainerRef} className="min-h-0 flex-1 overflow-y-auto px-7 py-6">
                {notice && <div className="mx-auto mb-4 max-w-4xl rounded-2xl border border-amber-200 bg-amber-50/80 p-3 text-sm text-amber-700 backdrop-blur">{notice}</div>}
                <div className="mx-auto max-w-4xl space-y-5">
                  {messages.length === 0 && (
                    <div className="mx-auto mt-10 max-w-xl rounded-[28px] border border-white/80 bg-white/70 p-8 text-center shadow-xl shadow-indigo-100/70 backdrop-blur">
                      <AiSquareMascot compact className="mx-auto h-24 w-24" />
                      <h2 className="mt-4 text-xl font-black text-slate-900">开始一场多 AI 群聊</h2>
                      <p className="mt-2 text-sm leading-6 text-slate-500">
                        输入 @ 选择指定 AI，或使用 @全部AI 让房间成员共同发言。
                      </p>
                    </div>
                  )}
                  {messages.map((msg) => {
                    const member = detail?.members.find(
                      (m) => m.id === msg.senderId || m.memberId === msg.senderId,
                    );
                    return (
                      <ChatMessageBubble
                        key={msg.id}
                        message={msg}
                        avatar={member?.iconUrl ?? undefined}
                        onDelete={
                          sending || msg.isStreaming || msg.isQueued
                            ? undefined
                            : () => deleteMessage(msg.id)
                        }
                      />
                    );
                  })}
                  <div ref={bottomRef} />
                </div>
              </main>

              <form onSubmit={send} className="border-t border-white/70 bg-white/55 px-7 py-4 backdrop-blur-2xl">
                <MentionComposer
                  aiNames={aiMembers.map((m) => m.displayName)}
                  mentionTags={mentionTags}
                  text={input}
                  showMention={showMention}
                  sending={sending}
                  onMentionTagsChange={setMentionTags}
                  onTextChange={setInput}
                  onShowMentionChange={setShowMention}
                  onSubmit={() => send()}
                />
              </form>
            </section>

            <aside className="hidden min-h-0 w-[292px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-white/70 bg-white/55 px-4 py-5 backdrop-blur-2xl xl:flex">
              <section className="rounded-[26px] bg-white/80 p-4 shadow-sm ring-1 ring-white">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-black text-slate-800">聊天室成员</h3>
                  <span className="text-xs font-bold text-slate-400">{detail?.members.length ?? 0}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {detail?.members.map((member) => (
                    <span
                      key={member.id}
                      className="group inline-flex items-center gap-2 rounded-2xl bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-600 ring-1 ring-slate-100"
                    >
                      {member.iconUrl?.startsWith('http') ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={member.iconUrl} alt={member.displayName} className="h-7 w-7 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-violet-500 text-xs font-black text-white">
                          {memberBadge(member)}
                        </span>
                      )}
                      <span className="max-w-[98px] truncate">{member.memberType === 'USER' ? '我' : member.displayName}</span>
                      {member.memberType !== 'USER' && (
                        <button className="text-slate-300 transition hover:text-red-500" onClick={() => removeMember(member.id)}>
                          ×
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              </section>

              <section className="rounded-[26px] bg-white/80 p-4 shadow-sm ring-1 ring-white">
                <h3 className="mb-3 text-sm font-black text-slate-800">快捷功能</h3>
                <div className="grid grid-cols-2 gap-3">
                  <button type="button" onClick={() => setSettingsOpen(true)} className="rounded-2xl bg-gradient-to-br from-sky-400 to-brand-500 p-3 text-left text-xs font-bold text-white shadow-lg shadow-brand-500/20">
                    群聊设置
                  </button>
                  <button type="button" onClick={() => router.push('/profile')} className="rounded-2xl bg-gradient-to-br from-violet-400 to-purple-500 p-3 text-left text-xs font-bold text-white shadow-lg shadow-violet-500/20">
                    信息选择
                  </button>
                  <button type="button" disabled={!messages.length || sending} onClick={clearMessages} className="rounded-2xl bg-emerald-50 p-3 text-left text-xs font-bold text-emerald-600 disabled:opacity-50">
                    清空记录
                  </button>
                  <button type="button" onClick={() => setWizardOpen(true)} className="rounded-2xl bg-rose-50 p-3 text-left text-xs font-bold text-rose-500">
                    新建聊天
                  </button>
                </div>
              </section>

              <section className="rounded-[26px] bg-white/80 p-4 shadow-sm ring-1 ring-white">
                <h3 className="mb-3 text-sm font-black text-slate-800">热门角色</h3>
                <div className="space-y-3">
                  {aiMembers.slice(0, 4).map((member) => (
                    <div key={member.id} className="flex items-center gap-3">
                      {member.iconUrl?.startsWith('http') ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={member.iconUrl} alt={member.displayName} className="h-9 w-9 rounded-2xl object-cover" />
                      ) : (
                        <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-brand-500 text-xs font-black text-white">
                          {memberBadge(member)}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold text-slate-700">{member.displayName}</div>
                        <div className="text-[11px] text-slate-400">{member.tier === 'ADVANCED' ? '高级模型' : '普通模型'}</div>
                      </div>
                    </div>
                  ))}
                  {aiMembers.length === 0 && <p className="text-xs leading-5 text-slate-400">还没有 AI 成员，去群聊设置中添加。</p>}
                </div>
              </section>

              <section className="mt-auto rounded-[26px] bg-gradient-to-br from-brand-500 to-violet-500 p-4 text-white shadow-xl shadow-brand-500/20">
                <div className="text-xs opacity-80">当前套餐</div>
                <div className="mt-1 text-lg font-black">{me?.plan.name ?? '免费版'}</div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-2xl bg-white/15 p-2">普通 {me?.quota?.normalRemaining ?? 0}</div>
                  <div className="rounded-2xl bg-white/15 p-2">高级 {me?.quota?.advancedRemaining ?? 0}</div>
                </div>
              </section>
            </aside>
          </div>
        </div>
      </AppShell>

      <CreateGroupWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onCreated={async (room) => {
          await refreshRooms();
          router.push(`/chat?room=${room.id}`);
        }}
      />

      <RoomSettingsModal
        open={settingsOpen}
        room={detail}
        onClose={() => setSettingsOpen(false)}
        onUpdated={async () => {
          await refreshRooms();
          if (roomId) await loadRoom(roomId);
        }}
        onDeleted={async () => {
          await refreshRooms();
          router.replace('/chat');
        }}
      />
    </>
  );
}

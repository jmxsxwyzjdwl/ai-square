'use client';

import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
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
        <div className="flex h-full min-h-0 flex-col">
          <header className="border-b border-slate-200/70 bg-white/60 px-6 py-4 backdrop-blur-xl">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <h1 className="truncate text-xl font-bold tracking-tight text-slate-900">{detail?.name ?? '群聊'}</h1>
                  {typeMeta && (
                    <span className="shrink-0 rounded-lg bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-600">
                      {typeMeta.shortLabel}
                    </span>
                  )}
                  {detail && (
                    <span className="shrink-0 rounded-lg bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-600">
                      {getSpeechModeLabel(detail.speechMode)}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 truncate text-sm text-slate-400">
                  {detail ? speechModeHint(detail.speechMode) : '加载中...'}
                  {workflow && ` · 协作：${workflow.label}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button type="button" className="btn-secondary" onClick={() => setSettingsOpen(true)}>
                  <span className="flex items-center gap-1.5">
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    群聊设置
                  </span>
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

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {detail?.members.map((member) => (
                <span
                  key={member.id}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm transition-colors ${
                    member.memberType === 'USER'
                      ? 'bg-brand-50 text-brand-600'
                      : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  {member.memberType === 'USER' ? '我' : member.iconUrl && !member.iconUrl.startsWith('http') ? `${member.iconUrl} ${member.displayName}` : member.displayName}
                  {member.memberType !== 'USER' && (
                    <button className="text-slate-300 transition hover:text-red-500" onClick={() => removeMember(member.id)}>
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
          </header>

          <div className="grid min-h-0 flex-1 grid-cols-1">
            <main ref={scrollContainerRef} className="min-h-0 overflow-y-auto bg-gradient-to-b from-slate-50/50 to-slate-100/30 px-6 py-6">
              {notice && <div className="mx-auto mb-4 max-w-4xl rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-sm text-amber-700 backdrop-blur">{notice}</div>}
              <div className="mx-auto max-w-4xl space-y-5">
                {messages.map((msg) => (
                  <ChatMessageBubble
                    key={msg.id}
                    message={msg}
                    onDelete={
                      sending || msg.isStreaming || msg.isQueued
                        ? undefined
                        : () => deleteMessage(msg.id)
                    }
                  />
                ))}
                <div ref={bottomRef} />
              </div>
            </main>
          </div>

          <form onSubmit={send} className="border-t border-slate-200/70 bg-white/60 px-6 py-4 backdrop-blur-xl">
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

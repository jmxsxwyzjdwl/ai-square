'use client';

import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AppShell from '@/components/AppShell';
import CreateGroupWizard from '@/components/CreateGroupWizard';
import { ChatMessageBubble } from '@/components/StreamingMessageBubble';
import MentionComposer, { composeMessage } from '@/components/MentionComposer';
import RoomSettingsModal from '@/components/RoomSettingsModal';
import { useWorkspace } from '@/components/WorkspaceProvider';
import { CatalogApi, AiRoleApi, RoomApi, postChatStream } from '@/lib/api';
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
  PlatformModelPublic,
  AiRole,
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
  const { rooms, refreshRooms } = useWorkspace();
  const roomId = searchParams.get('room') ?? '';

  const [detail, setDetail] = useState<RoomDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [platformModels, setPlatformModels] = useState<PlatformModelPublic[]>([]);
  const [aiRoles, setAiRoles] = useState<AiRole[]>([]);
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
  const streamBufferRef = useRef<Record<string, { content: string; thinking: string; name?: string }>>({});
  const streamFlushTimerRef = useRef<number | null>(null);

  const aiMembers = useMemo(
    () => (detail?.members ?? []).filter((m) => m.memberType !== 'USER'),
    [detail],
  );

  useEffect(() => {
    void CatalogApi.platformModels().then(setPlatformModels);
    void AiRoleApi.list().then(setAiRoles);
  }, []);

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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: sending ? 'auto' : 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    return () => {
      if (streamFlushTimerRef.current !== null) {
        window.clearTimeout(streamFlushTimerRef.current);
      }
      streamFlushTimerRef.current = null;
      streamBufferRef.current = {};
    };
  }, []);

  async function loadRoom(id: string) {
    if (sendingRef.current) return;
    const [roomDetail, history] = await Promise.all([RoomApi.detail(id), RoomApi.messages(id)]);
    if (sendingRef.current) return;
    setDetail(roomDetail);
    setMessages(history.filter((m) => !m.id.startsWith('stream-')));
  }

  async function addMember(memberType: 'PLATFORM_AI' | 'AI_ROLE', memberId: string) {
    if (!roomId || !memberId) return;
    try {
      await RoomApi.addMember(roomId, memberType, memberId);
      await loadRoom(roomId);
    } catch (err) {
      setNotice((err as Error).message);
    }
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

    if (parsed.mentionAll) {
      const ok = await confirm({
        title: '确认调用',
        content: `将调用 ${aiMembers.length} 个 AI。平台预设模型会按类型各扣 1 次额度，是否继续？`,
      });
      if (!ok) return;
    } else if (
      !hasExplicitMention &&
      detail &&
      speechModeFromApi(detail.speechMode) === 'round_robin'
    ) {
      const ok = await confirm({
        title: '轮流发言',
        content: `轮流发言将依次调用 ${aiMembers.length} 个 AI（前一位答完后下一位继续）。平台预设模型会按类型各扣额度，是否继续？`,
      });
      if (!ok) return;
    } else if (
      !hasExplicitMention &&
      detail &&
      speechModeFromApi(detail.speechMode) === 'all'
    ) {
      const ok = await confirm({
        title: '全员圆桌',
        content: `全员圆桌将并行调用 ${aiMembers.length} 个 AI。平台预设模型会按类型各扣额度，是否继续？`,
      });
      if (!ok) return;
    } else if (hasExplicitMention && speechModeFromApi(detail.speechMode) === 'all' && parsed.mentions.length > 1) {
      const ok = await confirm({
        title: '确认调用',
        content: `将调用 ${parsed.mentions.length} 个 AI，平台预设模型会按类型各扣额度，是否继续？`,
      });
      if (!ok) return;
    }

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

    const flushBufferedStream = (onlyMemberId?: string) => {
      const memberIds = onlyMemberId
        ? [onlyMemberId]
        : Object.keys(streamBufferRef.current);
      if (memberIds.length === 0) return;

      let hasRemaining = false;
      setMessages((prev) => {
        let next = prev;
        for (const memberId of memberIds) {
          const buffered = streamBufferRef.current[memberId];
          if (!buffered) continue;

          const thinkingPatch = buffered.thinking.slice(0, STREAM_CHARS_PER_TICK);
          if (thinkingPatch) {
            buffered.thinking = buffered.thinking.slice(thinkingPatch.length);
            next = patchStreamMessage(
              next,
              memberId,
              (message) => ({
                ...message,
                isQueued: false,
                isStreaming: true,
                thinking: `${message.thinking ?? ''}${thinkingPatch}`,
              }),
              buildQueuedAiMessage(
                detail.id,
                memberId,
                buffered.name ?? memberId,
                detail.members.find((m) => m.id === memberId)?.memberType ?? 'PLATFORM_AI',
              ),
            );
          }

          const contentPatch = buffered.content.slice(0, STREAM_CHARS_PER_TICK);
          if (contentPatch) {
            buffered.content = buffered.content.slice(contentPatch.length);
            next = patchStreamMessage(
              next,
              memberId,
              (message) => ({
                ...message,
                isQueued: false,
                isStreaming: true,
                content: message.content + contentPatch,
              }),
              buildQueuedAiMessage(
                detail.id,
                memberId,
                buffered.name ?? memberId,
                detail.members.find((m) => m.id === memberId)?.memberType ?? 'PLATFORM_AI',
              ),
            );
          }

          if (!buffered.content && !buffered.thinking) {
            delete streamBufferRef.current[memberId];
          } else {
            hasRemaining = true;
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
            setMessages((prev) => {
              const pendingId = pendingUserMsgRef.current;
              pendingUserMsgRef.current = null;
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
            flushBufferedStream(String(data.memberId));
            setMessages((prev) =>
              finalizeStreamMessage(prev, data.memberId, {
                id: data.messageId,
                roomId: detail.id,
                senderType:
                  detail.members.find((m) => m.id === data.memberId)?.memberType ?? 'PLATFORM_AI',
                senderId: data.memberId,
                senderName: data.name,
                content: data.content,
                createdAt: new Date().toISOString(),
                isStreaming: false,
                isQueued: false,
              }),
            );
          }
          if (event === 'ai_error') {
            flushBufferedStream(String(data.memberId));
            if (typeof data.message === 'string' && data.message.includes('额度')) {
              setNotice(`${data.message}（可前往「个人中心」升级套餐）`);
            }
            setMessages((prev) =>
              patchStreamMessage(prev, data.memberId, (message) => ({
                ...message,
                isStreaming: false,
                isQueued: false,
                isError: true,
                errorMsg: data.message,
              })),
            );
          }
          if (event === 'ai_cancelled') {
            flushBufferedStream(String(data.memberId));
            setMessages((prev) =>
              patchStreamMessage(prev, data.memberId, (message) => ({
                ...message,
                isStreaming: false,
                isQueued: false,
                isCancelled: true,
              })),
            );
          }
          if (event === 'done') {
            flushBufferedStream();
            setMessages((prev) => clearStreamingFlags(prev));
          }
        },
      });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setNotice((err as Error).message);
      if (pendingUserMsgRef.current) {
        setMessages((prev) => prev.filter((m) => m.id !== pendingUserMsgRef.current));
        pendingUserMsgRef.current = null;
      }
      setMessages((prev) =>
        prev.filter((m) => !(m.id.startsWith('stream-') && (m.isQueued || m.isStreaming))),
      );
    } finally {
      flushBufferedStream();
      setSending(false);
      abortRef.current = null;
    }
  }

  const typeMeta = detail ? getProductGroupType(detail.groupType) : null;
  const workflow = detail ? getExpertWorkflowTemplate(detail.workflowTemplateId) : null;

  if (rooms.length === 0) {
    return (
      <>
        <AppShell onCreateGroup={() => setWizardOpen(true)}>
          <div className="flex h-full items-center justify-center bg-gradient-to-b from-white to-slate-50 p-8">
            <div className="max-w-md text-center">
              <h2 className="text-xl font-semibold text-slate-900">还没有群聊</h2>
              <p className="mt-2 text-sm text-slate-500">点击左侧「创建新群聊」，邀请 AI 角色或专家一起协作。</p>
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
          <header className="border-b border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-bold text-slate-900">{detail?.name ?? '群聊'}</h1>
                  {typeMeta && (
                    <span className="rounded-md bg-orange-50 px-2 py-0.5 text-xs text-orange-600">
                      {typeMeta.shortLabel}
                    </span>
                  )}
                  {detail && (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                      {getSpeechModeLabel(detail.speechMode)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-500">
                  {detail ? speechModeHint(detail.speechMode) : '加载中...'}
                  {workflow && ` · 协作：${workflow.label}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" className="btn-secondary" onClick={() => setSettingsOpen(true)}>
                  群聊设置
                </button>
                {sending ? (
                  <button className="btn-secondary" onClick={() => abortRef.current?.abort()}>
                    停止生成
                  </button>
                ) : (
                  <button
                    className="btn-secondary text-red-600 hover:border-red-200 hover:bg-red-50"
                    disabled={!messages.length}
                    onClick={clearMessages}
                  >
                    清空聊天记录
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-500">成员：</span>
              {detail?.members.map((member) => (
                <span
                  key={member.id}
                  className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-sm"
                >
                  {member.memberType === 'USER' ? '我' : member.iconUrl && !member.iconUrl.startsWith('http') ? `${member.iconUrl} ${member.displayName}` : member.displayName}
                  {member.memberType !== 'USER' && (
                    <button className="text-slate-400 hover:text-red-500" onClick={() => removeMember(member.id)}>
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
          </header>

          <div className="grid min-h-0 flex-1 grid-cols-[1fr_320px]">
            <main className="min-h-0 overflow-y-auto p-6">
              <div className="mx-auto max-w-4xl space-y-4">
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

            <aside className="border-l border-slate-200 bg-white p-4">
              <h2 className="font-semibold text-slate-900">添加 AI</h2>
              <label className="mt-4 block text-sm text-slate-600">
                平台预设模型
                <select className="input mt-2" value="" onChange={(e) => addMember('PLATFORM_AI', e.target.value)}>
                  <option value="" disabled>
                    选择模型
                  </option>
                  {platformModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}（{m.tier === 'ADVANCED' ? '高级' : '普通'}）
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-4 block text-sm text-slate-600">
                我的 AI 角色
                <select className="input mt-2" value="" onChange={(e) => addMember('AI_ROLE', e.target.value)}>
                  <option value="" disabled>
                    选择 AI 角色
                  </option>
                  {aiRoles.filter((r) => r.enabled).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.avatar} {r.name}（{r.providerName} · {r.modelId}）
                    </option>
                  ))}
                </select>
              </label>
              {aiRoles.length === 0 && (
                <p className="mt-2 text-xs text-slate-500">请先在「设置 → 模型供应商 / AI 角色」中配置。</p>
              )}
              {notice && <div className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-700">{notice}</div>}
            </aside>
          </div>

          <form onSubmit={send} className="border-t border-slate-200 bg-white p-4">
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

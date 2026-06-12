'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import AppShell from '@/components/AppShell';
import MentionComposer, { composeMessage } from '@/components/MentionComposer';
import {
  CatalogApi,
  PrivateModelApi,
  RoomApi,
  postChatStream,
} from '@/lib/api';
import type {
  ChatMessage,
  PlatformModelPublic,
  PrivateModel,
  Room,
  RoomDetail,
  RoomMember,
  StreamingBubble,
} from '@/lib/types';

const ALL_AI = '全部AI';

/** @名称 的合法结束边界：行尾、空白或常见中英文标点（兼容「@GPT，你好」写法） */
const MENTION_BOUNDARY = `(?=$|[\\s,，。！？!?、：:;；()（）\\[\\]【】"'])`;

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

export default function ChatPage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [activeRoomId, setActiveRoomId] = useState('');
  const [detail, setDetail] = useState<RoomDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState<Record<string, StreamingBubble>>({});
  const [platformModels, setPlatformModels] = useState<PlatformModelPublic[]>([]);
  const [privateModels, setPrivateModels] = useState<PrivateModel[]>([]);
  const [input, setInput] = useState('');
  const [mentionTags, setMentionTags] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  const [showMention, setShowMention] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const aiMembers = useMemo(
    () => (detail?.members ?? []).filter((m) => m.memberType !== 'USER'),
    [detail],
  );

  useEffect(() => {
    bootstrap().catch((err) => setNotice((err as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeRoomId) return;
    resetComposer();
    void loadRoom(activeRoomId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoomId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  async function bootstrap() {
    const [roomList, platform, privates] = await Promise.all([
      RoomApi.list(),
      CatalogApi.platformModels(),
      PrivateModelApi.list(),
    ]);
    setRooms(roomList);
    setPlatformModels(platform);
    setPrivateModels(privates);
    if (roomList[0]) {
      setActiveRoomId(roomList[0].id);
    } else {
      const created = await RoomApi.create('我的第一个聊天室');
      setRooms([created]);
      setActiveRoomId(created.id);
    }
  }

  async function loadRoom(roomId: string, keepTransientBubbles = false) {
    const [roomDetail, history] = await Promise.all([RoomApi.detail(roomId), RoomApi.messages(roomId)]);
    setDetail(roomDetail);
    setMessages(history);
    if (keepTransientBubbles) {
      // 发送结束后保留报错 / 已取消的气泡，避免错误提示一闪而过
      setStreaming((prev) =>
        Object.fromEntries(Object.entries(prev).filter(([, b]) => b.status !== 'streaming')),
      );
    } else {
      setStreaming({});
    }
  }

  async function createRoom() {
    const name = window.prompt('输入聊天室名称', `聊天室 ${rooms.length + 1}`);
    if (!name) return;
    const room = await RoomApi.create(name);
    setRooms((prev) => [room, ...prev]);
    setActiveRoomId(room.id);
  }

  async function addMember(memberType: 'PLATFORM_AI' | 'PRIVATE_AI', memberId: string) {
    if (!activeRoomId || !memberId) return;
    try {
      await RoomApi.addMember(activeRoomId, memberType, memberId);
      await loadRoom(activeRoomId);
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  async function removeMember(memberId: string) {
    if (!activeRoomId) return;
    await RoomApi.removeMember(activeRoomId, memberId);
    await loadRoom(activeRoomId);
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

    const content = composeMessage(mentionTags, input);
    const parsed = parseMentions(content, detail.members);
    if (!parsed.mentionAll && parsed.mentions.length === 0) {
      setNotice('请 @ 至少一个 AI');
      return;
    }
    if (parsed.mentionAll) {
      const ok = window.confirm(`将调用 ${aiMembers.length} 个 AI。平台预设模型会按类型各扣 1 次额度，是否继续？`);
      if (!ok) return;
    }

    const contentToSend = content.trim();
    resetComposer();
    setSending(true);
    setStreaming({});

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await postChatStream({
        roomId: detail.id,
        content: contentToSend,
        mentions: parsed.mentions,
        mentionAll: parsed.mentionAll,
        signal: controller.signal,
        onEvent(event, data) {
          if (event === 'meta') {
            setMessages((prev) => [...prev, data.userMessage]);
          }
          if (event === 'ai_start') {
            setStreaming((prev) => ({
              ...prev,
              [data.memberId]: {
                memberId: data.memberId,
                name: data.name,
                text: '',
                status: 'streaming',
              },
            }));
          }
          if (event === 'ai_delta') {
            setStreaming((prev) => ({
              ...prev,
              [data.memberId]: {
                ...(prev[data.memberId] ?? {
                  memberId: data.memberId,
                  name: data.memberId,
                  status: 'streaming',
                  text: '',
                }),
                text: `${prev[data.memberId]?.text ?? ''}${data.text}`,
              },
            }));
          }
          if (event === 'ai_done') {
            setMessages((prev) => [
              ...prev,
              {
                id: data.messageId,
                roomId: detail.id,
                senderType:
                  detail.members.find((m) => m.id === data.memberId)?.memberType ?? 'PLATFORM_AI',
                senderId: data.memberId,
                senderName: data.name,
                content: data.content,
                createdAt: new Date().toISOString(),
              },
            ]);
            setStreaming((prev) => {
              const next = { ...prev };
              delete next[data.memberId];
              return next;
            });
          }
          if (event === 'ai_error') {
            // 额度不足（403）时引导用户升级套餐
            if (typeof data.message === 'string' && data.message.includes('额度')) {
              setNotice(`${data.message}（可前往「个人中心」升级套餐）`);
            }
            setStreaming((prev) => ({
              ...prev,
              [data.memberId]: {
                memberId: data.memberId,
                name: data.name,
                text: prev[data.memberId]?.text ?? '',
                status: 'error',
                errorMsg: data.message,
              },
            }));
          }
          if (event === 'ai_cancelled') {
            setStreaming((prev) => ({
              ...prev,
              [data.memberId]: {
                memberId: data.memberId,
                name: data.name,
                text: prev[data.memberId]?.text ?? '',
                status: 'cancelled',
              },
            }));
          }
        },
      });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setNotice((err as Error).message);
    } finally {
      setSending(false);
      abortRef.current = null;
      await loadRoom(detail.id, true);
    }
  }

  return (
    <AppShell>
      <div className="flex h-screen">
        <section className="w-72 border-r border-slate-200 bg-slate-50 p-4">
          <button className="btn-primary w-full" onClick={createRoom}>
            新建聊天室
          </button>
          <div className="mt-4 space-y-2">
            {rooms.map((room) => (
              <button
                key={room.id}
                className={`w-full rounded-xl px-4 py-3 text-left text-sm ${
                  activeRoomId === room.id ? 'bg-white font-semibold text-brand-700 shadow-sm' : 'text-slate-600 hover:bg-white'
                }`}
                onClick={() => setActiveRoomId(room.id)}
              >
                {room.name}
              </button>
            ))}
          </div>
        </section>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="border-b border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">{detail?.name ?? '聊天室'}</h1>
                <p className="text-sm text-slate-500">输入 @ 可选择 AI，未 @ 不触发 AI 回复。</p>
              </div>
              {sending && (
                <button className="btn-secondary" onClick={() => abortRef.current?.abort()}>
                  停止生成
                </button>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-500">成员：</span>
              {detail?.members.map((member) => (
                <span
                  key={member.id}
                  className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-sm"
                >
                  {member.memberType === 'USER' ? '我' : member.displayName}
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
                  <MessageBubble key={msg.id} name={msg.senderName} content={msg.content} mine={msg.senderType === 'USER'} />
                ))}
                {Object.values(streaming).map((bubble) => (
                  <MessageBubble
                    key={bubble.memberId}
                    name={bubble.name}
                    content={bubble.text || (bubble.status === 'error' ? bubble.errorMsg ?? '调用失败' : '...')}
                    mine={false}
                    muted={bubble.status !== 'streaming'}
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
                  <option value="" disabled>选择模型</option>
                  {platformModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}（{m.tier === 'ADVANCED' ? '高级' : '普通'}）
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-4 block text-sm text-slate-600">
                我的私有模型
                <select className="input mt-2" value="" onChange={(e) => addMember('PRIVATE_AI', e.target.value)}>
                  <option value="" disabled>选择私有模型</option>
                  {privateModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nickname}
                    </option>
                  ))}
                </select>
              </label>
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
        </section>
      </div>
    </AppShell>
  );
}

function MessageBubble({
  name,
  content,
  mine,
  muted,
}: {
  name: string;
  content: string;
  mine: boolean;
  muted?: boolean;
}) {
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[78%] rounded-2xl px-4 py-3 ${mine ? 'bg-brand-600 text-white' : 'bg-white text-slate-800 shadow-sm'} ${muted ? 'opacity-75' : ''}`}>
        <div className={`mb-1 text-xs font-semibold ${mine ? 'text-brand-100' : 'text-slate-500'}`}>
          {mine ? '我' : name}
        </div>
        <div className="whitespace-pre-wrap leading-relaxed">{content}</div>
      </div>
    </div>
  );
}

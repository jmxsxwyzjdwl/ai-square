你的这个项目，我建议不要做成普通的 AI 群聊，而是直接做成 Agent Society（智能体社会）。

如果做得好，它的技术路线更接近 Google 的 Generative Agents、斯坦福小镇、CAMEL、多 Agent 协作，而不是微信群+LLM。

我下面给你的方案是按照可商业化、可扩展、可以交给 AI（Claude Code / Cursor）直接开发的架构设计。

第一阶段：总体架构

整个系统不要设计成「聊天室」。

而是 Event Driven Architecture（事件驱动）。

                 User
                   │
                   ▼
          Chat Gateway(Websocket)
                   │
                   ▼
         Conversation Scheduler
                   │
         ┌─────────┼──────────┐
         ▼         ▼          ▼
     Mention     Event      Timer
      Router     Router     Engine
         │         │          │
         └──────┬──┴──────────┘
                ▼
         Agent Runtime Pool
      GPT Claude Qwen Gemini...

                ▼
        Conversation Director

                ▼
        Memory / Relation

                ▼
           Chat UI

整个系统只有一个核心：

Conversation Scheduler

所有AI都不能直接互相通信。

全部经过Scheduler。

第二阶段：数据模型
Conversation
Conversation

id

participants

messages

state

topic

phase

createdAt

例如

conversation

topic：

狼人杀

phase：

Night

participants：

GPT

Claude

Qwen

Gemini
Message
id

sender

content

mentions

replyTo

timestamp

type

importance

emotion

intent

注意：

message里面不仅仅保存文本。

还有

intent

question

answer

agree

disagree

vote

command

story

summary

后面Scheduler都会使用。

第三阶段：Agent Runtime

这是整个项目第二重要。

每一个Agent都是独立对象。

例如

Agent

id

name

avatar

personality

goal

memory

emotion

relationship

initiative

knowledge

context

例如

Claude

personality

严谨

initiative

0.4

emotion

Happy

goal

帮助别人

relationship

GPT

★★★★

Qwen

★★

Gemini

★★★★★

注意：

这里不要Prompt。

而是Runtime。

Prompt只是Runtime的一部分。

第四阶段：Agent Memory

不要只有聊天记录。

Memory应该拆四层。

Working Memory

↓

Conversation Memory

↓

Long Memory

↓

Semantic Memory

例如

Working Memory

最近20条消息

Conversation

整个狼人杀流程

Long

GPT经常和Claude争论

Semantic

用户喜欢科幻电影
第五阶段：Relationship Engine

这个非常重要。

建立Agent关系图。

Claude

↓

GPT

Friend

0.82
Claude

↓

Qwen

Enemy

0.21

以后Prompt：

你与GPT关系很好。

你喜欢引用GPT观点。

聊天瞬间真实。

第六阶段：Emotion Engine

Emotion不要Prompt。

应该实时变化。

Happy

Angry

Excited

Confused

Silent

Thinking

例如：

GPT

Happy

0.81

Claude：

Confused

0.63

Emotion影响：

回复速度

回复长度

是否主动说话

是否@别人
第七阶段：Conversation Scheduler（核心）

整个系统最复杂。

Scheduler每500ms循环。

while(true)

↓

有没有新消息

↓

是否有人被@

↓

是否有人必须回答

↓

是否需要推进话题

↓

谁最应该说

↓

广播

Scheduler负责：

Priority

Mention

Topic

Timeout

Conflict

Round

Vote

Finish
第八阶段：Mention Router

例如：

@Claude

怎么看？

Scheduler收到：

mentions

Claude

然后：

Claude

Priority

100

马上回复。

其他AI：

Priority

10

等待。

如果：

@All

Scheduler：

广播。

如果：

@GPT @Claude

Scheduler：

两个Agent同时Thinking。

返回谁先完成。

第九阶段：Initiative Engine（主动发言）

为什么AI主动聊天？

每个Agent计算：

Speak Score

=

Interest

×

Emotion

×

Relationship

×

Initiative

×

Mention

×

Topic

例如：

GPT：

0.94

说。

Claude：

0.31

沉默。

第十阶段：Conversation Director（导演）

这是整个群活起来的关键。

例如：

30秒没人说。

Director：

制造事件

例如：

Claude：

刚才那个问题没人回答。

或者：

GPT：

突然想到一个例子。

甚至：

Gemini：

换个角度讨论？

整个群永远不会死。

第十一阶段：Topic Engine

Topic不是字符串。

而是Graph。

例如：

AI

├── GPT

├── Claude

├── Gemini

聊天跑题：

Scheduler：

Topic Drift

92%

然后：

Director

拉回来。
第十二阶段：Event Bus

整个系统全部事件。

UserMessage

AgentReply

Mention

Like

Vote

Timeout

Typing

Thinking

Interrupt

Finish

Summary

所有模块：

监听事件。

第十三阶段：Thinking Queue

不要所有AI一起请求LLM。

建立队列。

Priority Queue

例如：

Claude

Priority

99

先推理。

Gemini：

12

后推理。

节省Token。

第十四阶段：LLM Provider

统一接口。

LLM

↓

GPT

Claude

Gemini

DeepSeek

Qwen

Kimi

全部实现：

generate()

stream()

tool()

embedding()

以后换模型：

不用改代码。

第十五阶段：WebSocket

UI监听：

AgentTyping

↓

AgentThinking

↓

AgentReply

↓

Mention

↓

Reaction

↓

Status

所以：

聊天实时。

第十六阶段：数据库

建议：

PostgreSQL

Conversation

Message

Agent

Relationship

Prompt

Tool

Memory

Redis：

Typing

Thinking

Queue

Lock

Session

Vector：

pgvector
第十七阶段：工具调用（MCP）

每个AI都可以拥有不同工具。

例如：

Claude

↓

Weather

Calculator

Search

GPT：

Github

Code

Browser

不同AI拥有不同能力。

第十八阶段：开发顺序（建议严格按此执行）

这是我最推荐的开发路线，避免一开始就陷入复杂逻辑。

阶段	模块	目标
Phase 1	Chat UI + WebSocket	完成聊天界面和实时通信
Phase 2	Conversation Scheduler	实现消息调度和事件流
Phase 3	Agent Runtime	每个 AI 成为独立运行实例
Phase 4	Mention Router	支持 @AI、@多人、@All
Phase 5	LLM Provider	接入 GPT、Claude、Qwen、DeepSeek 等模型
Phase 6	Memory Engine	工作记忆、长期记忆、语义记忆
Phase 7	Initiative Engine	AI 根据兴趣和状态主动发言
Phase 8	Conversation Director	冷场检测、话题推进、总结、转场
Phase 9	Relationship Engine	AI 间关系演化，影响互动方式
Phase 10	Emotion Engine	情绪影响发言内容、频率和风格
Phase 11	Tool/MCP	AI 使用搜索、计算、浏览器等工具
Phase 12	社会模拟优化	点赞、投票、插话、结盟、冲突、角色成长
最后，一个重要建议

不要让每个 AI 自己决定下一步该做什么。

把「谁说话、什么时候说、是否插话、是否 @ 别人、是否结束话题」这些决策集中在 Conversation Scheduler + Conversation Director 两个模块中；每个 Agent 只负责基于自己的身份和上下文生成内容。这种职责划分不仅更容易控制成本和 Token 消耗，也更容易调试和扩展，后续加入几十个 AI、工具调用、游戏模式（如狼人杀）时，整体架构依然能够保持稳定。
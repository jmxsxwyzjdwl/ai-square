/** Model Adapter 工厂类型约定（对应 agent.md 第 5 章接口规范） */

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AdapterConfig {
  baseUrl: string;
  apiKey: string;
  modelId: string;
  /** custom-template 专用：请求头模板，值支持 {{API_KEY}} 占位符 */
  headersTemplate?: Record<string, string> | null;
  /** custom-template 专用：请求体模板，支持 {{MODEL_ID}} / "{{MESSAGES}}" 占位符 */
  bodyTemplate?: Record<string, unknown> | null;
}

export interface BuiltRequest {
  url: string;
  init: RequestInit;
}

/** 流式增量：正文 or 深度思考过程 */
export interface StreamDelta {
  kind: 'content' | 'thinking';
  text: string;
}

/**
 * 统一适配器接口：新增模型只需后台配置 provider 类型，无需改后端代码。
 * parseStream / isComplete 入参为单条 SSE `data:` 载荷（已去掉前缀）。
 */
export interface ModelAdapter {
  id: string;
  buildRequest(messages: ChatMessage[], config: AdapterConfig): BuiltRequest;
  parseStream(eventData: string): StreamDelta | null;
  isComplete(eventData: string): boolean;
}

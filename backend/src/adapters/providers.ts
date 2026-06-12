import { ProviderType } from '@prisma/client';
import {
  AdapterConfig,
  BuiltRequest,
  ChatMessage,
  ModelAdapter,
} from './adapter.types';

/** OpenAI 兼容协议（/chat/completions + SSE delta） */
class OpenAICompatibleAdapter implements ModelAdapter {
  id = 'openai-compatible';

  buildRequest(messages: ChatMessage[], config: AdapterConfig): BuiltRequest {
    const base = config.baseUrl.replace(/\/+$/, '');
    // 兼容用户填 https://api.openai.com 或 https://api.openai.com/v1 两种写法
    const url = /\/v\d+$/.test(base)
      ? `${base}/chat/completions`
      : `${base}/v1/chat/completions`;
    return {
      url,
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.modelId,
          messages,
          stream: true,
        }),
      },
    };
  }

  parseStream(eventData: string): string | null {
    if (eventData === '[DONE]') return null;
    try {
      const json = JSON.parse(eventData);
      return json.choices?.[0]?.delta?.content ?? null;
    } catch {
      return null;
    }
  }

  isComplete(eventData: string): boolean {
    if (eventData === '[DONE]') return true;
    try {
      const json = JSON.parse(eventData);
      return Boolean(json.choices?.[0]?.finish_reason);
    } catch {
      return false;
    }
  }
}

/** Anthropic Messages API（system 单独字段 + content_block_delta） */
class AnthropicAdapter implements ModelAdapter {
  id = 'anthropic';

  buildRequest(messages: ChatMessage[], config: AdapterConfig): BuiltRequest {
    const base = config.baseUrl.replace(/\/+$/, '');
    const url = /\/v\d+$/.test(base) ? `${base}/messages` : `${base}/v1/messages`;

    const system = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n');

    // Anthropic 要求 user/assistant 严格交替且首条为 user：
    // 群聊上下文会出现连续多条 user（我 + 其他 AI），此处合并同角色相邻消息
    const chat: { role: 'user' | 'assistant'; content: string }[] = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      const last = chat[chat.length - 1];
      if (last && last.role === m.role) {
        last.content += `\n${m.content}`;
      } else {
        chat.push({ role: m.role, content: m.content });
      }
    }
    if (chat.length === 0 || chat[0].role !== 'user') {
      chat.unshift({ role: 'user', content: '（请继续）' });
    }

    return {
      url,
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': config.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: config.modelId,
          max_tokens: 4096,
          ...(system ? { system } : {}),
          messages: chat,
          stream: true,
        }),
      },
    };
  }

  parseStream(eventData: string): string | null {
    try {
      const json = JSON.parse(eventData);
      if (json.type === 'content_block_delta') return json.delta?.text ?? null;
      return null;
    } catch {
      return null;
    }
  }

  isComplete(eventData: string): boolean {
    try {
      return JSON.parse(eventData).type === 'message_stop';
    } catch {
      return false;
    }
  }
}

/**
 * 自定义模板：管理员在后台配置请求头 / 请求体模板。
 * 占位符：{{API_KEY}}、{{MODEL_ID}}；请求体中字符串值 "{{MESSAGES}}" 会被替换为消息数组。
 * 返回流按 OpenAI 兼容格式解析（绝大多数自建网关均兼容该格式）。
 */
class CustomTemplateAdapter extends OpenAICompatibleAdapter {
  id = 'custom-template';

  buildRequest(messages: ChatMessage[], config: AdapterConfig): BuiltRequest {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    for (const [k, v] of Object.entries(config.headersTemplate ?? {})) {
      headers[k] = this.fill(String(v), config);
    }
    if (!config.headersTemplate || Object.keys(config.headersTemplate).length === 0) {
      headers.Authorization = `Bearer ${config.apiKey}`;
    }

    const bodyTemplate = config.bodyTemplate ?? {
      model: '{{MODEL_ID}}',
      messages: '{{MESSAGES}}',
      stream: true,
    };
    const body = this.fillBody(bodyTemplate, config, messages);

    return {
      url: config.baseUrl,
      init: { method: 'POST', headers, body: JSON.stringify(body) },
    };
  }

  private fill(template: string, config: AdapterConfig): string {
    return template
      .replaceAll('{{API_KEY}}', config.apiKey)
      .replaceAll('{{MODEL_ID}}', config.modelId);
  }

  private fillBody(
    node: unknown,
    config: AdapterConfig,
    messages: ChatMessage[],
  ): unknown {
    if (typeof node === 'string') {
      if (node === '{{MESSAGES}}') return messages;
      return this.fill(node, config);
    }
    if (Array.isArray(node)) return node.map((n) => this.fillBody(n, config, messages));
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node)) {
        out[k] = this.fillBody(v, config, messages);
      }
      return out;
    }
    return node;
  }
}

const adapters: Record<ProviderType, ModelAdapter> = {
  OPENAI_COMPATIBLE: new OpenAICompatibleAdapter(),
  ANTHROPIC: new AnthropicAdapter(),
  CUSTOM_TEMPLATE: new CustomTemplateAdapter(),
};

export function getAdapter(provider: ProviderType): ModelAdapter {
  return adapters[provider];
}

import { Injectable, Logger } from '@nestjs/common';
import { ProviderType } from '@prisma/client';
import { AdapterConfig, ChatMessage, StreamDelta } from './adapter.types';
import { getAdapter } from './providers';

export interface StreamCallbacks {
  /** 每个增量 token 回调（用于 SSE 透传给前端） */
  onDelta: (delta: StreamDelta) => void;
}

export class UpstreamError extends Error {
  constructor(
    message: string,
    public readonly status = 502,
  ) {
    super(message);
  }
}

const STREAM_TIMEOUT_MS = 120_000; // 单次 AI 调用最长 120s，超时视为失败不扣费

/**
 * 统一流式调用器：根据 provider 构建请求 → fetch 上游 → 逐行解析 SSE → 回调增量。
 * 平台预设模型与用户私有模型共用此调用链。
 */
@Injectable()
export class AiStreamService {
  private readonly logger = new Logger('AiStream');

  /**
   * @returns 完整回复文本（stream 正常结束才 resolve）
   * @throws UpstreamError 上游 4xx/5xx/超时；AbortError 用户主动取消
   */
  async stream(
    provider: ProviderType,
    config: AdapterConfig,
    messages: ChatMessage[],
    callbacks: StreamCallbacks,
    externalSignal?: AbortSignal,
  ): Promise<string> {
    const adapter = getAdapter(provider);
    const { url, init } = adapter.buildRequest(messages, config);

    // 超时 + 用户取消双信号合并
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('timeout')), STREAM_TIMEOUT_MS);
    const onExternalAbort = () => controller.abort(externalSignal?.reason);
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      let res: Response;
      try {
        res = await fetch(url, { ...init, signal: controller.signal });
      } catch (e) {
        if (externalSignal?.aborted) throw e; // 用户取消原样抛出
        throw new UpstreamError(`无法连接上游模型服务：${(e as Error).message}`);
      }

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new UpstreamError(
          `上游模型返回 ${res.status}：${text.slice(0, 300) || res.statusText}`,
        );
      }
      if (!res.body) throw new UpstreamError('上游模型未返回流式内容');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';
      let completed = false;

      const handleLine = (rawLine: string) => {
        const line = rawLine.replace(/\r$/, '');
        if (!line.startsWith('data:')) return;
        const data = line.slice(5).trim();
        if (!data) return;

        const delta = adapter.parseStream(data);
        if (delta) {
          if (delta.kind === 'content') fullText += delta.text;
          callbacks.onDelta(delta);
        }
        if (adapter.isComplete(data)) completed = true;
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE 按行解析，只关心 data: 载荷
        let idx: number;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          handleLine(buffer.slice(0, idx));
          buffer = buffer.slice(idx + 1);
        }
      }
      // 兼容上游最后一行不带换行符的情况
      if (buffer.length > 0) handleLine(buffer);

      // 部分上游不发 [DONE]，流自然结束且有内容也视为成功
      if (!completed && fullText.length === 0) {
        throw new UpstreamError('上游模型流异常中断，未收到任何内容');
      }
      return fullText;
    } catch (e) {
      const err = e as Error;
      if (controller.signal.aborted && !externalSignal?.aborted) {
        throw new UpstreamError('调用超时（120s）', 504);
      }
      if (externalSignal?.aborted) {
        const abortErr = new Error('用户主动取消');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      if (err instanceof UpstreamError) throw err;
      this.logger.warn(`上游调用异常: ${err.message}`);
      throw new UpstreamError(err.message);
    } finally {
      clearTimeout(timeout);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  /** 非流式调用：收集完整回复文本（蒸馏等离线任务使用） */
  async complete(
    provider: ProviderType,
    config: AdapterConfig,
    messages: ChatMessage[],
  ): Promise<string> {
    return this.stream(provider, config, messages, { onDelta: () => {} });
  }
}

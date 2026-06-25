import { Injectable } from '@nestjs/common';
import { ProviderType } from '@prisma/client';
import { AiStreamService } from '../adapters/ai-stream.service';
import { ChatMessage } from '../adapters/adapter.types';
import { decryptSecret } from '../common/crypto.util';
import { ModelProvidersService } from '../model-providers/model-providers.service';

@Injectable()
export class DistillLlmClient {
  constructor(
    private readonly aiStream: AiStreamService,
    private readonly providers: ModelProvidersService,
  ) {}

  async complete(
    userId: string,
    providerId: string,
    modelId: string,
    messages: ChatMessage[],
  ): Promise<string> {
    const provider = await this.providers.ensureOwned(userId, providerId);
    const modelIds = Array.isArray(provider.modelIds) ? (provider.modelIds as string[]) : [];
    if (!modelIds.includes(modelId)) {
      throw new Error('所选模型不在该供应商的配置中');
    }

    return this.aiStream.complete(
      ProviderType.OPENAI_COMPATIBLE,
      {
        baseUrl: provider.apiBaseUrl,
        apiKey: decryptSecret(provider.encryptedApiKey),
        modelId,
      },
      messages,
    );
  }
}

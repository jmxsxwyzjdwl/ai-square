import {
  Body,
  Controller,
  HttpException,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { IsArray, IsIn, IsNotEmpty, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { AiStreamService } from '../adapters/ai-stream.service';
import { ChatMessage } from '../adapters/adapter.types';
import { decryptSecret } from '../common/crypto.util';
import { AuthUser, CurrentUser } from '../auth/jwt-auth.guard';
import { RedisService } from '../redis/redis.service';
import { PrivateModelsService } from './private-models.service';

class ProxyMessageDto {
  @IsIn(['system', 'user', 'assistant'])
  role: 'system' | 'user' | 'assistant';

  @IsString()
  @IsNotEmpty()
  content: string;
}

class ProxyChatDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProxyMessageDto)
  messages: ProxyMessageDto[];
}

/**
 * 私有模型中转代理（独立测试接口，Postman 可直接调用）。
 * 规则：不走平台托管密钥、不扣任何平台额度；单用户 30 req/min；超时 120s。
 */
@Controller('private-models')
export class PrivateProxyController {
  constructor(
    private readonly models: PrivateModelsService,
    private readonly aiStream: AiStreamService,
    private readonly redis: RedisService,
  ) {}

  @Post(':id/chat')
  async chat(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ProxyChatDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    // 仅允许调用本人模型
    const model = await this.models.ensureOwned(user.userId, id);
    if (!model.enabled) throw new HttpException('该模型已停用', 400);

    // 私有模型代理限流：单用户 30 req/min
    const allowed = await this.redis.slidingWindowAllow(
      `rl:private:${user.userId}`,
      30,
      60,
    );
    if (!allowed) throw new HttpException('请求过于频繁，请稍后再试（30 次/分钟）', 429);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const abort = new AbortController();
    req.on('close', () => abort.abort());

    const send = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      const fullText = await this.aiStream.stream(
        'OPENAI_COMPATIBLE', // 私有模型统一按 OpenAI 兼容协议转发
        {
          baseUrl: model.baseUrl,
          apiKey: decryptSecret(model.encryptedApiKey),
          modelId: model.modelId,
        },
        dto.messages as ChatMessage[],
        { onDelta: (text) => send('delta', { text }) },
        abort.signal,
      );
      send('done', { fullText });
    } catch (e) {
      const err = e as Error;
      if (err.name !== 'AbortError') {
        send('error', { message: err.message });
      }
    } finally {
      res.end();
    }
  }
}

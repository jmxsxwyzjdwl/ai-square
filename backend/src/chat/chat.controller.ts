import { Body, Controller, Param, Post, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthUser, CurrentUser } from '../auth/jwt-auth.guard';
import { ChatService } from './chat.service';
import { SendChatDto } from './dto/chat.dto';

/**
 * 聊天发送接口：单 SSE 连接，多 event 区分不同 AI 的流。
 * 事件协议：
 *   meta         { userMessage, targets }       — 用户消息已入库 + 本次响应的 AI 列表
 *   ai_start     { memberId, name }
 *   ai_thinking_delta { memberId, text }      — 深度思考增量
 *   ai_delta     { memberId, text }             — 正文增量打字
 *   ai_done      { memberId, messageId, content, deducted, quota }
 *   ai_error     { memberId, name, message }
 *   ai_cancelled { memberId, name }
 *   done         { ok }
 */
@Controller('rooms')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post(':id/chat')
  async send(
    @CurrentUser() user: AuthUser,
    @Param('id') roomId: string,
    @Body() dto: SendChatDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    // 业务校验（房间归属 / @ 目标）在写响应头之前抛错，保证错误能以 JSON 返回
    const abort = new AbortController();
    req.on('close', () => abort.abort());

    let headersFlushed = false;
    const flushSse = () => {
      const resWithFlush = res as Response & { flush?: () => void };
      if (typeof resWithFlush.flush === 'function') {
        resWithFlush.flush();
        return;
      }
      res.socket?.uncork?.();
    };

    const emit = (event: string, data: unknown) => {
      if (!headersFlushed) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders();
        headersFlushed = true;
      }
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        flushSse();
      }
    };

    try {
      await this.chat.send(user.userId, roomId, dto, emit, abort.signal);
    } catch (e) {
      if (!headersFlushed) throw e; // 交给全局异常过滤器返回 JSON
      emit('error', { message: (e as Error).message });
    } finally {
      if (headersFlushed && !res.writableEnded) res.end();
    }
  }
}

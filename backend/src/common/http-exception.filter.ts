import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';

/**
 * 全局异常过滤器：统一错误返回 { code: httpStatus, message }
 * 错误码约定：401 未登录 / 403 额度不足或无权限 / 429 限流 / 502 上游 AI 失败
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = '服务器内部错误';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const m = (body as Record<string, unknown>).message;
        message = Array.isArray(m) ? m.join('；') : String(m ?? exception.message);
      }
    } else if (exception instanceof Error) {
      message = exception.message;
      this.logger.error(exception.message, exception.stack);
    }

    // SSE 已开始输出时无法再改状态码，直接结束连接
    if (res.headersSent) {
      res.end();
      return;
    }

    res.status(status).json({ code: status, message, data: null });
  }
}

import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/**
 * 全局统一返回格式：{ code: 0, message: 'ok', data }
 * SSE / 流式接口（已手动写响应头）自动跳过包装。
 */
@Injectable()
export class TransformInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const res = context.switchToHttp().getResponse();
    return next.handle().pipe(
      map((data) => {
        if (res.headersSent) return data; // SSE 等流式响应不包装
        return { code: 0, message: 'ok', data: data ?? null };
      }),
    );
  }
}

import http from 'node:http';
import { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 用 node:http 逐块透传 SSE，避免 fetch 代理缓冲整段响应 */
function proxyChatSse(
  backendBase: string,
  roomId: string,
  body: string,
  authorization: string | null,
): Promise<Response> {
  const target = new URL(`${backendBase.replace(/\/$/, '')}/api/rooms/${roomId}/chat`);

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: target.hostname,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: `${target.pathname}${target.search}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authorization ? { Authorization: authorization } : {}),
        },
      },
      (upstream) => {
        const status = upstream.statusCode ?? 502;
        const contentType = upstream.headers['content-type'];

        if (status !== 200 || !contentType?.includes('text/event-stream')) {
          const chunks: Buffer[] = [];
          upstream.on('data', (chunk) => chunks.push(chunk));
          upstream.on('end', () => {
            resolve(
              new Response(Buffer.concat(chunks), {
                status,
                headers: { 'Content-Type': contentType ?? 'application/json' },
              }),
            );
          });
          upstream.on('error', reject);
          return;
        }

        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            upstream.on('data', (chunk: Buffer) => controller.enqueue(new Uint8Array(chunk)));
            upstream.on('end', () => controller.close());
            upstream.on('error', (err) => controller.error(err));
          },
          cancel() {
            upstream.destroy();
          },
        });

        resolve(
          new Response(stream, {
            status,
            headers: {
              'Content-Type': 'text/event-stream; charset=utf-8',
              'Cache-Control': 'no-cache, no-transform',
              Connection: 'keep-alive',
              'X-Accel-Buffering': 'no',
            },
          }),
        );
      },
    );

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

/** SSE 聊天代理（仅在同源 /api 路径时使用；推荐客户端直连 NEXT_PUBLIC_BACKEND_URL） */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const backend = process.env.BACKEND_URL ?? 'http://localhost:3001';
  const body = await req.text();
  const auth = req.headers.get('authorization');
  return proxyChatSse(backend, params.id, body, auth);
}

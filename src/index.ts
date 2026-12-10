import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createServer } from './server.js';
import { envStorage, type Env } from './services/env-context.js';

export type { Env };

async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const viewA = new Uint8Array(hashA);
  const viewB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < viewA.length; i++) {
    diff |= viewA[i] ^ viewB[i];
  }
  return diff === 0;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // 1. Health check and info endpoint
    if ((url.pathname === '/' || url.pathname === '/health') && request.method === 'GET') {
      return new Response(
        JSON.stringify(
          {
            name: 'WooCommerce MCP Server for Cloudflare Workers',
            version: '1.2.0',
            status: 'online',
            endpoint: '/mcp',
          },
          null,
          2
        ),
        {
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );
    }

    // 2. MCP Endpoint (/mcp) — stateless per-request Streamable HTTP
    if (url.pathname === '/mcp') {
      if (!env.MCP_AUTH_TOKEN) {
        return new Response(
          JSON.stringify({ error: 'Server misconfigured: MCP_AUTH_TOKEN is not set' }),
          {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      const authHeader = request.headers.get('Authorization');
      if (!authHeader || !(await constantTimeEqual(authHeader, `Bearer ${env.MCP_AUTH_TOKEN}`))) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (request.method !== 'POST') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            error: {
              code: -32000,
              message: 'Method Not Allowed: Only POST is supported in stateless mode',
            },
            id: null,
          }),
          {
            status: 405,
            headers: {
              'Content-Type': 'application/json',
              Allow: 'POST',
            },
          }
        );
      }

      return await envStorage.run(env, async () => {
        const server = createServer(env);
        const transport = new WebStandardStreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
          enableJsonResponse: true,
        });

        await server.connect(transport);
        try {
          return await transport.handleRequest(request);
        } finally {
          ctx.waitUntil(server.close().catch(() => {}));
        }
      });
    }

    return new Response('Not Found', { status: 404 });
  },
};

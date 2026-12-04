import { createYcodeServer } from '@lololabs/ycode-core';
import type { YcodeServerConfig, YcodeServerInstance } from '@lololabs/ycode-core';
import { compilePageCss } from './css-compiler';

function isServerInstance(
  input: YcodeServerConfig | YcodeServerInstance,
): input is YcodeServerInstance {
  return typeof (input as YcodeServerInstance).handleRequest === 'function';
}

export interface YcodeNextHandler {
  server: YcodeServerInstance;
  GET: (req: Request) => Promise<Response>;
  POST: (req: Request) => Promise<Response>;
  PUT: (req: Request) => Promise<Response>;
  PATCH: (req: Request) => Promise<Response>;
  DELETE: (req: Request) => Promise<Response>;
  OPTIONS: () => Promise<Response>;
}

/**
 * Mount the entire Ycode SDK backend (pages, layers, publish, AI Agent, and custom plugins)
 * inside a single Next.js App Router catch-all route (`app/api/ycode/[[...path]]/route.ts`).
 */
export function createYcodeNextHandler(
  configOrServer: YcodeServerConfig | YcodeServerInstance,
): YcodeNextHandler {
  const server = isServerInstance(configOrServer)
    ? configOrServer
    : createYcodeServer({
      compileCss: compilePageCss,
      ...configOrServer,
    });

  const handle = (req: Request) => server.handleRequest(req);

  return {
    server,
    GET: handle,
    POST: handle,
    PUT: handle,
    PATCH: handle,
    DELETE: handle,
    async OPTIONS() {
      return new Response(null, { status: 204 });
    },
  };
}

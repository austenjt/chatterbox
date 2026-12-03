import { HttpHandler, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { z, ZodError } from 'zod';
import { Principal, requirePrincipal, UnauthorizedError } from './auth';

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly headers: Record<string, string> = {}) {
    super(message);
  }
}

export function problem(status: number, title: string, headers: Record<string, string> = {}): HttpResponseInit {
  return { status, jsonBody: { title, status }, headers: { ...headers, 'content-type': 'application/problem+json' } };
}

export function toResponse(err: unknown, ctx: InvocationContext): HttpResponseInit {
  if (err instanceof UnauthorizedError) return problem(401, 'Unauthorized');
  if (err instanceof HttpError) return problem(err.status, err.message, err.headers);
  if (err instanceof ZodError) return problem(400, err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  ctx.error(err);
  return problem(500, 'Internal Server Error');
}

/** Wraps a handler with authentication and consistent error responses. */
export function authed(
  handler: (req: HttpRequest, principal: Principal, ctx: InvocationContext) => Promise<HttpResponseInit>,
): HttpHandler {
  return async (req, ctx) => {
    try {
      return await handler(req, await requirePrincipal(req), ctx);
    } catch (err) {
      return toResponse(err, ctx);
    }
  };
}

/** Far above the largest valid request: a 4 KB message, even with every character escaped. */
const MAX_BODY_CHARS = 32_768;

export async function readBody<T extends z.ZodTypeAny>(req: HttpRequest, schema: T): Promise<z.output<T>> {
  const raw = await req.text();
  if (raw.length > MAX_BODY_CHARS) throw new HttpError(413, 'Request body is too large');
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Request body must be JSON');
  }
  return schema.parse(body);
}

import { HttpHandler, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { z, ZodError } from 'zod';
import { Principal, requirePrincipal, UnauthorizedError } from './auth';

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function problem(status: number, title: string): HttpResponseInit {
  return { status, jsonBody: { title, status }, headers: { 'content-type': 'application/problem+json' } };
}

export function toResponse(err: unknown, ctx: InvocationContext): HttpResponseInit {
  if (err instanceof UnauthorizedError) return problem(401, 'Unauthorized');
  if (err instanceof HttpError) return problem(err.status, err.message);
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

export async function readBody<T extends z.ZodTypeAny>(req: HttpRequest, schema: T): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, 'Request body must be JSON');
  }
  return schema.parse(body);
}

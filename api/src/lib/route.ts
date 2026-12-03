import { app, HttpFunctionOptions, HttpMethod, HttpResponseInit } from '@azure/functions';
import { authed } from './http';

export const ok = (jsonBody: unknown, status = 200): HttpResponseInit => ({ status, jsonBody });

/** Registers an authenticated HTTP function. */
export function route(
  name: string,
  method: HttpMethod,
  path: string,
  handler: Parameters<typeof authed>[0],
  bindings: Pick<HttpFunctionOptions, 'extraInputs' | 'extraOutputs'> = {},
) {
  app.http(name, { ...bindings, methods: [method], authLevel: 'anonymous', route: path, handler: authed(handler) });
}

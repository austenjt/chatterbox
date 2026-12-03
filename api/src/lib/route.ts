import { app, HttpFunctionOptions, HttpMethod, HttpResponseInit } from '@azure/functions';
import { authed } from './http';
import { Rule, checkLimit, cosmosCounter } from './rate-limit';

export const ok = (jsonBody: unknown, status = 200): HttpResponseInit => ({ status, jsonBody });

/** Registers an authenticated HTTP function, rate limited per user when a rule is given. */
export function route(
  name: string,
  method: HttpMethod,
  path: string,
  handler: Parameters<typeof authed>[0],
  { limit, ...bindings }: Pick<HttpFunctionOptions, 'extraInputs' | 'extraOutputs'> & { limit?: Rule } = {},
) {
  app.http(name, {
    ...bindings,
    methods: [method],
    authLevel: 'anonymous',
    route: path,
    handler: authed(async (req, principal, ctx) => {
      if (limit) await checkLimit(cosmosCounter, principal.userId, limit);
      return handler(req, principal, ctx);
    }),
  });
}

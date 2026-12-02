import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { requirePrincipal, UnauthorizedError } from '../lib/auth';
import { cosmosUserStore, upsertUser } from '../lib/users';

export async function me(req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> {
  try {
    const user = await upsertUser(await requirePrincipal(req), cosmosUserStore);
    return { status: 200, jsonBody: user };
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return { status: 401, jsonBody: { title: 'Unauthorized', status: 401 } };
    }
    ctx.error(err);
    return { status: 500, jsonBody: { title: 'Internal Server Error', status: 500 } };
  }
}

app.http('me', { methods: ['GET'], authLevel: 'anonymous', route: 'me', handler: me });

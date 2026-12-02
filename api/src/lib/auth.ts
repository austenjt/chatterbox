import { HttpRequest } from '@azure/functions';
import { createRemoteJWKSet, jwtVerify, JWTPayload, JWTVerifyGetKey } from 'jose';

export interface AuthConfig {
  tenantSubdomain: string;
  tenantId: string;
  clientId: string;
}

export interface Principal {
  userId: string;
  displayName: string;
  email?: string;
}

export class UnauthorizedError extends Error {}

export function configFromEnv(): AuthConfig {
  const { ENTRA_TENANT_SUBDOMAIN, ENTRA_TENANT_ID, ENTRA_CLIENT_ID } = process.env;
  if (!ENTRA_TENANT_SUBDOMAIN || !ENTRA_TENANT_ID || !ENTRA_CLIENT_ID) {
    throw new Error('ENTRA_TENANT_SUBDOMAIN, ENTRA_TENANT_ID and ENTRA_CLIENT_ID must be set');
  }
  return { tenantSubdomain: ENTRA_TENANT_SUBDOMAIN, tenantId: ENTRA_TENANT_ID, clientId: ENTRA_CLIENT_ID };
}

let cachedKeys: JWTVerifyGetKey | undefined;

function remoteKeys(c: AuthConfig): JWTVerifyGetKey {
  cachedKeys ??= createRemoteJWKSet(
    new URL(`https://${c.tenantSubdomain}.ciamlogin.com/${c.tenantId}/discovery/v2.0/keys`),
  );
  return cachedKeys;
}

export async function verifyToken(token: string, config: AuthConfig, keys: JWTVerifyGetKey): Promise<Principal> {
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, keys, {
      issuer: `https://${config.tenantId}.ciamlogin.com/${config.tenantId}/v2.0`,
      audience: config.clientId,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    }));
  } catch {
    throw new UnauthorizedError('Invalid token');
  }
  const scopes = typeof payload.scp === 'string' ? payload.scp.split(' ') : [];
  if (!scopes.includes('access_as_user') || typeof payload.oid !== 'string') {
    throw new UnauthorizedError('Token is missing the required claims');
  }
  const email = typeof payload.email === 'string' ? payload.email : undefined;
  const name = typeof payload.name === 'string' && payload.name !== 'unknown' ? payload.name : undefined;
  return { userId: payload.oid, displayName: name ?? email?.split('@')[0] ?? 'user', email };
}

export async function requirePrincipal(req: HttpRequest): Promise<Principal> {
  const match = /^Bearer (.+)$/i.exec(req.headers.get('authorization') ?? '');
  if (!match) throw new UnauthorizedError('Missing bearer token');
  const config = configFromEnv();
  return verifyToken(match[1], config, remoteKeys(config));
}

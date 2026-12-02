import { describe, it, expect, beforeAll } from 'vitest';
import { generateKeyPair, SignJWT, KeyLike } from 'jose';
import { verifyToken, UnauthorizedError } from './auth';

const config = { tenantSubdomain: 'sub', tenantId: 'tid', clientId: 'cid' };
const issuer = 'https://tid.ciamlogin.com/tid/v2.0';
let privateKey: KeyLike;
let publicKey: KeyLike;

beforeAll(async () => {
  ({ privateKey, publicKey } = await generateKeyPair('RS256'));
});

function sign(claims: Record<string, unknown> = {}, opts: { aud?: string; iss?: string; exp?: string } = {}) {
  return new SignJWT({ oid: 'abc', scp: 'access_as_user', name: 'Ada', ...claims })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(opts.iss ?? issuer)
    .setAudience(opts.aud ?? 'cid')
    .setExpirationTime(opts.exp ?? '5m')
    .sign(privateKey);
}
const verify = async (token: Promise<string>) => verifyToken(await token, config, async () => publicKey);

describe('verifyToken', () => {
  it('accepts a valid token', async () => {
    expect(await verify(sign())).toMatchObject({ userId: 'abc', displayName: 'Ada' });
  });
  it.each([
    ['wrong audience', () => sign({}, { aud: 'other' })],
    ['wrong issuer', () => sign({}, { iss: 'https://evil.example' })],
    ['expired', () => sign({}, { exp: '-1m' })],
    ['missing scope', () => sign({ scp: 'other' })],
    ['missing oid', () => sign({ oid: undefined })],
  ])('rejects %s', async (_name, make) => {
    await expect(verify(make())).rejects.toBeInstanceOf(UnauthorizedError);
  });
});

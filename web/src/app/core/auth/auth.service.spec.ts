import { TestBed } from '@angular/core/testing';
import { BrowserAuthError, CacheLookupPolicy, InteractionRequiredAuthError } from '@azure/msal-browser';
import { describe, expect, it, vi } from 'vitest';
import { AuthService, MSAL } from './auth.service';

const account = { homeAccountId: 'ann' };

function setup(silent: () => Promise<unknown>) {
  const msal = {
    getActiveAccount: () => account,
    acquireTokenSilent: vi.fn(silent),
    acquireTokenRedirect: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({ providers: [{ provide: MSAL, useValue: msal }] });
  return { auth: TestBed.inject(AuthService), msal };
}

describe('AuthService.getToken', () => {
  it('renews from the refresh token without the hidden iframe', async () => {
    const { auth, msal } = setup(async () => ({ accessToken: 'tok' }));
    expect(await auth.getToken()).toBe('tok');
    expect(msal.acquireTokenSilent).toHaveBeenCalledWith(
      expect.objectContaining({ cacheLookupPolicy: CacheLookupPolicy.AccessTokenAndRefreshToken }),
    );
  });

  it('signs in again by redirect, once, when the refresh token has run out', async () => {
    const { auth, msal } = setup(async () => {
      throw new InteractionRequiredAuthError('refresh_token_expired', 'c');
    });
    await expect(auth.getToken()).rejects.toBeInstanceOf(InteractionRequiredAuthError);
    await expect(auth.getToken()).rejects.toBeInstanceOf(InteractionRequiredAuthError);
    expect(msal.acquireTokenRedirect).toHaveBeenCalledTimes(1);
  });

  it('leaves passing failures, such as no network, to be retried', async () => {
    const { auth, msal } = setup(async () => {
      throw new BrowserAuthError('no_network_connectivity', 'c');
    });
    await expect(auth.getToken()).rejects.toBeInstanceOf(BrowserAuthError);
    expect(msal.acquireTokenRedirect).not.toHaveBeenCalled();
  });
});

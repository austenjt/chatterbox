import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import {
  AccountInfo,
  CacheLookupPolicy,
  IPublicClientApplication,
  InteractionRequiredAuthError,
  PublicClientApplication,
} from '@azure/msal-browser';
import { environment } from '../../../environments/environment';

const { clientId, tenantSubdomain, tenantId } = environment.msal;
const scopes = [`api://${clientId}/access_as_user`];

/** The MSAL client. A token so tests can replace it. */
export const MSAL = new InjectionToken<IPublicClientApplication>('MSAL', {
  providedIn: 'root',
  factory: () =>
    new PublicClientApplication({
      auth: {
        clientId,
        // External ID authority uses the tenant subdomain on ciamlogin.com.
        authority: `https://${tenantSubdomain}.ciamlogin.com/${tenantSubdomain}.onmicrosoft.com`,
        // Discovery returns an issuer on the GUID host, so MSAL must trust both.
        knownAuthorities: [`${tenantSubdomain}.ciamlogin.com`, `${tenantId}.ciamlogin.com`],
        redirectUri: `${window.location.origin}/auth-callback`,
        postLogoutRedirectUri: window.location.origin,
      },
      cache: { cacheLocation: 'localStorage' },
    }),
});

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly msal = inject(MSAL);
  /** A sign-in redirect has started, so other failing requests need not start another. */
  private renewing = false;

  readonly isSignedIn = signal(false);
  readonly error = signal<string | null>(null);

  /** Must finish before routing: completes a pending redirect and restores the account. */
  async init(): Promise<void> {
    try {
      await this.msal.initialize();
      const result = await this.msal.handleRedirectPromise();
      const account = result?.account ?? this.msal.getAllAccounts()[0] ?? null;
      this.msal.setActiveAccount(account);
      this.isSignedIn.set(!!account);
    } catch (err) {
      console.error(err);
      this.error.set('Sign-in failed. Please try again.');
    }
  }

  async signIn(): Promise<void> {
    this.error.set(null);
    try {
      await this.msal.loginRedirect({ scopes });
    } catch (err) {
      console.error(err);
      this.error.set('Sign-in failed. Please try again.');
    }
  }

  signOut(): Promise<void> {
    return this.msal.logoutRedirect();
  }

  /** Access token for the API, or null when signed out. */
  async getToken(): Promise<string | null> {
    const account = this.msal.getActiveAccount();
    if (!account) return null;
    try {
      // Cached token, else the refresh token, and never MSAL's hidden-iframe fallback. Browsers that
      // block third-party cookies make that iframe time out, an error that did not look like
      // "sign in again", so a long idle session failed every request until the user signed out.
      const policy = CacheLookupPolicy.AccessTokenAndRefreshToken;
      return (await this.msal.acquireTokenSilent({ scopes, account, cacheLookupPolicy: policy })).accessToken;
    } catch (err) {
      if (err instanceof InteractionRequiredAuthError) this.renewSignIn(account);
      throw err;
    }
  }

  /**
   * The refresh token has run out (a single-page app's lasts 24 hours) or was revoked. A redirect
   * signs in again, without a password while the sign-in session lasts, and returns to this page.
   */
  private renewSignIn(account: AccountInfo) {
    if (this.renewing) return;
    this.renewing = true;
    this.msal.acquireTokenRedirect({ scopes, account }).catch((err) => {
      console.error(err);
      this.renewing = false;
    });
  }
}

import { Injectable, signal } from '@angular/core';
import { InteractionRequiredAuthError, PublicClientApplication } from '@azure/msal-browser';
import { environment } from '../../../environments/environment';

const { clientId, tenantSubdomain, tenantId } = environment.msal;
const scopes = [`api://${clientId}/access_as_user`];

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly msal = new PublicClientApplication({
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
  });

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
      return (await this.msal.acquireTokenSilent({ scopes, account })).accessToken;
    } catch (err) {
      if (err instanceof InteractionRequiredAuthError) {
        await this.msal.acquireTokenRedirect({ scopes, account });
      }
      throw err;
    }
  }
}

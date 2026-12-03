import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Where a signed-out visitor was heading, such as a room link someone sent them. Lasts as long as the tab. */
const RETURN_KEY = 'chatterbox.returnTo';

export const signedIn: CanActivateFn = (_route, state) => {
  if (inject(AuthService).isSignedIn()) return true;
  try {
    sessionStorage.setItem(RETURN_KEY, state.url);
  } catch {
    // Storage can be blocked; signing in then ends on the home page.
  }
  return inject(Router).createUrlTree(['/']);
};

export const signedOut: CanActivateFn = () => {
  if (!inject(AuthService).isSignedIn()) return true;
  return inject(Router).parseUrl(takeReturnUrl() ?? '/home');
};

/** Used once. */
function takeReturnUrl(): string | null {
  try {
    const url = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return url;
  } catch {
    return null;
  }
}

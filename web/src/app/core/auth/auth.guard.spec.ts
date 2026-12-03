import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { signedIn, signedOut } from './auth.guard';
import { AuthService } from './auth.service';

describe('auth guards', () => {
  let isSignedIn = false;
  beforeEach(() => {
    isSignedIn = false;
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthService, useValue: { isSignedIn: () => isSignedIn } }] });
  });
  const run = (guard: typeof signedIn, url: string) =>
    TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));
  const path = (result: unknown) => TestBed.inject(Router).serializeUrl(result as UrlTree);

  it('brings a visitor back to the link they opened, once they have signed in', () => {
    expect(path(run(signedIn, '/pdx/gypsy-jazz'))).toBe('/');
    expect(run(signedOut, '/')).toBe(true);
    isSignedIn = true;
    expect(path(run(signedOut, '/'))).toBe('/pdx/gypsy-jazz');
    expect(path(run(signedOut, '/'))).toBe('/home');
  });
});

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { Landing } from './landing';

describe('Landing', () => {
  it('starts sign-in from each of its sign-in buttons, and shows a failure', () => {
    const auth = { signIn: vi.fn(), error: signal<string | null>(null) };
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }] });
    const fixture = TestBed.createComponent(Landing);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const buttons = [...element.querySelectorAll('button')].filter((b) => /sign in|get started/i.test(b.textContent!));
    expect(buttons).toHaveLength(3);
    buttons.forEach((b) => b.click());
    expect(auth.signIn).toHaveBeenCalledTimes(3);
    auth.error.set('Sign-in failed. Please try again.');
    fixture.detectChanges();
    expect(element.querySelector('[role=alert]')!.textContent).toContain('Sign-in failed');
  });
});

import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { Logo } from '../../shared/logo';

@Component({
  selector: 'app-landing',
  imports: [Logo],
  template: `
    <main>
      <app-logo [size]="112" />
      <h1>Chatterbox</h1>
      <p>Chat rooms for developers and communities.</p>
      <button type="button" (click)="auth.signIn()">Sign in or sign up</button>
      @if (auth.error()) {
        <p role="alert">{{ auth.error() }}</p>
      }
    </main>
  `,
  styleUrl: '../page.scss',
})
export class Landing {
  protected readonly auth = inject(AuthService);
}

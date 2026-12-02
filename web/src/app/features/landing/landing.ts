import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-landing',
  template: `
    <main>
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

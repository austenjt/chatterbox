import { httpResource } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';

interface Me { id: string; username: string; displayName: string }

@Component({
  selector: 'app-home',
  template: `
    <main>
      <h1>Chatterbox</h1>
      @if (me.isLoading()) {
        <p>Loading your profile…</p>
      } @else if (me.error()) {
        <p role="alert">Could not load your profile. Is the API running?</p>
      } @else if (me.hasValue()) {
        <p>Signed in as <strong>{{ me.value().displayName }}</strong> (&#64;{{ me.value().username }})</p>
      }
      <button type="button" (click)="auth.signOut()">Sign out</button>
    </main>
  `,
  styleUrl: '../page.scss',
})
export class Home {
  protected readonly auth = inject(AuthService);
  protected readonly me = httpResource<Me>(() => `${environment.apiBaseUrl}/me`);
}

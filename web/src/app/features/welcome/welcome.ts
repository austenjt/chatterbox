import { Component, DestroyRef, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RoomsStore } from '../../core/api/rooms.store';
import { Logo } from '../../shared/logo';

@Component({
  selector: 'app-welcome',
  imports: [RouterLink, Logo],
  template: `
    <div class="pane-body">
      <app-logo [size]="96" />
      <h1>Welcome to ChatterBox</h1>
      @if (store.notice(); as notice) {
        <p class="notice" role="status">{{ notice }}</p>
      }
      <p>Pick a room on the left, <a routerLink="/explore">explore public rooms</a>, or start your own community.</p>
    </div>
  `,
  styles: `
    .pane-body { display: grid; place-content: center; justify-items: center; text-align: center; }
    .notice { padding: .5rem 1rem; border-radius: 5px; background: var(--cb-notice-bg); }
    h1 { font-weight: 300; font-size: 2rem; margin: .5rem 0 0; }
  `,
})
export class Welcome {
  protected readonly store = inject(RoomsStore);

  constructor() {
    // Shown once: gone after moving elsewhere.
    inject(DestroyRef).onDestroy(() => this.store.notice.set(null));
  }
}

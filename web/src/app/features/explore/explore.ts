import { httpResource } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Room, api, roomLink } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';

@Component({
  selector: 'app-explore',
  imports: [RouterLink],
  template: `
    <header class="pane-header"><h1>Explore rooms</h1></header>
    <div class="pane-body">
      <input class="search" type="search" placeholder="Search rooms" aria-label="Search rooms" (input)="q.set($any($event.target).value)" />
      @if (rooms.error()) {
        <p class="error" role="alert">Could not search rooms.</p>
      } @else if (rooms.hasValue()) {
        <ul>
          @for (room of rooms.value(); track room.id) {
            <li>
              <a [routerLink]="roomLink(room)">{{ room.communityId }}/{{ room.name }}</a>
              <span>{{ room.topic }}</span>
              <small>{{ room.memberCount }} member(s){{ store.isMember(room.id) ? ' · joined' : '' }}</small>
            </li>
          } @empty {
            <li>No rooms found.</li>
          }
        </ul>
      } @else {
        <p>Loading…</p>
      }
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; }
    ul { list-style: none; padding: 0; }
    li { display: grid; padding: .75rem 0; border-bottom: 1px solid var(--cb-border); }
    a { color: var(--cb-accent); font-weight: 600; }
    small { color: var(--cb-muted); }
  `,
})
export class Explore {
  protected readonly store = inject(RoomsStore);
  protected readonly roomLink = roomLink;
  protected readonly q = signal('');
  protected readonly rooms = httpResource<Room[]>(() => ({ url: api('/rooms'), params: { q: this.q().trim() } }));
}

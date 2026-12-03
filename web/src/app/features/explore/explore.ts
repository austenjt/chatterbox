import { httpResource } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Room, api, joinRefusal, roomLink } from '../../core/api/chat.api';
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
              @if (!store.isMember(room.id) && refusal(room); as why) {
                <small>{{ why }}</small>
              }
            </li>
          } @empty {
            <li>No rooms found. Try another search, or start a community from the room list.</li>
          }
        </ul>
      } @else {
        <span class="skeleton" style="width: 60%; margin-top: 1rem" aria-label="Loading rooms"></span>
      }
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; }
    .pane-body { flex: 1; background: var(--cb-surface); }
    ul { list-style: none; padding: 0; display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr)); }
    li { display: grid; gap: .4rem; align-content: start; min-height: 130px; padding: 1rem; background: var(--cb-bg); border: 1px solid var(--cb-border); border-radius: 5px; }
    a { color: var(--cb-link); font-weight: 600; font-size: 1.2rem; overflow-wrap: anywhere; }
    small { color: var(--cb-muted); }
  `,
})
export class Explore {
  protected readonly store = inject(RoomsStore);
  protected readonly roomLink = roomLink;
  protected readonly refusal = joinRefusal;
  protected readonly q = signal('');
  protected readonly rooms = httpResource<Room[]>(() => ({ url: api('/rooms'), params: { q: this.q().trim() } }));
}

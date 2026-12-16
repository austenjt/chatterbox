import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Community, Room, api, joinRefusal, roomLink } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';

/**
 * Communities and rooms to join. With ?community=<id>, only the rooms of that community.
 * The API lists at most 100 communities, which is plenty for now.
 */
@Component({
  selector: 'app-explore',
  imports: [RouterLink],
  template: `
    <header class="pane-header">
      @if (community()) {
        <a class="back" routerLink="/explore">← All communities</a>
        <h1>Explore rooms <span class="in">in {{ communityName() }}</span></h1>
      } @else {
        <h1>Explore</h1>
      }
    </header>
    <div class="pane-body">
      <input
        class="search"
        type="search"
        [placeholder]="community() ? 'Search rooms in ' + communityName() : 'Search communities and rooms'"
        [attr.aria-label]="community() ? 'Search rooms in ' + communityName() : 'Search communities and rooms'"
        [value]="q()"
        (input)="q.set($any($event.target).value)"
      />

      @if (!community()) {
        <h2>Communities</h2>
        @if (communities.error()) {
          <p class="error" role="alert">Could not load communities.</p>
        } @else if (communities.hasValue()) {
          <ul class="communities">
            @for (c of shownCommunities(); track c.id) {
              <li>
                <a [routerLink]="['/explore']" [queryParams]="{ community: c.id }">{{ c.name }}</a>
                <small>{{ c.id }}</small>
              </li>
            } @empty {
              <li class="empty">No communities found.</li>
            }
          </ul>
        } @else {
          <span class="skeleton" style="width: 40%" aria-label="Loading communities"></span>
        }
        <h2>Rooms</h2>
      }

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
            <li class="empty">
              @if (community() && !q().trim()) {
                No public rooms in this community.
              } @else {
                No rooms found. Try another search, or start a community from the room list.
              }
            </li>
          }
        </ul>
      } @else {
        <span class="skeleton" style="width: 60%; margin-top: 1rem" aria-label="Loading rooms"></span>
      }
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; }
    .pane-header { display: flex; flex-wrap: wrap; align-items: baseline; gap: .25rem 1rem; }
    .back { color: var(--cb-link); }
    .in { color: var(--cb-muted); font-weight: 400; }
    .pane-body { flex: 1; background: var(--cb-surface); }
    h2 { font-size: 1.1rem; margin: 1.25rem 0 0; }
    ul { list-style: none; padding: 0; display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr)); }
    li { display: grid; gap: .4rem; align-content: start; min-height: 130px; padding: 1rem; background: var(--cb-bg); border: 1px solid var(--cb-border); border-radius: 5px; }
    .communities li { min-height: 0; }
    li.empty { min-height: 0; }
    a { color: var(--cb-link); font-weight: 600; font-size: 1.2rem; overflow-wrap: anywhere; }
    .back { font-weight: 400; font-size: 1rem; }
    small { color: var(--cb-muted); }
  `,
})
export class Explore {
  protected readonly store = inject(RoomsStore);
  protected readonly roomLink = roomLink;
  protected readonly refusal = joinRefusal;
  /** The community whose rooms are shown, from the ?community= query parameter. */
  readonly community = input<string>();
  /** The search starts empty again whenever the view changes. */
  protected readonly q = linkedSignal({ source: this.community, computation: () => '' });

  protected readonly communities = httpResource<Community[]>(() => api('/communities'));
  protected readonly shownCommunities = computed(() => {
    const wanted = this.q().trim().toLowerCase();
    const all = this.communities.hasValue() ? this.communities.value() : [];
    return all
      .filter((c) => c.name.toLowerCase().includes(wanted) || c.id.includes(wanted))
      .sort((a, b) => a.name.localeCompare(b.name));
  });
  protected readonly communityName = computed(() => {
    const id = this.community();
    const found = this.communities.hasValue() ? this.communities.value().find((c) => c.id === id) : undefined;
    return found?.name ?? id ?? '';
  });

  protected readonly rooms = httpResource<Room[]>(() => {
    const community = this.community();
    return { url: api('/rooms'), params: { q: this.q().trim(), ...(community ? { communityId: community } : {}) } };
  });
}

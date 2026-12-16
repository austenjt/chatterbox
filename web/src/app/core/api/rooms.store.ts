import { httpResource } from '@angular/common/http';
import { Injectable, ResourceStatus, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SignalRService } from '../realtime/signalr.service';
import { Community, Me, MyRoom, ReadState, api } from './chat.api';

/** Signed-in user, their rooms and unread counts. Provided by the shell, so it resets with each session. */
@Injectable()
export class RoomsStore {
  readonly me = httpResource<Me>(() => api('/me'));
  private readonly mine = httpResource<MyRoom[]>(() => api('/me/rooms'));

  /**
   * Starts from what the server listed and follows live updates until the next reload. A failed
   * reload keeps the last list, so the rooms do not vanish while the load is tried again.
   */
  private readonly listed = linkedSignal<MyRoom[] | undefined, MyRoom[]>({
    source: () => (this.mine.hasValue() ? this.mine.value() : undefined),
    computation: (rooms, previous) => rooms ?? previous?.value ?? [],
  });
  readonly rooms = this.listed.asReadonly();
  readonly loading = this.mine.isLoading;
  readonly failed = computed(() => !!this.mine.error());
  readonly unreadTotal = computed(() => this.rooms().reduce((sum, r) => sum + r.unreadCount, 0));

  private readonly communities = httpResource<Community[]>(() => api('/communities'));
  /** The communities the signed-in user created, and so may add rooms to. */
  readonly owned = computed(() => {
    const me = this.me.hasValue() ? this.me.value().id : '';
    return this.communities.hasValue() ? this.communities.value().filter((c) => c.ownerId === me) : [];
  });
  /** Something that happened to the user's rooms, to be shown on the home page. */
  readonly notice = signal<string | null>(null);

  constructor() {
    retryWhenFailed(this.me);
    retryWhenFailed(this.mine);
    retryWhenFailed(this.communities);
    const realtime = inject(SignalRService);
    realtime.unread$.pipe(takeUntilDestroyed()).subscribe((state) => this.apply(state));
    realtime.resync$.pipe(takeUntilDestroyed()).subscribe(() => {
      // Without the user's id there is no live connection, so nothing else would load it again.
      if (this.me.error()) this.me.reload();
      this.reload();
      this.communities.reload();
    });
    realtime.roomClosed$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.reload();
      // A community is deleted with its last room.
      this.communities.reload();
    });
    realtime.membership$.pipe(takeUntilDestroyed()).subscribe(() => this.reload());
  }

  find(roomId: string) {
    return this.rooms().find((r) => r.id === roomId);
  }
  isMember(roomId: string) {
    return !!this.find(roomId);
  }
  apply({ roomId, ...state }: ReadState) {
    // A room joined somewhere else is not listed yet.
    if (!this.isMember(roomId)) return this.reload();
    this.listed.update((rooms) => rooms.map((r) => (r.id === roomId ? { ...r, ...state } : r)));
  }
  addCommunity(community: Community) {
    if (this.communities.hasValue()) this.communities.update((list = []) => [...list, community]);
    else this.communities.reload();
  }
  reloadCommunities() {
    this.communities.reload();
  }
  reload() {
    this.mine.reload();
  }
}

const retryDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 30_000);

/**
 * Loads again after a failure, waiting longer each time: the API may be waking up, the network may
 * be back, or a new sign-in token may be on its way. Call in an injection context.
 */
function retryWhenFailed(resource: { status(): ResourceStatus; reload(): boolean }) {
  let attempt = 0;
  effect((onCleanup) => {
    const status = resource.status();
    if (status === 'resolved' || status === 'local') attempt = 0;
    if (status !== 'error') return;
    const timer = setTimeout(() => resource.reload(), retryDelay(attempt++));
    onCleanup(() => clearTimeout(timer));
  });
}

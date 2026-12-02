import { httpResource } from '@angular/common/http';
import { Injectable, computed } from '@angular/core';
import { Me, Room, api } from './chat.api';

/** Signed-in user and their rooms. Provided by the shell, so it resets with each session. */
@Injectable()
export class RoomsStore {
  readonly me = httpResource<Me>(() => api('/me'));
  private readonly mine = httpResource<Room[]>(() => api('/me/rooms'));

  readonly rooms = computed(() => (this.mine.hasValue() ? this.mine.value() : []));
  readonly loading = this.mine.isLoading;
  readonly failed = computed(() => !!this.mine.error());

  isMember(roomId: string) {
    return this.rooms().some((r) => r.id === roomId);
  }
  reload() {
    this.mine.reload();
  }
}

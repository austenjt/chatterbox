import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ChatApi, Member, Room, api, errorText } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';

@Component({
  selector: 'app-room-page',
  templateUrl: './room-page.html',
  styleUrl: './room-page.scss',
})
export class RoomPage {
  /** Bound from the route. */
  readonly community = input.required<string>();
  readonly room = input.required<string>();

  private readonly chat = inject(ChatApi);
  private readonly router = inject(Router);
  protected readonly store = inject(RoomsStore);

  private readonly roomId = computed(() => `${this.community()}~${this.room()}`);
  protected readonly details = httpResource<Room>(() => api(`/rooms/${encodeURIComponent(this.roomId())}`));
  protected readonly members = httpResource<Member[]>(() => api(`/rooms/${encodeURIComponent(this.roomId())}/members`));
  protected readonly joined = computed(() => this.store.isMember(this.roomId()));
  protected readonly panelOpen = signal(window.innerWidth > 900);
  protected readonly busy = signal(false);
  protected readonly error = linkedSignal<string, string | null>({ source: this.roomId, computation: () => null });

  protected join() {
    return this.run(() => firstValueFrom(this.chat.join(this.roomId())));
  }

  protected leave() {
    return this.run(async () => {
      await firstValueFrom(this.chat.leave(this.roomId()));
      await this.router.navigate(['/home']);
    });
  }

  private async run(action: () => Promise<unknown>) {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
      this.store.reload();
      this.details.reload();
      this.members.reload();
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }
}

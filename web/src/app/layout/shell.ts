import { Component, DestroyRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { roomLink } from '../core/api/chat.api';
import { RoomsStore } from '../core/api/rooms.store';
import { AuthService } from '../core/auth/auth.service';
import { SignalRService } from '../core/realtime/signalr.service';
import { CreateRoomDialog } from '../features/rooms/create-room-dialog';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, CreateRoomDialog],
  providers: [RoomsStore, SignalRService],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(RoomsStore);
  protected readonly dialog = viewChild.required(CreateRoomDialog);
  protected readonly roomLink = roomLink;
  protected readonly badge = (count: number) => (count > 99 ? '99+' : String(count));
  protected readonly filter = signal('');
  protected readonly visible = computed(() => {
    const q = this.filter().trim().toLowerCase();
    return this.store.rooms().filter((r) => `${r.communityId}/${r.name}`.toLowerCase().includes(q));
  });

  constructor() {
    const realtime = inject(SignalRService);
    const title = inject(Title);
    effect(() => {
      const total = this.store.unreadTotal();
      title.setTitle(total ? `(${this.badge(total)}) Chatterbox` : 'Chatterbox');
    });
    inject(DestroyRef).onDestroy(() => title.setTitle('Chatterbox'));
    effect(() => {
      if (this.store.me.hasValue()) realtime.start(this.store.me.value().id);
    });
  }
}

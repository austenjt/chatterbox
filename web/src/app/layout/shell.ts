import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { roomLink } from '../core/api/chat.api';
import { RoomsStore } from '../core/api/rooms.store';
import { AuthService } from '../core/auth/auth.service';
import { CreateRoomDialog } from '../features/rooms/create-room-dialog';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, CreateRoomDialog],
  providers: [RoomsStore],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(RoomsStore);
  protected readonly dialog = viewChild.required(CreateRoomDialog);
  protected readonly roomLink = roomLink;
  protected readonly filter = signal('');
  protected readonly visible = computed(() => {
    const q = this.filter().trim().toLowerCase();
    return this.store.rooms().filter((r) => `${r.communityId}/${r.name}`.toLowerCase().includes(q));
  });
}

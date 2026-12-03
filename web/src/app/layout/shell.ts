import { Component, DestroyRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { roomLink } from '../core/api/chat.api';
import { RoomsStore } from '../core/api/rooms.store';
import { AuthService } from '../core/auth/auth.service';
import { SignalRService } from '../core/realtime/signalr.service';
import { ThemePicker } from '../core/theme/theme-picker';
import { avatarColor } from '../shared/avatar';
import { Logo } from '../shared/logo';
import { RoomSwitcher, isSwitcherShortcut } from '../features/rooms/room-switcher';
import { CreateRoomDialog } from '../features/rooms/create-room-dialog';
import { CreateCommunityDialog } from '../features/rooms/create-community-dialog';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, CreateRoomDialog, CreateCommunityDialog, RoomSwitcher, ThemePicker, Logo],
  providers: [RoomsStore, SignalRService],
  templateUrl: './shell.html',
  host: { '(document:keydown)': 'shortcut($event)' },
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(RoomsStore);
  protected readonly roomDialog = viewChild.required(CreateRoomDialog);
  protected readonly communityDialog = viewChild.required(CreateCommunityDialog);
  private readonly router = inject(Router);
  protected readonly switcher = viewChild.required(RoomSwitcher);
  /** The room list drawer on narrow screens. */
  protected readonly menuOpen = signal(false);
  protected readonly modifier = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl';
  protected readonly color = avatarColor;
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
      title.setTitle(total ? `(${this.badge(total)}) ChatterBox` : 'ChatterBox');
    });
    inject(DestroyRef).onDestroy(() => title.setTitle('ChatterBox'));
    effect(() => {
      if (this.store.me.hasValue()) realtime.start(this.store.me.value().id);
    });
  }

  /** Offers the community being looked at first. */
  protected addRoom() {
    this.roomDialog().open(this.router.url.split('/')[1]);
  }

  protected shortcut(event: KeyboardEvent) {
    if (isSwitcherShortcut(event)) {
      event.preventDefault();
      this.menuOpen.set(false);
      this.switcher().open();
    } else if (event.key === 'Escape') {
      this.menuOpen.set(false);
    }
  }

  /** Choosing anything in the drawer closes it. */
  protected navigated(event: Event) {
    if ((event.target as HTMLElement).closest('a, .item')) this.menuOpen.set(false);
  }
}

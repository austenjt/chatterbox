import { httpResource } from '@angular/common/http';
import { Component, computed, effect, inject, input, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ChatApi, Member, RoomDetails, api, errorText, joinRefusal } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';
import { SignalRService } from '../../core/realtime/signalr.service';
import { ChatStore } from '../chat/chat.store';
import { Composer, Outgoing } from '../chat/composer';
import { MessageList } from '../chat/message-list';
import { ReadMarker } from '../chat/read-marker';
import { linksIn } from '../chat/links';
import { avatarColor } from '../../shared/avatar';
import { RoomPeople } from './room-people';
import { RoomTopic } from './room-topic';
import { RoomSettingsPanel } from './room-settings';
import { Logo } from '../../shared/logo';

@Component({
  selector: 'app-room-page',
  imports: [MessageList, Composer, Logo, RoomPeople, RoomTopic, RoomSettingsPanel],
  host: { '(document:keydown.escape)': 'closeOverlay()' },
  providers: [ChatStore, ReadMarker],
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
  protected readonly messages = inject(ChatStore);
  protected readonly realtime = inject(SignalRService);

  private readonly roomId = computed(() => `${this.community()}~${this.room()}`);
  protected readonly details = httpResource<RoomDetails>(() => api(`/rooms/${encodeURIComponent(this.roomId())}`));
  protected readonly members = httpResource<Member[]>(() => api(`/rooms/${encodeURIComponent(this.roomId())}/members`));
  protected readonly others = computed(() => {
    const me = this.store.me.hasValue() ? this.store.me.value().id : '';
    return this.members.hasValue() ? this.members.value().filter((m) => m.id !== me) : [];
  });
  protected readonly joined = computed(() => this.store.isMember(this.roomId()));
  protected readonly panelOpen = signal(window.innerWidth > 900);
  protected readonly color = avatarColor;
  protected readonly myRole = computed(() => this.store.find(this.roomId())?.role ?? 'member');
  protected readonly myId = computed(() => (this.store.me.hasValue() ? this.store.me.value().id : ''));
  protected readonly refusal = computed(() => (this.details.hasValue() ? joinRefusal(this.details.value()) : null));
  protected readonly isOwner = computed(() => this.myRole() === 'owner');
  private readonly list = viewChild(MessageList);
  /** Newest first, from the messages loaded so far. */
  protected readonly links = computed(() =>
    [...new Set([...this.messages.messages()].reverse().flatMap((m) => linksIn(m.text)))].slice(0, 8),
  );
  protected readonly busy = signal(false);
  /** The owner has asked to leave and not yet confirmed. */
  protected readonly confirmingLeave = linkedSignal<string, boolean>({ source: this.roomId, computation: () => false });
  protected readonly error = linkedSignal<string, string | null>({ source: this.roomId, computation: () => null });

  constructor() {
    inject(ReadMarker);
    this.realtime.membership$.pipe(takeUntilDestroyed()).subscribe(() => this.refresh());
    this.realtime.roomUpdated$.pipe(takeUntilDestroyed()).subscribe(({ roomId }) => {
      if (roomId !== this.roomId()) return;
      this.details.reload();
      this.members.reload();
    });
    this.realtime.roomClosed$.pipe(takeUntilDestroyed()).subscribe(({ roomId }) => {
      if (roomId !== this.roomId()) return;
      if (!this.isOwner()) this.store.notice.set(`${this.community()}/${this.room()} was deleted because its owner left.`);
      void this.router.navigate(['/home']);
    });
    // A change to the room or its members may have been missed while disconnected.
    this.realtime.resync$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.details.reload();
      this.members.reload();
    });
    effect(() => {
      const roomId = this.joined() ? this.roomId() : null;
      untracked(() => this.messages.open(roomId));
    });
  }

  protected editLast() {
    this.list()?.editLast();
  }

  /** Escape closes the information panel where it covers the messages. */
  protected closeOverlay() {
    if (window.innerWidth <= 900) this.panelOpen.set(false);
  }

  protected send({ text, attachment }: Outgoing) {
    const me = this.store.me;
    if (me.hasValue()) this.messages.send(text, me.value(), attachment);
  }

  protected refresh() {
    this.store.reload();
    this.details.reload();
    this.members.reload();
  }

  protected async join() {
    await this.run(() => firstValueFrom(this.chat.join(this.roomId())));
    // Refused: the room may have filled or closed since it was read.
    if (this.error()) this.details.reload();
  }

  protected leave() {
    return this.run(async () => {
      await firstValueFrom(this.chat.leave(this.roomId()));
      // Leaving as the owner may have deleted the community, whether or not live updates arrive.
      if (this.isOwner()) this.store.reloadCommunities();
      await this.router.navigate(['/home']);
    });
  }

  private async run(action: () => Promise<unknown>) {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
      this.refresh();
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }
}

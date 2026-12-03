import { httpResource } from '@angular/common/http';
import { Component, ElementRef, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ChatApi, Room, api, errorText, roomLink } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';
import { toSlug } from './slug';

/** Adds a room to one of the signed-in user's communities. */
@Component({
  selector: 'app-create-room-dialog',
  templateUrl: './create-room-dialog.html',
  styleUrl: './create-dialog.scss',
})
export class CreateRoomDialog {
  private readonly chat = inject(ChatApi);
  protected readonly store = inject(RoomsStore);
  private readonly router = inject(Router);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  private readonly chosen = signal('');
  /** The chosen community, or the first one when the choice is not one of mine. */
  protected readonly communityId = computed(() => {
    const owned = this.store.owned();
    return (owned.find((c) => c.id === this.chosen()) ?? owned[0])?.id ?? '';
  });
  protected readonly roomName = signal('');
  protected readonly topic = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly roomSlug = computed(() => toSlug(this.roomName()));
  protected readonly valid = computed(() => !!this.communityId() && this.roomSlug().length >= 2);

  private readonly showing = signal(false);
  /** The owner is in all their rooms, so none listed means the community has none. */
  private readonly rooms = httpResource<Room[]>(() =>
    this.showing() && this.communityId() ? { url: api('/rooms'), params: { communityId: this.communityId() } } : undefined,
  );
  protected readonly empty = computed(() => this.rooms.hasValue() && !this.rooms.value().length);
  /** The owner has asked to delete the community and not yet confirmed. */
  protected readonly confirmingDelete = linkedSignal<string, boolean>({ source: this.communityId, computation: () => false });

  open(communityId = '') {
    this.chosen.set(communityId);
    this.error.set(null);
    this.roomName.set('');
    this.topic.set('');
    this.confirmingDelete.set(false);
    this.showing.set(true);
    this.dialog().nativeElement.showModal();
  }

  choose(communityId: string) {
    this.chosen.set(communityId);
  }

  close() {
    this.dialog().nativeElement.close();
    this.closed();
  }

  /** Also reached when Escape closes the dialog. */
  protected closed() {
    this.showing.set(false);
  }

  protected async deleteCommunity() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.chat.deleteCommunity(this.communityId()), { defaultValue: undefined });
      this.store.reloadCommunities();
      this.close();
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }

  async submit(event: Event) {
    event.preventDefault();
    if (!this.valid() || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const room = await firstValueFrom(
        this.chat.createRoom({ communityId: this.communityId(), slug: this.roomSlug(), name: this.roomName().trim(), topic: this.topic().trim() }),
      );
      this.store.reload();
      this.close();
      await this.router.navigate(roomLink(room));
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }
}

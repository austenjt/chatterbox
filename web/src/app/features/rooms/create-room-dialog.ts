import { httpResource } from '@angular/common/http';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ChatApi, Community, api, errorText, roomLink } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';
import { toSlug } from './slug';

@Component({
  selector: 'app-create-room-dialog',
  templateUrl: './create-room-dialog.html',
  styles: `
    dialog { border: 1px solid var(--cb-border); border-radius: 6px; width: min(26rem, 92vw); padding: 1.25rem; box-shadow: 0 10px 40px #0005; }
    form { display: grid; gap: .75rem; }
    h2 { margin: 0; font-size: 1.15rem; }
    small { color: var(--cb-muted); }
    .actions { display: flex; justify-content: flex-end; gap: .5rem; }
  `,
})
export class CreateRoomDialog {
  private readonly chat = inject(ChatApi);
  private readonly store = inject(RoomsStore);
  private readonly router = inject(Router);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  private readonly opened = signal(false);
  private readonly communities = httpResource<Community[]>(() => (this.opened() ? api('/communities') : undefined));
  protected readonly owned = computed(() => {
    const me = this.store.me.hasValue() ? this.store.me.value().id : '';
    return this.communities.hasValue() ? this.communities.value().filter((c) => c.ownerId === me) : [];
  });

  /** Empty string means "create a new community". */
  protected readonly communityId = signal('');
  protected readonly communityName = signal('');
  protected readonly roomName = signal('');
  protected readonly topic = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly communitySlug = computed(() => this.communityId() || toSlug(this.communityName()));
  /** One of my communities that a typed "new" name actually refers to. */
  protected readonly existing = computed(() => this.owned().find((c) => c.id === this.communitySlug()));
  protected readonly roomSlug = computed(() => toSlug(this.roomName()));
  protected readonly valid = computed(() => this.communitySlug().length >= 2 && this.roomSlug().length >= 2);

  open() {
    this.error.set(null);
    this.roomName.set('');
    this.topic.set('');
    this.communityName.set('');
    this.communityId.set('');
    if (this.opened()) this.communities.reload();
    this.opened.set(true);
    this.dialog().nativeElement.showModal();
  }

  close() {
    this.dialog().nativeElement.close();
  }

  async submit(event: Event) {
    event.preventDefault();
    if (!this.valid() || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const communityId = this.communitySlug();
      if (!this.communityId() && !this.existing()) {
        await firstValueFrom(this.chat.createCommunity({ slug: communityId, name: this.communityName().trim() }));
        // Keep it selected, so a failed room step can be retried without recreating the community.
        this.communityId.set(communityId);
        this.communities.reload();
      }
      const room = await firstValueFrom(
        this.chat.createRoom({ communityId, slug: this.roomSlug(), name: this.roomName().trim(), topic: this.topic().trim() }),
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

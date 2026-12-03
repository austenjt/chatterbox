import { Component, ElementRef, computed, inject, output, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ChatApi, Community, errorText } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';
import { toSlug } from './slug';

@Component({
  selector: 'app-create-community-dialog',
  templateUrl: './create-community-dialog.html',
  styleUrl: './create-dialog.scss',
})
export class CreateCommunityDialog {
  private readonly chat = inject(ChatApi);
  private readonly store = inject(RoomsStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly created = output<Community>();

  protected readonly name = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly slug = computed(() => toSlug(this.name()));
  protected readonly existing = computed(() => this.store.owned().find((c) => c.id === this.slug()));
  protected readonly valid = computed(() => this.slug().length >= 2 && !this.existing());

  open() {
    this.name.set('');
    this.error.set(null);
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
      const community = await firstValueFrom(this.chat.createCommunity({ slug: this.slug(), name: this.name().trim() }));
      this.store.addCommunity(community);
      this.close();
      this.created.emit(community);
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }
}

import { Component, ElementRef, afterRenderEffect, inject, input, linkedSignal, output, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ChatApi, RoomDetails, errorText } from '../../core/api/chat.api';

/** The room's topic, which its owner can change. */
@Component({
  selector: 'app-room-topic',
  templateUrl: './room-topic.html',
  styleUrl: './room-topic.scss',
})
export class RoomTopic {
  readonly roomId = input.required<string>();
  readonly topic = input.required<string>();
  readonly canEdit = input(false);
  /** The room as saved. */
  readonly saved = output<RoomDetails>();

  private readonly chat = inject(ChatApi);
  /** The text being edited, or null while not editing. */
  protected readonly draft = linkedSignal<string, string | null>({ source: this.roomId, computation: () => null });
  protected readonly error = linkedSignal<string, string | null>({ source: this.roomId, computation: () => null });
  protected readonly busy = linkedSignal<string, boolean>({ source: this.roomId, computation: () => false });

  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');

  constructor() {
    // Ready to type as soon as the editor appears.
    afterRenderEffect(() => this.box()?.nativeElement.focus());
  }

  protected edit() {
    this.error.set(null);
    this.draft.set(this.topic());
  }

  protected cancel(event?: Event) {
    // Escape ends the edit only, not the panel around it.
    event?.stopPropagation();
    this.draft.set(null);
    this.error.set(null);
  }

  protected async save(event: Event) {
    event.preventDefault();
    const draft = this.draft();
    if (draft === null || this.busy()) return;
    const roomId = this.roomId();
    this.busy.set(true);
    this.error.set(null);
    try {
      const room = await firstValueFrom(this.chat.setTopic(roomId, draft.trim()));
      // The person may have moved to another room while this was saving.
      if (roomId !== this.roomId()) return;
      this.saved.emit(room);
      this.draft.set(null);
    } catch (err) {
      if (roomId === this.roomId()) this.error.set(errorText(err));
    } finally {
      if (roomId === this.roomId()) this.busy.set(false);
    }
  }
}

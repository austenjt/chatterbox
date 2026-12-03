import { Component, inject, input, linkedSignal, output, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { ChatApi, RoomDetails, errorText } from '../../core/api/chat.api';

/** For the owner: whether the community and this room are listed publicly. */
@Component({
  selector: 'app-room-visibility',
  template: `
    <h2>Visibility</h2>
    <label>
      <input type="checkbox" name="community" [checked]="room().communityIsPublic" [disabled]="busy()" (change)="setCommunity($event)" />
      Community “{{ room().communityId }}” is public
    </label>
    <label>
      <input type="checkbox" name="room" [checked]="room().isPublic" [disabled]="busy() || !room().communityIsPublic" (change)="setRoom($event)" />
      This room is public
    </label>
    <small>
      @if (!room().communityIsPublic) {
        Rooms cannot be public while the community is not.
      } @else {
        Public rooms are listed in Explore.
      }
      People already in a room still see it. Anyone signed in who has its link can join.
    </small>
    @if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }
  `,
  styles: `
    :host { display: grid; gap: .5rem; font-size: .9rem; }
    h2 { margin-bottom: 0; font-size: .75rem; letter-spacing: .08em; text-transform: uppercase; color: var(--cb-muted); }
    label { display: flex; gap: .5rem; align-items: baseline; overflow-wrap: anywhere; }
    small { color: var(--cb-muted); }
    .error { margin: 0; }
  `,
})
export class RoomVisibility {
  readonly room = input.required<RoomDetails>();
  /** Something was saved, so the room should be read again. */
  readonly changed = output<void>();

  private readonly chat = inject(ChatApi);
  protected readonly busy = signal(false);
  protected readonly error = linkedSignal<string, string | null>({ source: () => this.room().id, computation: () => null });

  protected setCommunity(event: Event) {
    const box = event.target as HTMLInputElement;
    const { communityId, communityIsPublic } = this.room();
    return this.save(box, communityIsPublic, this.chat.setCommunityPublic(communityId, box.checked));
  }

  protected setRoom(event: Event) {
    const box = event.target as HTMLInputElement;
    const { id, isPublic } = this.room();
    return this.save(box, isPublic, this.chat.setRoomPublic(id, box.checked));
  }

  private async save(box: HTMLInputElement, before: boolean, request: Observable<unknown>) {
    this.busy.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(request, { defaultValue: undefined });
      this.changed.emit();
    } catch (err) {
      box.checked = before;
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }
}
